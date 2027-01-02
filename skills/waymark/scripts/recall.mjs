#!/usr/bin/env node
// Waymark · taking a task back (docs/adr/0113), as a faulty batch is withdrawn without throwing the others away. It shows first what the task touched and what was built on it,
// tried in a copy; then a commit that reverts it, never a rewrite of the history. The task stays in the records, with who took it back and why.
//   node recall.mjs T5                                   what would happen; nothing changes
//   node recall.mjs T5 --apply --reason "<why>"          takes it out of the files, not committed yet, and names the tests to run (--with T6: both)
//   node recall.mjs T5 --fix --reason "<why>"            the same when something is built on it: what is left broken is corrected by hand; run it again after each clash
//   node recall.mjs --commit | --undo                    the commit, once the tests pass · leaves the files as they were
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ID, base } from './provenance/ids.mjs';
import { appendRecord } from './provenance/chain.mjs';
import { readTaskRecords } from './provenance/records.mjs';
import { projectHome } from './provenance/project.mjs';
import { refreshTasks } from './provenance/taskmd.mjs';
import { readOpen } from './provenance/tasks.mjs';
import { taskCommits } from './trace.mjs';
import { makeCopy, removeCopy } from './copy.mjs';
import { affectedTests, importGraph } from './lib/affected.mjs';
import { orderText, readPlan, withdrawOrder } from './lib/order.mjs';
import { git as run, topOf } from './lib/git.mjs';
import { readJson, writeJson } from './lib/fs.mjs';
import { slash, WAYMARK_CMD } from './lib/paths.mjs';
export { recallAsked } from './lib/withdraw.mjs';

const git = (cwd, ...a) => run(cwd, ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', timeout: 60000 }), out = (cwd, ...a) => { const r = git(cwd, ...a); return r.status === 0 ? r.stdout.trim() : ''; };
const lines = (t) => t.split('\n').filter(Boolean), numberOf = (id) => Number(String(id).match(/T(\d+)/)?.[1] || 0), short = (id) => String(id).split(' · ').at(-1);
const rootOf = (cwd, home) => topOf(cwd) || home.root; // the files are those of the folder it runs in (a worktree is one); the records, the project's
const stateFile = (home) => path.join(home.dir, 'recall.json');

// A migration may have run on some database already: its file stays, and what undoes it is another one.
export const MIGRATION = /(?:^|\/)(?:migrations?|migrate|versions)\/[^\n]*\.(?:sql|rb|py|[cm]?[jt]s|php|cs|java|kt|go)$|(?:^|\/)V\d[\w.]*__\w+\.sql$/i;
const MANIFEST = /(?:^|\/)(?:package\.json|Gemfile|requirements[\w.-]*\.txt|pyproject\.toml|Cargo\.toml|composer\.json|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.csproj)$/;
// What a command left outside this repository.
const OUTSIDE = /\b(?:npm|pnpm|yarn|cargo|bun)\s+publish\b|\bgem\s+push\b|\btwine\s+upload\b|\bdocker\s+(?:image\s+)?push\b|\bgh\s+release\s+create\b|\b(?:vercel|netlify|fly|kamal|cap|railway|firebase|wrangler)\s+[^\n;&|]*\b(?:deploy|--prod)\b|\b(?:terraform|tofu)\s+apply\b|\bkubectl\s+apply\b|\b(?:rails|rake)\s+db:migrate\b|\bprisma\s+(?:migrate\s+(?:deploy|dev)|db\s+push)\b|\b(?:alembic\s+upgrade|knex\s+migrate|manage\.py\s+migrate|artisan\s+migrate|ef\s+database\s+update)\b|\bcurl\b[^\n;&|]*\s-X\s*(?:POST|PUT|PATCH|DELETE)\b(?![^\n;&|]*(?:localhost|127\.0\.0\.1))/i;

// A number ("T5") or a whole ID → the whole ID of a task this project knows, or null: the newest with that number.
export function idOf(cwd, said, records = readTaskRecords(projectHome(cwd))) {
  const s = String(said).trim(), full = s.match(ID)?.[0], all = [...new Set([...records.filter((r) => r.id && !r.kind).map((r) => base(r.id)), ...[...taskCommits(projectHome(cwd).root).values()].flatMap((c) => c.tasks.map(base))])];
  return full ? (all.includes(base(full)) ? base(full) : null) : all.filter((a) => numberOf(a) === numberOf(s.toUpperCase())).sort().at(-1) || null;
}

// The commits of these tasks that the branch holds, newest first, without its merges and what was already reverted.
function commitsOf(root, ids, records) {
  const named = new Set(records.filter((r) => ids.includes(base(r.id || ''))).flatMap((r) => r.commits || [])), tasks = taskCommits(root, 'HEAD');
  const order = lines(out(root, 'log', '--no-merges', '--format=%H%x1f%s%x1f%(trailers:key=Waymark-Recall,valueonly,separator=%x2C)', 'HEAD')).map((l) => l.split('\x1f'));
  const back = new Set(order.flatMap(([, , r]) => (r || '').split(',').map((x) => x.match(ID)?.[0]).filter(Boolean).map(base)));
  return { commits: order.filter(([sha, , r]) => !r && (tasks.has(sha) ? tasks.get(sha).tasks.some((t) => ids.includes(base(t))) : named.has(sha))).map(([sha, subject]) => ({ sha, subject })), tasks, back }; // its trailer says whose a commit is; the record, only with none
}
const ownerOf = (tasks, records, sha) => { const t = tasks.get(sha)?.tasks[0] || records.find((r) => (r.commits || []).includes(sha))?.id; return t ? base(t) : null; };
function blame(root, file, line) { const m = out(root, 'blame', '-l', '-s', '-L', `${line},${line}`, 'HEAD', '--', file).match(/^\^?([0-9a-f]{39,40})/); return m ? out(root, 'rev-parse', m[1].slice(0, 39)) : ''; }

// The clashes git left marked in a file → [{ line, mine }]: the line where each starts in the file as it was, and what stands there now.
function marks(text) {
  const found = []; let n = 0, part = '', cur = null;
  for (const l of text.split('\n')) {
    if (/^<{7}(?: |$)/.test(l)) { part = 'mine'; cur = { line: n + 1, mine: [] }; }
    else if (part && /^\|{7}(?: |$)/.test(l)) part = 'base';
    else if (part && /^={7}$/.test(l.trimEnd())) part = 'theirs';
    else if (part === 'theirs' && /^>{7}(?: |$)/.test(l)) { part = ''; found.push(cur); }
    else if (part === 'mine') { n++; cur.mine.push(l); }
    else if (!part) n++;
  }
  return found;
}
const DECLARES = String.raw`(?:function\*?|class|const|let|var|def|interface|type|enum|func|fn|struct|trait|module|record)\s+(?:self\.)?`;
const COMMENT = /^\s*(?:\/\/|#(?!\w*!)|\*|\/\*|--|<!--)/, CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|rb|go|java|kt|cs|php|rs|ex|exs|dart|swift|html?)$/i;

// What taking these tasks back does, tried in a copy of the repository that is removed at the end.
// → { ids, title, commits, files, decisions, later, clashes: [{ file, line, task }], broken: [{ file, line, name, task }], keep, outside, tags, manifests } or { error }
export function planRecall(cwd, said) {
  const home = projectHome(cwd), root = rootOf(cwd, home), records = readTaskRecords(home), ids = [];
  for (const s of said) { const id = idOf(cwd, s, records); if (!id) return { error: `no hay ninguna tarea ${s}` }; if (!ids.includes(id)) ids.push(id); }
  if (!ids.length) return { error: 'di qué tarea retirar (T5)' };
  const { commits, tasks, back } = commitsOf(root, ids, records), gone = ids.find((id) => back.has(id) || records.some((r) => base(r.id || '') === id && r.recalled));
  if (gone) return { error: `${gone} ya se retiró` };
  const mine = records.filter((r) => !r.kind && ids.includes(base(r.id || '')));
  if (!commits.length) return { error: `${ids.map(short).join(', ')} está sin commit en esta rama: no hay nada que git pueda retirar${mine.some((r) => r.files?.length) ? `; lo que cambió: ${[...new Set(mine.flatMap((r) => r.files))].slice(0, 8).map((f) => slash(path.relative(root, f))).join(', ')}` : ''}` };
  const files = [...new Set(commits.flatMap((c) => lines(out(root, 'show', '--format=', '--name-only', '--no-renames', c.sha))))], keep = files.filter((f) => MIGRATION.test(f) && fs.existsSync(path.join(root, f)));
  const decisions = [...new Set(ids.flatMap((id) => [...readPlan(orderText(home.dir, id).text, numberOf(id), true).decisions.filter((d) => d.kind === 'decided').map((d) => d.text), ...mine.filter((r) => base(r.id) === id).flatMap((r) => [...String(r.cierre || '').matchAll(/^[-*>\s]*Decid[ií]:\s*(.+)$/gm)].map((m) => m[1].trim()))]))];
  const oldest = commits.at(-1).sha, mineShas = new Set(commits.map((c) => c.sha));
  const later = [...new Set(lines(out(root, 'log', '--no-merges', '--format=%H', `${oldest}..HEAD`, '--', ...files)).filter((s) => !mineShas.has(s)).map((s) => ownerOf(tasks, records, s) || s.slice(0, 8)))].filter((t) => !ids.includes(t));
  const shared = commits.map((c) => ({ sha: c.sha, tasks: [...new Set((tasks.get(c.sha)?.tasks || []).map(base))].filter((t) => !ids.includes(t)) })).filter((c) => c.tasks.length); // a commit that carries another task's work too
  // Waymark's own line of .gitignore, taken by whichever commit came first, is no work of the task
  const own = files.includes('.gitignore') && commits.flatMap((c) => out(root, 'show', '--format=', '-U0', c.sha, '--', '.gitignore').split('\n').filter((l) => /^[+-](?![+-]{2} )/.test(l))).every((l) => /^[+-]\s*(?:$|#.*waymark|.*\.(?:waymark|engram)\b)/i.test(l)) ? ['.gitignore'] : [];
  const p = { ids, own, shared, title: mine[0]?.prompt ? String(mine[0].prompt).replace(/\s+/g, ' ').slice(0, 120) : commits.at(-1).subject, commits, files, decisions, later, clashes: [], broken: [], keep,
    outside: [...new Set(mine.flatMap((r) => (r.commands || []).filter((c) => OUTSIDE.test(c)).map((c) => c.replace(/\s+/g, ' ').slice(0, 120))))], tags: lines(out(root, 'tag', '--contains', oldest, '--sort=creatordate')).slice(0, 3), manifests: files.filter((f) => MANIFEST.test(f)) };
  const copy = makeCopy(root);
  if (copy.error) return { error: `no se pudo hacer la copia para probarlo: ${copy.error}` };
  try {
    const dir = copy.path, said1 = new Set();
    for (const c of commits) {
      if (git(dir, 'revert', '--no-commit', c.sha).status === 0) continue;
      for (const f of lines(out(dir, 'diff', '--name-only', '--diff-filter=U'))) {
        let text = ''; try { text = fs.readFileSync(path.join(dir, f), 'utf8'); } catch {}
        const found = marks(text), now = fs.existsSync(path.join(root, f)) ? out(root, 'show', `HEAD:${f}`).split('\n') : [];
        for (const m of found.length ? found : [{ line: 1, mine: [] }]) {
          const at = m.mine.length ? now.findIndex((_, i) => m.mine.every((l, k) => now[i + k]?.trimEnd() === l.trimEnd())) + 1 || m.line : Math.min(m.line, Math.max(1, now.length));
          const owners = (m.mine.length ? m.mine.map((_, k) => at + k) : [at]).map((n) => ownerOf(tasks, records, blame(root, f, n))).filter((t) => t && !ids.includes(t)), key = `${f}:${at}`;
          if (!said1.has(key)) { said1.add(key); p.clashes.push({ file: f, line: at, task: owners[0] || later[0] || null }); }
        }
        if (git(dir, 'checkout', '--ours', '--', f).status !== 0) git(dir, 'checkout', 'HEAD', '--', f); // the later work stays, to go on trying the rest
        git(dir, 'add', '--', f);
      }
      git(dir, 'revert', '--quit');
    }
    if (keep.length + own.length) git(dir, 'checkout', 'HEAD', '--', ...keep, ...own);
    p.broken = brokenBy(root, dir, commits, (f, n) => ownerOf(tasks, records, blame(root, f, n)), p.clashes);
    p.clashes = p.clashes.filter((c) => !own.includes(c.file));
  } finally { removeCopy(copy.path, { cwd: root }); }
  if (fs.existsSync(home.dir)) writeJson(stateFile(home), { ...readJson(stateFile(home), {}), plan: { ids, title: p.title, files: files.length, commits: commits.length } }); // what the permission says
  return p;
}
// What would no longer find what it uses: a file that leaves and is still imported, a name the task declared that nothing declares any more.
function brokenBy(root, dir, commits, owner, clashes) {
  const found = [], put = (file, line, name) => { if (!found.some((b) => b.file === file && b.line === line) && !clashes.some((c) => c.file === file && c.line === line)) found.push({ file, line, name, task: owner(file, line) }); };
  const left = lines(out(dir, 'diff', '--cached', '--name-only', '--no-renames', '--diff-filter=D', 'HEAD')).filter((f) => CODE.test(f));
  if (left.length) {
    const g = importGraph(root), key = (f) => slash(path.join(root, f)).toLowerCase();
    for (const f of left) for (const [to, users] of g.usedBy) if (slash(to).toLowerCase() === key(f)) for (const u of users) {
      const rel = slash(path.relative(root, u)); if (left.includes(rel) || !fs.existsSync(path.join(dir, rel))) continue;
      const stem = path.basename(f).replace(/\.\w+$/, ''), at = fs.readFileSync(path.join(dir, rel), 'utf8').split('\n').findIndex((l) => /from|import|require|include|use/.test(l) && l.includes(stem));
      if (at >= 0) put(rel, at + 1, path.basename(f));
    }
  }
  const names = new Set();
  for (const c of commits) for (const l of out(root, 'show', '--format=', '-U0', c.sha).split('\n')) { const m = l.match(new RegExp(String.raw`^\+(?!\+\+)\s*(?:export\s+|default\s+|public\s+|private\s+|static\s+|async\s+|pub\s+|abstract\s+)*${DECLARES}([A-Za-z_$][\w$]{2,})`)); if (m && !/^\+\s{4,}(?:const|let|var)\b/.test(l)) names.add(m[1]); }
  for (const name of [...names].slice(0, 80)) {
    const uses = lines(out(dir, 'grep', '-nwIF', '-e', name)).map((l) => l.match(/^(.+?):(\d+):(.*)$/)).filter((m) => m && CODE.test(m[1]) && !COMMENT.test(m[3]));
    if (!uses.length || uses.some((m) => new RegExp(String.raw`${DECLARES}${name.replace(/\$/g, '\\$')}(?![\w$])`).test(m[3]))) continue;
    const brought = new Set(uses.filter((m) => /\b(?:import|require|from)\b/.test(m[3])).map((m) => m[1])), had = new Set(lines(out(root, 'grep', '-lwE', `${DECLARES.replace(/\(\?:/g, '(').replace(/\\s/g, '[[:space:]]').replace(/\\\*/g, '[*]').replace(/\\\./g, '[.]')}${name}`, `${commits.at(-1).sha}^`)));
    if (had.size) continue; // it was declared before the task too: what is left is not this task's
    for (const m of uses) if (brought.has(m[1]) || !/\.[cm]?[jt]sx?$|\.vue$|\.svelte$/.test(m[1])) put(m[1], Number(m[2]), name); // a JavaScript file with no import of it has its own
  }
  return found.slice(0, 40);
}

const many = (l, n) => [...l.slice(0, n), ...(l.length > n ? [`- y ${l.length - n} más`] : [])];
const undone = (p) => [...p.keep.map((f) => `- La migración ${f} se queda: si ya se ejecutó en alguna base, se deshace con otra migración que haga lo contrario; si no se ejecutó en ninguna, puedes borrarla a mano.`),
  ...(p.tags.length ? [`- Ya salió en ${p.tags.join(', ')}: quien la instaló la sigue teniendo; se corrige con una versión nueva.`] : []), ...p.outside.map((c) => `- Se ejecutó \`${c}\`: su efecto está fuera de este repositorio y hay que deshacerlo allí.`),
  ...(p.manifests.length ? [`- Cambia ${p.manifests.join(', ')}: si tocaba dependencias, hay que instalarlas otra vez.`] : [])];
export function planText(p) {
  if (p.error) return `recall: ${p.error}`;
  const ids = p.ids.map((i) => (p.ids.length > 1 ? short(i) : i)).join(' y '), cmd = `${WAYMARK_CMD} recall ${p.ids.map((i) => `"${i}"`).join(' --with ')}`, stuck = p.clashes.length + p.broken.length + p.shared.length, others = [...new Set([...p.shared.flatMap((s) => s.tasks), ...[...p.clashes, ...p.broken].map((x) => x.task)].filter((t) => t && !p.ids.includes(t)))];
  const left = undone(p);
  return [`Retirar ${ids} · ${p.title}`, '', 'Commits que se deshacen:', ...many(p.commits.map((c) => `- ${c.sha.slice(0, 8)} ${c.subject}`), 12), '', `Archivos que tocó (${p.files.length}):`, ...many(p.files.map((f) => `- ${f}`), 20),
    ...(p.decisions.length ? ['', 'Decisiones que se van con ella:', ...many(p.decisions.map((d) => `- ${d}`), 8)] : []), ...(p.later.length ? ['', `Después trabajaron en esos archivos: ${p.later.map(short).join(', ')}`] : []),
    ...(p.shared.length ? ['', 'Commits que llevan también trabajo de otra tarea, y se irían enteros:', ...p.shared.map((s) => `- ${s.sha.slice(0, 8)} (${s.tasks.map(short).join(', ')})`)] : []),
    ...(p.clashes.length ? ['', 'Otra tarea cambió las mismas líneas:', ...p.clashes.map((c) => `- ${c.file}:${c.line}${c.task ? ` (${short(c.task)})` : ''}`)] : []), ...(p.broken.length ? ['', 'Dejaría de encontrar lo que usa:', ...p.broken.map((b) => `- ${b.file}:${b.line} usa ${b.name}${b.task ? ` (${short(b.task)})` : ''}`)] : []),
    ...(left.length ? ['', 'Lo que git no deshace:', ...left] : []), '',
    ...(stuck ? ['Hay trabajo encima. Dos caminos, y elige el usuario:', ...(others.length ? [`- Retirar también ${others.map(short).join(', ')}: ${cmd}${others.map((o) => ` --with "${o}"`).join('')} --apply --reason "<por qué>"`] : []), `- Retirar solo ${ids} y corregir ${p.shared.length ? 'a mano lo que era de la otra' : 'esas líneas'}: ${cmd} --fix --reason "<por qué>"`]
      : [`Se puede retirar sin tocar lo demás. Con el sí del usuario: ${cmd} --apply --reason "<por qué>"`])].join('\n');
}

// ---- doing it ----
const refused = (text) => ({ state: 'refused', text });
// Takes the tasks out of the files, with nothing committed. → { state: 'ready' | 'fix' | 'refused', text, tests? }
export function applyRecall(cwd, said, { reason = '', fix = false } = {}) {
  const home = projectHome(cwd), root = rootOf(cwd, home), was = readJson(stateFile(home), null), going = was?.at && said.every((s) => was.ids.includes(idOf(cwd, s)));
  if (!going) {
    if (!String(reason).trim()) return refused('falta el porqué: --reason "<por qué se retira>" (queda en el commit y en el registro)');
    const p = planRecall(cwd, said);
    if (p.error) return refused(p.error);
    if (was?.at) return refused(`hay otra retirada a medias (${was.ids.map(short).join(', ')}): termínala con --commit o déjala con --undo`);
    const now = git(root, 'status', '--porcelain', '--untracked-files=no');
    if (now.status !== 0) return refused(`git no pudo decir si hay cambios sin guardar: ${(now.stderr || '').split('\n')[0].slice(0, 160)}`);
    if (now.stdout.trim()) return refused('hay cambios sin guardar en el repositorio: haz commit de ellos o apártalos antes, para que no se mezclen');
    if (!fix && (p.clashes.length || p.broken.length || p.shared.length)) return refused(planText(p));
    writeJson(stateFile(home), { at: Date.now(), root, head: out(root, 'rev-parse', 'HEAD'), ids: p.ids, title: p.title, reason: String(reason).trim(), left: p.commits.map((c) => c.sha), files: p.files, keep: [...p.keep, ...p.own], notes: undone(p), broken: p.broken });
  } else if (unmerged(root).length) return refused(`quedan choques sin resolver: ${unmerged(root).join(', ')}`);
  const st = readJson(stateFile(home));
  if (going && st.root !== root) return refused(elsewhere(st));
  if (going) take(root, st);
  while (st.left.length) {
    const sha = st.left.shift(), r = git(root, 'revert', '--no-commit', sha), open = () => lines(out(root, 'diff', '--name-only', '--diff-filter=U'));
    const kept = open().filter((f) => st.keep.includes(f)); if (kept.length) git(root, 'checkout', 'HEAD', '--', ...kept); // what stays has nothing to resolve
    const hit = open();
    writeJson(stateFile(home), st);
    if (r.status !== 0 && !hit.length && !kept.length) { undoRecall(cwd); return refused(`git no pudo deshacer ${sha.slice(0, 8)}: ${(r.stderr || '').split('\n')[0].slice(0, 160)}; todo quedó como estaba`); }
    if (hit.length) { git(root, 'revert', '--quit'); return { state: 'fix', text: `${hit.length > 1 ? 'Chocan' : 'Choca'} ${hit.join(', ')} (${WHERE_NOW(root, hit)}). Deja en cada una el trabajo de la otra tarea sin lo que se retira${st.left.length ? `, y repite: ${WAYMARK_CMD} recall ${st.ids.map((i) => `"${i}"`).join(' --with ')} --fix` : `; después corre las pruebas y ${WAYMARK_CMD} recall --commit`}.${brokenLine(st)}` }; }
  }
  git(root, 'revert', '--quit');
  if (st.keep.length) git(root, 'checkout', 'HEAD', '--', ...st.keep);
  const tests = affectedTests(importGraph(root), st.files.map((f) => path.join(root, f)).filter((f) => fs.existsSync(f))).map((f) => slash(path.relative(root, f)));
  return { state: st.broken.length ? 'fix' : 'ready', tests, text: `Retirada de ${st.ids.map(short).join(' y ')} puesta en los archivos, sin commit.${brokenLine(st)}\nPruebas de lo que toca: ${tests.length ? tests.join(', ') : 'ninguna la cubre; comprueba a mano lo que usaba'}\nCuando pasen: ${WAYMARK_CMD} recall --commit · para dejarlo como estaba: ${WAYMARK_CMD} recall --undo${st.notes.length ? `\nLo que git no deshace:\n${st.notes.join('\n')}` : ''}` };
}
const brokenLine = (st) => (st.broken.length ? `\nCorrige lo que usaba lo retirado: ${st.broken.map((b) => `${b.file}:${b.line} (${b.name})`).join(', ')}` : '');
const elsewhere = (st) => `esta retirada se empezó en ${slash(st.root)}: síguela desde ahí`;
// A clash of text leaves marks in the file; one of a file that a side deleted leaves none, and only git knows it.
const stages = (root, f) => new Set(lines(out(root, 'ls-files', '-u', '--', f)).map((l) => l.match(/^\S+ \S+ (\d)\t/)?.[1])), oneSided = (root, f) => { const s = stages(root, f); return s.size > 0 && !(s.has('2') && s.has('3')); };
const WHERE_NOW = (root, hit) => (hit.some((f) => oneSided(root, f)) ? 'sin marcas donde una parte borró el archivo: decide si se queda, con git add, o se va, con git rm' : 'con las marcas de git');
// Files with a clash still open: git's own list, less those already written without marks.
const unmerged = (root) => lines(out(root, 'diff', '--name-only', '--diff-filter=U')).filter((f) => { if (oneSided(root, f)) return true; try { return marks(fs.readFileSync(path.join(root, f), 'utf8')).length > 0; } catch { return false; } });
// What goes in: the files of the recall and the ones it said would break. Another file changed since is the user's: it is named, and goes in only if it is added with git.
const ownFiles = (st) => [...new Set([...st.files, ...st.broken.map((b) => b.file)])];
function take(root, st) { const mine = new Set(ownFiles(st)), now = lines(out(root, 'diff', '--name-only', '--no-renames')).filter((f) => mine.has(f)); if (now.length) git(root, 'add', '-A', '--', ...now); }
const apart = (root) => { const l = lines(out(root, 'diff', '--name-only')); return l.length ? `\nNo entró, porque no es de la retirada: ${l.join(', ')}` : ''; };

// The commit that takes it back, its record and its order. `by`: the task that does it. → { state: 'done', commit, text } | refused
export function commitRecall(cwd, { by = '' } = {}) {
  const home = projectHome(cwd), root = rootOf(cwd, home), st = readJson(stateFile(home), null);
  if (!st?.at) return refused('no hay ninguna retirada en marcha');
  if (st.root !== root) return refused(elsewhere(st));
  if (unmerged(root).length) return refused(`quedan choques sin resolver: ${unmerged(root).join(', ')}`);
  if (st.left.length) return refused(`faltan ${st.left.length} commit(s) por deshacer: ${WAYMARK_CMD} recall ${st.ids.map((i) => `"${i}"`).join(' --with ')} --fix`);
  if (out(root, 'rev-parse', 'HEAD') !== st.head) return refused('la rama cambió desde que se puso la retirada: déjala con --undo y empieza otra vez');
  take(root, st);
  if (git(root, 'diff', '--cached', '--quiet').status === 0) return refused('no queda nada que retirar en los archivos');
  const message = `revert: ${st.ids.map(short).join(', ')} · ${st.title.slice(0, 60)}\n\n${st.reason}\n\n${st.ids.map((i) => `Waymark-Recall: ${i}`).join('\n')}${by ? `\nWaymark-Task: ${by}` : ''}\n`;
  const r = run(root, ['commit', '-q', '-F', '-'], { input: message, encoding: 'utf8', timeout: 300000 });
  if (r.status !== 0) return refused(`el commit no salió: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ').slice(0, 300)}`);
  const commit = out(root, 'rev-parse', 'HEAD'), t0 = Date.now();
  for (const [k, id] of st.ids.entries()) { const at = new Date(t0 + k).toISOString(); /* each its own time: it is what tells one line from another */ appendRecord(cwd, { kind: 'recall', task: id, at, by: by || null, commit, reason: st.reason, files: st.files, ...(st.ids.length > 1 ? { with: st.ids.filter((x) => x !== id) } : {}), ...(st.notes.length ? { left: st.notes } : {}) }); withdrawOrder(home.dir, id, `${at.slice(0, 10)}${by ? ` por ${short(by)}` : ''}: ${st.reason}`); }
  fs.rmSync(stateFile(home), { force: true });
  try { refreshTasks(home, true); } catch {}
  return { state: 'done', commit, text: `${st.ids.map(short).join(' y ')} retirada en ${commit.slice(0, 8)}. El registro lo cuenta y la tarea sigue en la cadena.${st.notes.length ? `\nTe queda, porque git no lo deshace:\n${st.notes.join('\n')}` : ''}${apart(root)}` };
}
// The files of the recall as they were before it started, when they had nothing unsaved; another file changed since is not touched.
export function undoRecall(cwd) {
  const home = projectHome(cwd), root = rootOf(cwd, home), st = readJson(stateFile(home), null);
  if (!st?.at) return refused('no hay ninguna retirada en marcha');
  if (st.root !== root) return refused(elsewhere(st));
  git(root, 'revert', '--quit');
  const changed = [...new Set([...lines(out(root, 'diff', '--name-only', '--no-renames', 'HEAD')), ...lines(out(root, 'diff', '--name-only', '--diff-filter=U'))])].filter((f) => st.files.includes(f));
  const inHead = changed.filter((f) => git(root, 'cat-file', '-e', `HEAD:${f}`).status === 0);
  if (inHead.length) git(root, 'restore', '--source=HEAD', '--staged', '--worktree', '--', ...inHead);
  for (const f of changed.filter((x) => !inHead.includes(x))) { git(root, 'rm', '-q', '--cached', '--', f); fs.rmSync(path.join(root, f), { force: true }); } // a file the task had deleted, brought back by the revert
  fs.rmSync(stateFile(home), { force: true });
  const other = lines(out(root, 'diff', '--name-only', 'HEAD'));
  return { state: 'undone', text: `lo retirado quedó como estaba${other.length ? `; siguen cambiados, sin tocar: ${other.join(', ')}` : ''}` };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), cwd = process.cwd(), has = (f) => argv.includes(f), take = (f) => argv.flatMap((a, i) => (a === f ? [argv[i + 1] || ''] : [])), values = new Set(argv.flatMap((a, i) => (/^--(?:with|reason|by)$/.test(a) ? [i + 1] : [])));
  const said = [argv.filter((a, i) => !a.startsWith('--') && !values.has(i)).join(' '), ...take('--with')].filter(Boolean), reason = take('--reason')[0] || '';
  const open = Object.values(readOpen(projectHome(cwd))).sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0))[0]; // the task that takes it back: the open turn's
  const r = has('--undo') ? undoRecall(cwd) : has('--commit') ? commitRecall(cwd, { by: take('--by')[0] || open?.next || '' }) : has('--apply') || has('--fix') ? applyRecall(cwd, said, { reason, fix: has('--fix') }) : null;
  const p = r ? null : planRecall(cwd, said);
  console.log(r ? r.text : planText(p)); process.exitCode = r?.state === 'refused' || p?.error ? 1 : 0;
}
