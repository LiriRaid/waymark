#!/usr/bin/env node
// Waymark · the whole chain of a piece of work (docs/adr/0112): from an ask to its decisions, commits, pull requests, tag and published version, and back from any of them to
// the asks behind it. Read from the records and from git; only whether a version is on npm is asked outside, by its name and version.
//   node trace.mjs T5 | "<task ID>"             what that task became
//   node trace.mjs <commit> | #12 | v1.2.0 | 1.2.0 | <package>@1.2.0     the tasks behind it
//   --offline                                    asks nothing outside
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ID, base } from './provenance/ids.mjs';
import { anchorsFor, logId } from './provenance/chain.mjs';
import { readTaskRecords } from './provenance/records.mjs';
import { logFile, projectHome } from './provenance/project.mjs';
import { anchorStates, say as saySignature } from './sign.mjs';
import { orderText, readPlan } from './lib/order.mjs';
import { newer } from './lib/version.mjs';
import { git as run } from './lib/git.mjs';

const git = (cwd, ...a) => { const r = run(cwd, a, { encoding: 'utf8', timeout: 30000 }); return r.status === 0 ? r.stdout.trim() : ''; };
const lines = (t) => t.split('\n').filter(Boolean);
const numberOf = (id) => Number(String(id).match(/T(\d+)/)?.[1] || 0);

// ---- git ----
// Every commit with a task's trailer, on any branch → Map(sha → { sha, at, subject, tasks }), newest first.
const FORMAT = '--format=%H%x1f%cI%x1f%s%x1f%(trailers:key=Waymark-Task,valueonly,separator=%x2C)';
const parse = (text) => lines(text).map((l) => { const [sha, at, subject, tasks = ''] = l.split('\x1f'); return { sha, at, subject, tasks: tasks.split(',').map((t) => t.match(ID)?.[0]).filter(Boolean) }; });
export const taskCommits = (cwd, ...range) => new Map(parse(git(cwd, 'log', ...(range.length ? range : ['--all']), '--grep=Waymark-Task:', FORMAT)).filter((c) => c.tasks.length).map((c) => [c.sha, c]));
// The pull request a merge or a squash names, as GitHub, GitLab, Bitbucket and Azure write it.
const prOf = (subject, merge) => Number((merge ? subject.match(/^Merge(?:d)? (?:pull request #|PR #?)(\d+)/i) || subject.match(/\(pull request #(\d+)\)/i) : subject.match(/\(#(\d+)\)\s*$/))?.[1]) || null;
const VERSION = /(\d+\.\d+\.\d+(?:-[\w.]+)?)$/;
// The first release that holds a commit: the lowest version among its tags, or its oldest tag.
function tagOf(cwd, sha) {
  const tags = lines(git(cwd, 'tag', '--contains', sha, '--sort=creatordate')), v = tags.filter((t) => VERSION.test(t));
  return v.reduce((a, b) => (a && !newer(a.match(VERSION)[1], b.match(VERSION)[1]) ? a : b), '') || tags[0] || null;
}
const trunk = (cwd) => ['refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master', 'HEAD'].find((r) => git(cwd, 'rev-parse', '--verify', '--quiet', r)) || 'HEAD';
// The pull requests that took a commit up to `to`, in order: the merges on its way that brought it in, and its own subject when it was squashed.
function prsOf(cwd, c, to) {
  const own = prOf(c.subject, false), out = own ? [own] : [];
  for (const l of lines(git(cwd, 'log', '--reverse', '--ancestry-path', '--merges', '--format=%P%x1f%s', `${c.sha}..${to}`))) {
    const [parents, subject] = l.split('\x1f'), n = prOf(subject, true);
    if (n && !out.includes(n) && run(cwd, ['merge-base', '--is-ancestor', c.sha, parents.split(' ')[0]]).status !== 0) out.push(n);
  }
  return out;
}
// The packages of a release that are published by its version: every package.json at that tag with a name that is not private.
function packagesAt(cwd, tag) {
  const version = tag.match(VERSION)?.[1];
  if (!version) return [];
  return lines(git(cwd, 'ls-tree', '-r', '--name-only', tag)).filter((f) => /(?:^|\/)package\.json$/.test(f) && !/node_modules\//.test(f)).slice(0, 60).flatMap((f) => { try { const p = JSON.parse(git(cwd, 'show', `${tag}:${f}`)); return p.name && !p.private && p.version === version ? [{ name: p.name, version, tag }] : []; } catch { return []; } });
}
// → { at } when that version is published, { missing: true } when it is not, null when it could not be asked.
export async function onNpm(name, version) {
  try {
    const r = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return { missing: true };
    const at = r.ok ? (await r.json()).time?.[version] : null;
    return r.ok ? (at ? { at } : { missing: true }) : null;
  } catch { return null; }
}

// ---- what was asked for ----
// → { ids, label } or { error }
function tasksBehind(cwd, what, records, byTrailer) {
  const w = String(what || '').trim(), full = w.match(ID)?.[0], known = [...new Set([...records.map((r) => r.id), ...[...byTrailer.values()].flatMap((c) => c.tasks)])];
  if (full) return known.some((k) => base(k) === base(full)) ? { ids: [base(full)] } : { error: `no hay ninguna tarea ${full}` };
  if (/^T\d+[a-z]?$/i.test(w)) { const hit = known.filter((k) => numberOf(k) === numberOf(w.toUpperCase())).sort().at(-1); return hit ? { ids: [base(hit)] } : { error: `no hay ninguna tarea ${w.toUpperCase()}` }; }
  const holding = (shas) => { const set = new Set(shas); return [...new Set([...[...byTrailer.values()].filter((c) => set.has(c.sha)).flatMap((c) => c.tasks), ...records.filter((r) => (r.commits || []).some((s) => set.has(s))).map((r) => r.id)].map(base))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); };
  const pr = Number(w.match(/^(?:PR\s*)?#(\d+)$/i)?.[1]);
  if (pr) {
    for (const l of lines(git(cwd, 'log', '--all', '--format=%H%x1f%P%x1f%s', '-E', `--grep=#${pr}([^0-9]|$)`))) {
      const [sha, parents, subject] = l.split('\x1f'), ps = parents.split(' ');
      if (prOf(subject, ps.length > 1) === pr) return { ids: holding(ps.length > 1 ? lines(git(cwd, 'rev-list', `${ps[0]}..${ps[1]}`)) : [sha]), label: `PR #${pr}` };
    }
    return { error: `ningún commit de este repositorio dice el PR #${pr}` };
  }
  const tags = lines(git(cwd, 'tag', '--sort=creatordate')), [, name = '', version = ''] = w.match(/^(@?[^@]*?)@?v?(\d+\.\d+\.\d+(?:-[\w.]+)?)$/) || [];
  const tag = tags.includes(w) ? w : version && (tags.find((t) => t === `${name}@${version}`) || tags.find((t) => t === `v${version}` || t === version));
  if (tag) {
    const mine = tag.replace(VERSION, ''), before = lines(git(cwd, 'tag', '--merged', `${tag}^`, '--sort=creatordate')).filter((t) => t !== tag && VERSION.test(t) && t.replace(VERSION, '') === mine).at(-1);
    return { ids: holding(lines(git(cwd, 'rev-list', before ? `${before}..${tag}` : tag))), label: tag };
  }
  if (version) return { error: `no hay ningún tag de la versión ${version}` };
  const sha = /^[0-9a-f]{6,40}$/i.test(w) && git(cwd, 'rev-parse', '--verify', '--quiet', `${w}^{commit}`);
  return sha ? { ids: holding([sha]), label: `commit ${sha.slice(0, 8)}` } : { error: `no sé qué es «${w}»: una tarea (T5), un commit, un PR (#12), un tag o una versión` };
}

// The decisions of a task, from its work order, the window and its closes; each one once.
function decisionsOf(home, id, recs) {
  const said = readPlan(orderText(home.dir, id).text, numberOf(id), true).decisions.filter((d) => d.kind === 'decided').map((d) => d.text);
  const closed = recs.flatMap((r) => [...String(r.cierre || '').matchAll(/^[-*>\s]*Decid[ií]:\s*(.+)$/gm)].map((m) => m[1].trim())), chosen = recs.flatMap((r) => (r.decisions || []).filter((d) => d.chosen).map((d) => `${d.question} → ${d.chosen}`));
  const seen = new Set();
  return [...said, ...closed, ...chosen].filter((t) => { const k = t.split(/\s*(?:←|<-)/)[0].toLowerCase().trim(); return !seen.has(k) && seen.add(k); });
}

// → { label?, tasks: [{ id, asked, at, result, decisions, commits: [{ sha, at, subject, prs, tag }], elsewhere, published: [{ name, version, tag, at }], signature, recalled }] } or { error }
export async function trace(cwd, what, { npm = onNpm } = {}) {
  const home = projectHome(cwd), root = home.root, records = readTaskRecords(home).filter((r) => r.id && !r.kind), byTrailer = taskCommits(root);
  const found = tasksBehind(root, what, records, byTrailer);
  if (found.error) return found;
  const to = trunk(root), m = logId(logFile(cwd)), anchored = new Set(anchorsFor(cwd).map((a) => a.hash)), asked = new Map(), packages = new Map(), tasks = [];
  for (const id of found.ids) {
    const recs = records.filter((r) => base(r.id) === id), first = recs[0], last = recs.at(-1);
    const signed = [...byTrailer.values()].filter((c) => c.tasks.some((t) => base(t) === id)), have = new Set(signed.map((c) => c.sha));
    // a commit only the record names: one with no trailer; one that no branch holds any more was rebased, and its copy has the trailer
    const rest = [...new Set(recs.flatMap((r) => r.commits || []))].filter((s) => !have.has(s)), mine = rest.length ? parse(git(root, 'log', '--no-walk', '--ignore-missing', FORMAT, ...rest)) : [];
    const kept = mine.filter((c) => (!c.tasks.length || c.tasks.some((t) => base(t) === id)) && (!signed.length || git(root, 'for-each-ref', '--count=1', `--contains=${c.sha}`, 'refs/heads', 'refs/remotes', 'refs/tags')));
    const commits = [...signed, ...kept].map(({ tasks: _, ...c }) => { const tag = tagOf(root, c.sha); return { ...c, prs: prsOf(root, c, tag || to), tag }; });
    const published = [];
    for (const tag of [...new Set(commits.map((c) => c.tag).filter(Boolean))]) {
      if (!packages.has(tag)) packages.set(tag, packagesAt(root, tag));
      for (const p of packages.get(tag)) { const k = `${p.name}@${p.version}`; if (!asked.has(k)) asked.set(k, await npm(p.name, p.version)); const a = asked.get(k); published.push({ ...p, at: a?.at || null, ...(a?.missing ? { missing: true } : {}) }); }
    }
    const sig = last?.hash && anchored.has(last.hash) ? anchorStates(root, m, undefined, last.hash)[0] : null;
    tasks.push({ id, asked: first ? String(first.prompts?.[0] || first.prompt || '').replace(/^\s*Background \(from the session[\s\S]*?\n(?:Task|Tarea):\s*/, '') : '', at: last?.at || commits[0]?.at || null, result: last?.outcome?.result || null, decisions: decisionsOf(home, id, recs), commits,
      elsewhere: [...new Map(recs.flatMap((r) => r.repos || []).filter((r) => path.resolve(r.root) !== path.resolve(root) && !(r.commits || []).some((s) => commits.some((c) => c.sha === s))).map((r) => [r.root, { repo: path.basename(r.root), commits: r.commits.length }])).values()],
      published, signature: sig ? saySignature(sig) : 'unsigned', ...(recs.some((r) => r.recalled) ? { recalled: recs.find((r) => r.recalled).recalled } : {}) });
  }
  return { ...(found.label ? { label: found.label } : {}), tasks };
}

const cut = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; }, day = (at) => (at ? new Date(at).toLocaleString('sv').slice(0, 16) : '');
export function traceText(t) {
  if (t.error) return `trace: ${t.error}`;
  if (!t.tasks.length) return `trace: ${t.label}: ningún pedido registrado detrás`;
  const one = (x) => {
    const out = [`${x.id}${x.result ? ` · ${x.result}` : ''}${x.recalled ? ` · retirada el ${day(x.recalled.at)}${x.recalled.by ? ` por ${x.recalled.by}` : ''}: ${x.recalled.reason}` : ''}`, `  Pedido: ${x.asked ? `«${cut(x.asked, 300)}»` : 'solo queda su commit'}`];
    if (x.decisions.length) out.push('  Decisiones:', ...x.decisions.slice(0, 8).map((d) => `  - ${cut(d, 200)}`), ...(x.decisions.length > 8 ? [`  - y ${x.decisions.length - 8} más`] : []));
    if (x.commits.length) out.push('  Commits:', ...x.commits.map((c) => `  - ${c.sha.slice(0, 8)} ${cut(c.subject, 90)} · ${c.prs.length ? c.prs.map((n) => `PR #${n}`).join(' → ') : 'sin PR'} · ${c.tag ? `tag ${c.tag}` : 'sin publicar todavía'}`));
    else if (!x.elsewhere.length) out.push('  Commits: sin commit todavía');
    for (const e of x.elsewhere) out.push(`  En ${e.repo}: ${e.commits} commit(s); míralo desde ahí`);
    for (const p of x.published) out.push(`  npm: ${p.name}@${p.version} · ${p.at ? `publicado el ${day(p.at)}` : p.missing ? 'no está publicado' : 'sin comprobar en npm'}`);
    out.push(`  Registro: ${x.signature === 'unsigned' ? 'sin firmar' : x.signature}`);
    return out.join('\n');
  };
  return `${t.label ? `${t.label}: ${t.tasks.length} tarea(s) detrás\n\n` : ''}${t.tasks.map(one).join('\n\n')}`;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), what = argv.filter((a) => !a.startsWith('--')).join(' ');
  const t = what ? await trace(process.cwd(), what, argv.includes('--offline') ? { npm: async () => null } : {}) : { error: 'di qué seguir: una tarea (T5), un commit, un PR (#12), un tag o una versión' };
  console.log(traceText(t)); process.exitCode = t.error ? 1 : 0;
}
