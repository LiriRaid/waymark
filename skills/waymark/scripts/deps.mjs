#!/usr/bin/env node
// Waymark · looking at a package before it is trusted (docs/adr/0114): that it exists in its official registry, that its name imitates no other, its license, its age, its
// known faults and whether it runs something when it is installed. Only the name and the version go out, once per package and version. It says it; the user decides.
//   node deps.mjs <package>[@<version>] … [--eco npm|PyPI|RubyGems|crates.io|Packagist|Go]     looks at it and says what it found
//   node deps.mjs                         the packages the tasks of this project added, and what was found of each
//   node deps.mjs --session <id>          what the hook starts, in a process of its own
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hideWindows } from './lib/hidden.mjs';
import { read } from './lib/fs.mjs';
import { newer } from './lib/version.mjs';
import { factsOf, judge, keepFacts, manifest, pendingOf, sameJob, sayDep } from './lib/deps.mjs';

// The official place of each, unless the tests play it.
const at = (url) => (process.env.WAYMARK_DEPS_URL ? url.replace(/^https:\/\//, `${process.env.WAYMARK_DEPS_URL}/`) : url);
// → { status, body } ; it throws when nobody answers
async function ask(url, opts = {}) {
  const go = () => fetch(at(url), { signal: AbortSignal.timeout(10000), ...opts, headers: { 'user-agent': 'package-check', accept: 'application/json', ...opts.headers } }), r = await go().catch(go); // a connection that was cut is tried once more
  if (r.status !== 404 && r.status !== 410 && !r.ok) throw new Error(`${r.status}`);
  return { status: r.status, body: r.ok ? await r.json() : null };
}
const plain = (v) => String(v || '').replace(/^[\^~=v<>\s]+/, '').split(/[\s,|]/)[0], exact = (v) => /^=*\s*v?\d+(?:\.\d+)*(?:[-+.][\w.]+)?$/.test(String(v || ''));
// The version it would install: the one asked, or the newest its range takes.
function pick(versions, asked, latest) {
  if (!asked) return latest;
  if (exact(asked)) { const p = plain(asked); return versions.find((v) => v === p) || (p.split('.').length < 3 ? versions.filter((v) => /^[\d.]+$/.test(v) && v.startsWith(`${p}.`)).reduce((x, v) => (x && !newer(v, x) ? x : v), '') : ''); }
  const p = plain(asked), [a, b = ''] = p.split('.'), same = (v) => { const [x, y] = v.split('.'); return x === a && (asked.trim()[0] === '~' || a === '0' ? !b || y === b : true); };
  return versions.filter((v) => /^\d+\.\d+\.\d+$/.test(v) && (/^[\^~\d]/.test(asked.trim()) ? same(v) : true) && !newer(p, v)).reduce((x, v) => (x && !newer(v, x) ? x : v), '') || latest;
}
const esc = (n) => n.replace('/', '%2F');
const REGISTRY = {
  npm: async ({ name, version }) => {
    const { status, body } = await ask(`https://registry.npmjs.org/${esc(name)}`);
    if (status !== 200 || !body.versions) return null;
    const v = pick(Object.keys(body.versions), version, body['dist-tags']?.latest), d = body.versions[v];
    if (!d) return { missing: 'version' };
    let downloads; try { downloads = (await ask(`https://api.npmjs.org/downloads/point/last-month/${esc(name)}`)).body?.downloads ?? 0; } catch {}
    return { version: v, downloads, license: typeof d.license === 'string' ? d.license : d.license?.type || '', last: body.time?.[body['dist-tags']?.latest], created: body.time?.created, deprecated: !!d.deprecated, scripts: !!d.hasInstallScript || ['preinstall', 'install', 'postinstall'].some((k) => d.scripts?.[k]) };
  },
  PyPI: async ({ name, version }) => {
    const { status, body } = await ask(`https://pypi.org/pypi/${name}/json`);
    if (status !== 200) return null;
    const v = pick(Object.keys(body.releases || {}), version, body.info.version), files = body.releases?.[v] || body.urls || [], all = Object.values(body.releases || {}).flat().map((f) => f.upload_time_iso_8601).filter(Boolean).sort();
    if (!v) return { missing: 'version' };
    return { version: v, license: body.info.license_expression || (body.info.classifiers || []).find((c) => /^License ::/.test(c))?.split(' :: ').at(-1) || String(body.info.license || '').split('\n')[0].slice(0, 40), last: all.at(-1), created: all[0], deprecated: !!body.info.yanked, scripts: files.length > 0 && files.every((f) => f.packagetype === 'sdist') };
  },
  RubyGems: async ({ name, version }) => {
    const { status, body } = await ask(`https://rubygems.org/api/v1/versions/${name}.json`);
    if (status !== 200 || !body?.length) return null;
    const live = body.filter((x) => !x.prerelease), v = pick(body.map((x) => x.number), version, (live[0] || body[0]).number), d = body.find((x) => x.number === v);
    return d ? { version: v, license: (d.licenses || []).join(', '), last: body[0].created_at, created: body.at(-1).created_at } : { missing: 'version' };
  },
  'crates.io': async ({ name, version }) => {
    const { status, body } = await ask(`https://crates.io/api/v1/crates/${name}`);
    if (status !== 200) return null;
    const v = pick(body.versions.map((x) => x.num), version && exact(version) && version.split('.').length < 3 ? `^${version}` : version, body.crate.max_stable_version || body.crate.max_version), d = body.versions.find((x) => x.num === v);
    return d ? { version: v, downloads: Math.round((body.crate.recent_downloads || 0) / 3), license: d.license || '', last: body.crate.updated_at, created: body.crate.created_at, deprecated: !!d.yanked } : { missing: 'version' };
  },
  Packagist: async ({ name, version }) => {
    const { status, body } = await ask(`https://repo.packagist.org/p2/${name}.json`), list = body?.packages?.[name];
    if (status !== 200 || !list?.length) return null;
    const v = pick(list.map((x) => x.version.replace(/^v/, '')), version, list[0].version.replace(/^v/, ''));
    return v ? { version: v, license: (list[0].license || []).join(', '), last: list[0].time } : { missing: 'version' };
  },
  Go: async ({ name, version }) => {
    const { status, body } = await ask(`https://proxy.golang.org/${name.replace(/[A-Z]/g, (c) => `!${c.toLowerCase()}`)}/${exact(version) ? `@v/${version}.info` : '@latest'}`);
    return status === 200 ? { version: body.Version, ...(exact(version) ? {} : { last: body.Time }) } : version ? { missing: 'version' } : null;
  },
};
async function faults(eco, name, version) {
  const { body } = await ask('https://api.osv.dev/v1/query', { method: 'POST', body: JSON.stringify({ package: { name, ecosystem: eco }, version: eco === 'Go' ? version.replace(/^v/, '') : version }), headers: { 'content-type': 'application/json' } });
  return (body?.vulns || []).filter((v) => !v.withdrawn).map((v) => {
    const events = (v.affected || []).filter((a) => !a.package || a.package.name === name).flatMap((a) => (a.ranges || []).flatMap((r) => r.events || [])).map((e) => e.fixed).filter((f) => f && newer(f, version.replace(/^v/, '')));
    return { id: v.id, severity: v.database_specific?.severity || '', what: String(v.summary || v.details || '').replace(/\s+/g, ' ').slice(0, 110), ...(events.length ? { fixed: events.reduce((a, b) => (newer(a, b) ? b : a)) } : {}), ...(/^MAL-/.test(v.id) || (v.aliases || []).some((a) => /^MAL-/.test(a)) ? { malware: true } : {}) };
  });
}
// A package of the company's own registry: its name is not asked about outside. Only the lines that name a registry are read.
function ownRegistry(d, root) {
  if (d.own) return true;
  const official = /registry\.npmjs\.org|registry\.yarnpkg\.com|pypi\.org|rubygems\.org/, some = (files, re) => files.some((f) => [...read(f).matchAll(re)].some((m) => !official.test(m[1])));
  if (d.eco === 'npm') { const scope = d.name.startsWith('@') ? d.name.split('/')[0] : null, files = [path.join(root, '.npmrc'), path.join(os.homedir(), '.npmrc')], named = scope && files.map((f) => read(f).match(new RegExp(`^\\s*${scope}:registry\\s*=\\s*(\\S+)`, 'm'))?.[1]).find(Boolean); return named ? !official.test(named) : some(files, /^\s*registry\s*=\s*(\S+)/gm); }
  if (d.eco === 'PyPI') return (!!process.env.PIP_INDEX_URL && !official.test(process.env.PIP_INDEX_URL)) || some([path.join(root, 'requirements.txt'), path.join(root, 'pip.conf'), path.join(os.homedir(), '.pip', 'pip.conf'), path.join(os.homedir(), '.config', 'pip', 'pip.conf'), path.join(os.homedir(), 'pip', 'pip.ini')], /^\s*(?:--index-url|-i|--extra-index-url|index-url|extra-index-url)\s*[= ]\s*(\S+)/gm);
  return d.eco === 'RubyGems' ? some([path.join(root, 'Gemfile')], /^\s*source\s+["']([^"']+)/gm) : false;
}
// What there is to know of a package, asked once and remembered. → its facts
export async function look(d, { root = process.cwd() } = {}) {
  const asked = d.version || '', known = factsOf({ ...d, asked });
  if (known) return known;
  let f = { eco: d.eco, name: d.name, asked, version: asked, at: Date.now() };
  if (ownRegistry(d, root)) f = { ...f, own: true };
  else try {
    const r = REGISTRY[d.eco] ? await REGISTRY[d.eco](d) : null;
    f = !r || r.missing ? { ...f, exists: false, ...(r || {}) } : { ...f, exists: true, ...r, vulns: await faults(d.eco, d.name, r.version) };
  } catch { f = { ...f, offline: true }; }
  keepFacts(f);
  return f;
}
// Started by the hook: it outlives it, and nobody waits for it.
export function startLook(session) { spawn(process.execPath, [fileURLToPath(import.meta.url), '--session', session], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env }).unref(); }

const MANIFESTS = { npm: 'package.json', PyPI: 'requirements.txt', RubyGems: 'Gemfile', 'crates.io': 'Cargo.toml', Packagist: 'composer.json', Go: 'go.mod' };
async function main(argv) {
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] || '' : null; }, root = process.cwd(), session = opt('--session');
  if (session !== null) { hideWindows(); const p = pendingOf(session); for (const d of p?.list || []) await look(d, { root: p.root || root }); return 0; }
  const eco = Object.keys(MANIFESTS).find((k) => k.toLowerCase() === String(opt('--eco') || '').toLowerCase()) || Object.entries(MANIFESTS).find(([, f]) => fs.existsSync(path.join(root, f)))?.[0] || 'npm', names = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--eco');
  if (names.length) {
    const have = [...(manifest(MANIFESTS[eco], read(path.join(root, MANIFESTS[eco])))?.deps.keys() || [])];
    const found = await Promise.all(names.slice(0, 20).map(async (n) => { const i = n.lastIndexOf('@'), d = { eco, name: i > 0 ? n.slice(0, i) : n, version: i > 0 ? n.slice(i + 1) : '' }, f = await look(d, { root }), j = judge(f), same = sameJob(eco, d.name, have); return `${{ bad: '✘', warn: '⚠', good: '✔', unknown: '?' }[j.level]} ${sayDep(f, j)}${same ? `. El proyecto ya tiene ${same}, que hace lo mismo` : ''}`; }));
    console.log(found.join('\n')); return 0;
  }
  const { projectHome, readTaskRecords } = await import('./provenance.mjs'), rows = readTaskRecords(projectHome(root)).flatMap((r) => (r.dependencies || []).map((d) => `- ${r.id} · ${d.name}${d.version ? ` ${d.version}` : ''} (${d.eco}): ${d.found}${d.why ? ` · elegido: ${d.why}` : ''}`));
  console.log(rows.length ? rows.join('\n') : 'deps: ninguna tarea registrada ha añadido un paquete; para mirar uno: deps <nombre>[@<versión>]'); return 0;
}
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
