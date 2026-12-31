// Which tests a change owes (docs/adr/0097): the ones of the piece it changed and of what uses it, read from the imports of the repository. What is joined with no import
// (a template, a route, an injection by name, a query) is not seen here: the agent adds the tests of that area by hand.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { norm } from './paths.mjs';

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|rb|go|java|kt|cs|php|rs|ex|exs|dart|swift)$/i;
export const TEST_FILE = /\.(?:spec|test|cy|e2e)\.[cm]?[jt]sx?$|_(?:spec|test)\.(?:rb|go|py|exs|dart|rs)$|(?:^|[\\/])test_[^\\/]+\.py$|(?:Test|Tests|Spec|IT)\.(?:java|kt|cs|php|swift)$/;
// The word a test file adds to the name of its piece, and the kind a framework adds to a piece: orders.service.spec.ts → orders.service; test_total.py → total; OrderTest.java → Order.
const pieceName = (f) => path.basename(f).replace(/\.\w+$/, '').replace(/\.(?:spec|test|cy|e2e)$/i, '').replace(/^test_/, '').replace(/_(?:spec|test)$/, '').replace(/(?<=.)(?:Tests?|Spec|IT)$/, '').toLowerCase();
const LINE = String.raw`(from|import|require|require_relative|export|include|use|mock)[^'"]*['"][^'"]+['"]|^[[:space:]]*(from|import)[[:space:]]+[A-Za-z_.]+`;
const EXT = ['', '.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.rb', '.py', '/index.ts', '/index.tsx', '/index.js', '/index.mjs', '/__init__.py'];

// tsconfig's `paths` ("@app/*": ["src/app/*"]) → [[prefix, folder]], comments and trailing commas allowed.
function aliases(root) {
  for (const f of ['tsconfig.json', 'tsconfig.base.json', 'jsconfig.json']) {
    try {
      const o = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || '').replace(/,(\s*[}\]])/g, '$1')).compilerOptions || {};
      if (o.paths) return Object.entries(o.paths).map(([k, [v]]) => [k.replace(/\*$/, ''), path.resolve(root, o.baseUrl || '.', String(v).replace(/\*$/, ''))]);
    } catch {}
  }
  return [];
}

// → { root, files: [every code file], usedBy: Map(file → Set of the files that import it) }, read at the first question about a code file: two git calls, whatever the size of
// the repository, and none for a stylesheet or a document.
export function importGraph(root) {
  let g = null;
  const get = () => (g ??= readGraph(root));
  return { root, get files() { return get().files; }, get usedBy() { return get().usedBy; } };
}
function readGraph(root) {
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8', timeout: 15000, maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ''; };
  const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter((f) => CODE.test(f)).map((f) => path.join(root, f)), byKey = new Map(files.map((f) => [norm(f), f]));
  const usedBy = new Map(), alias = aliases(root);
  const find = (p) => { for (const e of EXT) { const hit = byKey.get(norm(p + e)); if (hit) return hit; } const bare = byKey.get(norm(p.replace(/\.[cm]?jsx?$/, '.ts'))); return bare || null; };
  const resolve = (from, spec) => {
    if (/^\.{1,2}(?:\/|$)/.test(spec)) return find(path.resolve(path.dirname(from), spec));
    for (const [prefix, dir] of alias) if (prefix && spec.startsWith(prefix)) return find(path.join(dir, spec.slice(prefix.length)));
    return find(path.join(root, spec)) || find(path.join(root, 'src', spec)) || find(path.join(path.dirname(from), spec)); // from the root (Python, baseUrl), or a sibling (require 'x')
  };
  for (const line of git('grep', '--untracked', '-InE', LINE, '--', ...['ts', 'tsx', 'mts', 'js', 'jsx', 'mjs', 'cjs', 'vue', 'svelte', 'astro', 'py', 'rb', 'php', 'dart'].map((e) => `*.${e}`)).split('\n')) {
    const m = line.match(/^(.+?):\d+:(.*)$/);
    if (!m) continue;
    const from = path.join(root, m[1]), specs = [...m[2].matchAll(/['"]([^'"\s]+)['"]/g)].map((x) => x[1]);
    if (/\.py$/.test(m[1])) { const p = m[2].match(/^\s*(?:from|import)\s+([\w.]+)/)?.[1]; if (p) specs.push(p.replace(/^\.+/, (d) => '../'.repeat(d.length - 1) + './').replace(/(?<=\w)\.(?=\w)/g, '/')); }
    for (const s of specs) { const to = resolve(from, s); if (to && to !== from) usedBy.set(norm(to), (usedBy.get(norm(to)) || new Set()).add(from)); }
  }
  return { files, usedBy };
}

const users = (g, f) => [...(g.usedBy.get(norm(f)) || [])];
// The tests that carry the name of a piece. A name several pieces share (index, utils) says nothing by itself: there, only the test beside it, or in the same place of a test folder.
const TEST_DIR = /(?:^|\/)(?:__tests__|tests?|specs?|src|lib|app)(?=\/|$)/g, place = (g, f) => path.relative(g.root || '', path.dirname(f)).replace(/\\/g, '/').replace(TEST_DIR, '').replace(/^\/+/, '');
const named = (g, f) => {
  const n = pieceName(f), hits = g.files.filter((x) => TEST_FILE.test(x) && pieceName(x) === n && (path.extname(x) === path.extname(f) || /[jt]sx?$/.test(x)));
  return hits.length && g.files.filter((x) => !TEST_FILE.test(x) && pieceName(x) === n).length > 1 ? hits.filter((x) => place(g, x) === place(g, f)) : hits;
};
// The tests that already cover these pieces: the ones that carry their name or import them.
export const testsOf = (g, pieces) => [...new Set(pieces.filter((f) => !TEST_FILE.test(f)).filter((f) => CODE.test(f)).flatMap((f) => [...named(g, f), ...users(g, f).filter((x) => TEST_FILE.test(x))]))];
// Those, and the ones of everything that uses the pieces, step by step.
export function affectedTests(g, changed) {
  const seen = new Set(changed.map(norm)), out = new Set(changed.filter((f) => TEST_FILE.test(f) && fs.existsSync(f)));
  for (let queue = changed.filter((f) => CODE.test(f)); queue.length;) {
    const next = [];
    for (const f of queue) {
      if (!TEST_FILE.test(f)) named(g, f).forEach((x) => out.add(x));
      for (const u of users(g, f)) { if (TEST_FILE.test(u)) out.add(u); else if (!seen.has(norm(u))) { seen.add(norm(u)); next.push(u); } }
    }
    queue = next;
  }
  return [...out];
}

// Why a change asks for the whole suite below an L3, or ''.
export const MANY = 8; // files that use a piece, over which it is shared
const CONFIG = /(?:^|\/)(?:package\.json|(?:npm-shrinkwrap|package-lock|composer)\.json|(?:pnpm-lock|pnpm-workspace)\.yaml|yarn\.lock|bun\.lockb?|(?:ts|js)config[^/]*\.json|angular\.json|nx\.json|turbo\.json|[^/]*\.config\.[cm]?[jt]s|Gemfile(?:\.lock)?|composer\.lock|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|pom\.xml|build\.gradle(?:\.kts)?|[^/]*\.csproj)$/i;
const SCHEMA = /(?:^|\/)(?:schema\.(?:prisma|rb|sql)|(?:db\/)?migrat(?:e|ions?)\/)/i, RIGHTS = /(?:^|\/)(?:auth|authn|authz|security|permissions?|guards?|policies|rbac|roles?)(?:[/.]|$)/i;
export function sharedWhy(g, changed) {
  for (const f of changed) {
    const r = path.relative(g.root, f).replace(/\\/g, '/'), b = path.basename(r);
    if (TEST_FILE.test(r)) continue;
    if (CONFIG.test(r)) return `${b} is configuration or dependencies`;
    if (SCHEMA.test(r)) return `${b} is the data schema`;
    if (RIGHTS.test(r)) return `${b} is about permissions`;
    if (!CODE.test(r)) continue;
    const direct = new Set(), look = (x) => { for (const u of users(g, x)) if (!TEST_FILE.test(u) && !direct.has(u)) { direct.add(u); if (/(?:^|[\\/])index\.[cm]?[jt]s$/.test(u)) { direct.delete(u); look(u); } } }; // a barrel is not a user: the ones behind it are
    look(f);
    if (direct.size >= MANY) return `${direct.size} files use ${b}`;
  }
  return '';
}

// The new test files among these whose piece already had a test → [{ file, had }]: a change of a function updates its test instead (docs/adr/0097).
export function secondSpec(g, added) {
  const fresh = new Set(added.map(norm)), out = [];
  for (const file of added.filter((f) => TEST_FILE.test(f))) {
    const beside = g.files.filter((f) => !TEST_FILE.test(f) && users(g, f).some((u) => norm(u) === norm(file)) && path.dirname(f) === path.dirname(file)), own = beside.filter((f) => pieceName(f) === pieceName(file));
    const pieces = own.length ? own : beside; // a test with the name of its piece is of that one, whatever else it imports
    const had = testsOf(g, pieces).find((t) => !fresh.has(norm(t)));
    if (had && pieceName(file) !== pieceName(had)) out.push({ file, had });
  }
  return out;
}
