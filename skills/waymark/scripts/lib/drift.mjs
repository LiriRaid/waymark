// Waymark · the documentation a task left behind (docs/adr/0092): what its diff removed, renamed or gave another signature, against the documents of the project that
// still name it. A name counts only when it is gone from the code (one `git grep`, asked only after a document names it), so a document that is still true is never named.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.mjs';
import { norm, real, slash } from './paths.mjs';

export const LIMITS = { files: 200, dirs: 150, bytes: 256 * 1024, total: 2 * 1024 * 1024, depth: 5, names: 80, diff: 4 * 1024 * 1024 };
const DOC = /\.(?:md|mdx|rst|adoc)$/i, DOC_DIR = /^(?:docs?|documentation|wiki)$/i;
// History and what a tool writes or installs: never rewritten by a task.
const PAST_DIR = /^(?:\..*|adrs?|decisions?|rfcs?|plans?|archived?|history|legacy|old|changelogs?|releases?|versioned_docs|node_modules|vendor|dist|build|out|coverage|generated)$/i;
const PAST_FILE = /^(?:change-?log|changes|history|news|releases?|release-?notes|licen[cs]e|third-?party.*)\b|(?:^|[-_ ])(?:diary|diario|journal|bit[aá]cora|log)(?=[-_. ]|$)|^v?\d+\.\d+|\d{4}-\d{2}-\d{2}/i;
const PAST_HEADING = /\b(?:change-?log|history|historial|release notes|notas de (?:la )?versi[oó]n|migrat(?:ing|ion guide|e (?:from|to))|migrar (?:de|desde|a))\b|^\W*v?\d+\.\d+/i;
const PAST_LINE = /\b(?:removed|deprecated|renamed|formerly|no longer|used to be|previously|eliminad[oa]s?|retirad[oa]s?|renombrad[oa]s?|obsolet[oa]s?|viej[oa]s?|antigu[oa]s?|legacy|ya no|antes (?:era|se llamaba))\b/i;
const GENERATED = /auto-?generated|generated (?:by|from|file)|do not edit|generado (?:por|autom)|no editar/i;
const COMMON_ENV = /^(?:NODE_ENV|NODE_OPTIONS|FORCE_COLOR|NO_COLOR|GITHUB_\w+|DATABASE_URL)$/, COMMON_FLAG = /^--(?:help|version|verbose|quiet|force|yes|json|debug|watch|port|host|config|output|dry-run|no-verify)$/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name nobody writes by chance: two words in one (camelCase, PascalCase, snake_case) or a digit, and five letters or more.
const distinct = (s) => s.length >= 5 && /[a-z\d][A-Z]|[A-Za-z]_[A-Za-z]|[A-Za-z]\d/.test(s);

const EXPORTED = [
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/, // JavaScript, TypeScript
  /^(?:async\s+)?(?:def|class)\s+([A-Za-z]\w*)/, /^\s*(?:class|module)\s+([A-Z]\w*)/, /^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/, /^type\s+([A-Z]\w*)/, // Python, Ruby, Go
  /^\s*pub\s+(?:async\s+)?(?:fn|struct|enum|trait|const)\s+(\w+)/, /^\s*public\s+(?:static\s+|final\s+|abstract\s+|sealed\s+|partial\s+)*(?:class|interface|enum|record)\s+(\w+)/, // Rust, Java, C#
];
const exported = (line) => {
  const list = line.match(/^export\s+(?:type\s+)?\{([^}]*)\}/)?.[1];
  if (list) return list.split(',').map((x) => x.trim().split(/\s+as\s+/).pop().replace(/^type\s+/, '')).filter(Boolean);
  for (const re of EXPORTED) { const m = line.match(re); if (m) return [m[1]]; }
  return [];
};
// "a, b = 1, c?: Map<x, y>" → its parts, or null when the brackets do not close in the text.
function split(text) {
  const out = [''];
  let depth = 0;
  for (const c of String(text).replace(/=>/g, '  ')) {
    if (/[([{<]/.test(c)) depth++; else if (/[)\]}>]/.test(c)) depth--;
    if (depth < 0) return null;
    if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c;
  }
  return depth ? null : out.map((x) => x.trim()).filter(Boolean);
}
// The text between the parenthesis at `from` and the one that closes it, or null.
function inside(line, from) {
  let depth = 0;
  for (let i = from; i < line.length; i++) { if (line[i] === '(') depth++; else if (line[i] === ')' && !--depth) return line.slice(from + 1, i); }
  return null;
}
function arity(line) {
  const m = line.match(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?\s+([\w$]+)\s*(?:<[^(]*>)?|const\s+([\w$]+)\s*=\s*(?:async\s*)?)\(/);
  const args = m && split(inside(line, m[0].length - 1) ?? '(');
  return args ? { name: m[1] || m[2], min: args.filter((a) => !/^\.\.\.|^\w+\?|=/.test(a)).length, max: args.some((a) => a.startsWith('...')) ? Infinity : args.length } : null;
}

// What a unified diff takes away. → { gone: [path], names: [{ name, kind: symbol | flag | env | script | args, from, was?, now? }] }
export function factsOf(diff) {
  const gone = [], minus = [], plus = [];
  let from = '', to = '';
  for (const raw of String(diff || '').slice(0, LIMITS.diff).split('\n')) {
    const line = raw.replace(/\r$/, '').replace(/^((?:---|\+\+\+) [ab]\/.*)\t$/, '$1'); // git closes a name that has a space with a tab
    if (line.startsWith('diff --')) { from = to = ''; continue; }
    if (line.startsWith('rename from ')) { gone.push(line.slice(12)); continue; }
    if (/^--- (?:a\/|\/dev\/null)/.test(line)) { from = line.slice(4).replace(/^a\//, ''); continue; }
    if (/^\+\+\+ (?:b\/|\/dev\/null)/.test(line)) { to = line.slice(4).replace(/^b\//, ''); if (to === '/dev/null') gone.push(from); continue; }
    if (!from && !to) continue;
    if (line[0] === '-') minus.push([line.slice(1), from]); else if (line[0] === '+') plus.push([line.slice(1), to]);
  }
  const names = new Map(), add = (name, kind, file, more = {}) => { if (!names.has(`${kind} ${name}`)) names.set(`${kind} ${name}`, { name, kind, from: file, ...more }); };
  const back = new Set(plus.flatMap(([l]) => l.match(/--[a-z][\w-]*|[\w$:.-]+/g) || [])), sig = new Map(plus.map(([l]) => arity(l)).filter(Boolean).map((a) => [a.name, a]));
  for (const [line, file] of minus) {
    if (DOC.test(file) || /(?:^|\/)(?:package-lock\.json|[\w.-]*lock(?:\.ya?ml|file)?)$/.test(file)) continue;
    const spec = /\.(?:spec|test)\.|_(?:spec|test)\.|(?:^|\/)(?:tests?|__tests__|spec)\//.test(file);
    if (!spec) {
      for (const name of exported(line)) if (distinct(name) && !back.has(name)) add(name, 'symbol', file);
      const old = arity(line), now = old && sig.get(old.name);
      if (now && distinct(old.name) && (now.min > old.min || now.max < old.max)) add(old.name, 'args', file, { was: old, now });
      for (const m of line.matchAll(/["'`](--[a-z][\w-]{3,})(?=["'`=\s])/g)) if (!COMMON_FLAG.test(m[1]) && !back.has(m[1])) add(m[1], 'flag', file);
    }
    for (const m of line.matchAll(/(?:env\.|environ(?:\.get)?[[(]["']|ENV(?:\.fetch\(|\[)["']|[gG]etenv\(["'])([A-Z][A-Z\d]*(?:_[A-Z\d]+)+)/g)) if (!COMMON_ENV.test(m[1]) && !back.has(m[1])) add(m[1], 'env', file);
    const row = path.posix.basename(file).startsWith('.env.') && line.match(/^#?\s*([A-Z][A-Z\d]*(?:_[A-Z\d]+)+)=/)?.[1];
    if (row && !COMMON_ENV.test(row) && !back.has(row)) add(row, 'env', file);
    const script = path.posix.basename(file) === 'package.json' && line.match(/^\s+"([\w:.-]+)":\s*"(?![\^~]?\d|workspace:|\*")/)?.[1];
    if (script && !plus.some(([l]) => l.includes(`"${script}":`))) add(script, 'script', file);
  }
  return { gone: [...new Set(gone)], names: [...names.values()].slice(0, LIMITS.names) };
}

// The project's living documents: those of the root, of its docs folders and beside the changed files, within the limits. → [path relative to the root]
export function docFiles(root, changed = []) {
  const out = new Set();
  let dirs = 0;
  const list = (dir) => { try { return dirs++ < LIMITS.dirs ? fs.readdirSync(path.join(root, dir), { withFileTypes: true }) : []; } catch { return []; } };
  const take = (dir, e) => { const rel = dir ? `${dir}/${e.name}` : e.name; if (out.size < LIMITS.files && e.isFile() && DOC.test(e.name) && !PAST_FILE.test(e.name)) try { if (fs.statSync(path.join(root, rel)).size <= LIMITS.bytes) out.add(rel); } catch {} };
  const walk = (dir, depth) => { for (const e of list(dir)) if (e.isDirectory()) { if (depth < LIMITS.depth && !PAST_DIR.test(e.name)) walk(`${dir}/${e.name}`, depth + 1); } else take(dir, e); };
  const top = list('');
  for (const e of top) if (!e.isDirectory()) take('', e);
  const near = new Set();
  for (const f of changed) for (let d = path.posix.dirname(f); d !== '.' && !d.startsWith('..') && !near.has(d); d = path.posix.dirname(d)) near.add(d);
  for (const d of near) if (!d.split('/').some((x) => PAST_DIR.test(x) || DOC_DIR.test(x))) for (const e of list(d)) if (!e.isDirectory()) take(d, e);
  for (const e of top) if (e.isDirectory() && DOC_DIR.test(e.name)) walk(e.name, 1); // last: a large docs folder must not use up the limits of the page beside the code
  return [...out];
}

// The lines of a document that speak of the present, each with its code (inline or fenced). → [{ n, text, code }]
function livingLines(text) {
  const all = String(text).split(/\r?\n/), out = [];
  if (GENERATED.test(all.slice(0, 5).join('\n'))) return out;
  let fence = '', past = 0;
  all.forEach((line, i) => {
    const mark = line.match(/^\s*(```+|~~~+)/)?.[1];
    if (mark && !line.trim().slice(mark.length).includes(mark)) { fence = !fence ? mark[0] : mark[0] === fence ? '' : fence; return; }
    const head = !fence && line.match(/^(#{1,6})\s+(.*)/);
    if (head) { if (past && head[1].length <= past) past = 0; if (!past && PAST_HEADING.test(head[2])) past = head[1].length; }
    if (past || PAST_LINE.test(line)) return;
    out.push({ n: i + 1, text: line, code: fence ? line : [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]).join('\n') });
  });
  return out;
}

// A path a line writes against one that is gone: the same file from the root, from a folder above it, or by its bare name. → the text written, or null
function writesPath(text, gone) {
  const base = path.posix.basename(gone);
  for (const m of text.matchAll(new RegExp(`(?<![\\w-])([\\w./@-]*/)?${esc(base)}(?![\\w-]|\\.\\w)`, 'g'))) {
    const said = (m[1] || '').replace(/^(?:\.{1,2}\/)+/, '') + base;
    if (said === gone || gone.endsWith(`/${said}`) || said.endsWith(`/${gone}`)) return said.endsWith(`/${gone}`) ? gone : said;
  }
  return null;
}
function says(line, fact) {
  const { name, kind } = fact, word = new RegExp(`(?<![\\w$-])${esc(name)}(?![\\w$-])`);
  if (!line.text.includes(name)) return false;
  if (kind === 'env') return word.test(line.text);
  if (kind === 'script') return !/\bcd\s/.test(line.text) && new RegExp(`\\b(?:npm run|(?:pnpm|yarn|bun)(?: run)?) ${esc(name)}(?![\\w:.-])`).test(line.code);
  // an option is the project's own only beside the file it was read in: another tool may have the same one
  if (kind === 'flag') { const stem = path.posix.basename(fact.from).replace(/\.\w+$/, ''); return word.test(line.code) && (stem.length >= 4 && new RegExp(`(?<![\\w-])${esc(stem)}(?![\\w-])`).test(line.text)); }
  if (kind === 'args') {
    const at = line.code.search(new RegExp(`(?<![\\w$.])${esc(name)}\\(`)), args = at < 0 ? null : split(inside(line.code, at + name.length) ?? '(');
    return !!args?.length && !args.some((a) => /^\.\.\.|^…/.test(a)) && args.length >= fact.was.min && args.length <= fact.was.max && (args.length < fact.now.min || args.length > fact.now.max);
  }
  return word.test(line.code);
}

// Which of the hits are true: a document git ignores is not the project's, and a name or a path the code still has was not removed. Two git processes; when one cannot
// answer, nothing is said.
function confirmed(root, hits) {
  const run = (...a) => { const r = git(root, a, { encoding: 'utf8', timeout: 3000 }); return r.error || r.status > 1 || r.status === null ? null : String(r.stdout || ''); };
  const files = hits.filter((h) => h.kind === 'file'), names = [...new Set(hits.filter((h) => h.kind !== 'file' && h.kind !== 'args').map((h) => (h.kind === 'script' ? `"${h.name}":` : h.name)))];
  const listed = run('ls-files', '-z', '-c', '-o', '--exclude-standard', '--', ...new Set([...hits.map((h) => `:(literal)${h.doc}`), ...files.map((h) => `:(glob)**/${path.posix.basename(h.gone).replace(/[[\]*?\\]/g, '\\$&')}`)]));
  if (listed === null) return [];
  const known = new Set(listed.split('\0').filter(Boolean)), here = [...known].filter((f) => fs.existsSync(path.join(root, f)));
  const grep = names.length ? run('grep', '--untracked', '-w', '-h', '-o', '-F', '-I', ...names.flatMap((x) => ['-e', x]), '--', '.', ...['md', 'mdx', 'rst', 'adoc'].map((x) => `:(exclude,icase)*.${x}`)) : '';
  if (grep === null) return [];
  const alive = new Set(grep.split('\n').map((x) => x.trim()));
  return hits.filter((h) => known.has(h.doc) && (h.kind === 'args' || (h.kind === 'file' ? !here.some((f) => f === h.name || f.endsWith(`/${h.name}`)) : !alive.has(h.kind === 'script' ? `"${h.name}":` : h.name))));
}

// `diffs`: [{ root, text }], the diffs the secrets testigo read; `changed`: every file of the task. → { stale: [{ doc, line, name, kind }], touched: [doc] }
export function docDrift({ diffs = [], changed = [] }) {
  const byRoot = new Map(), out = { stale: [], touched: [] };
  for (const d of diffs) if (d.root && d.text) byRoot.set(d.root, `${byRoot.get(d.root) || ''}\n${d.text}`);
  for (const [root, text] of [...byRoot].slice(0, 3)) {
    const facts = factsOf(text), base = `${norm(real(root))}/`;
    if (!facts.gone.length && !facts.names.length) continue;
    const rel = changed.map((f) => slash(real(f))).filter((f) => norm(f).startsWith(base)).map((f) => f.slice(base.length)), mine = new Set(rel.map(norm));
    const docs = docFiles(root, [...rel, ...facts.gone]), hits = [];
    out.touched.push(...docs.filter((d) => mine.has(norm(d))));
    const removed = facts.gone.filter((f) => !fs.existsSync(path.join(root, f)));
    let total = 0;
    for (const doc of docs) {
      if (mine.has(norm(doc)) || total > LIMITS.total) continue;
      let body = '';
      try { body = fs.readFileSync(path.join(root, doc), 'utf8'); } catch { continue; }
      total += body.length;
      const names = facts.names.filter((f) => body.includes(f.name)), files = removed.filter((f) => body.includes(path.posix.basename(f)));
      if (!names.length && !files.length) continue;
      const lines = livingLines(body);
      for (const f of names) { const at = lines.find((l) => says(l, f)); if (at) hits.push({ doc, line: at.n, name: f.name, kind: f.kind }); }
      for (const gone of files) for (const l of lines) { const name = writesPath(l.text, gone); if (name) { if (!hits.some((h) => h.doc === doc && h.name === name)) hits.push({ doc, line: l.n, name, kind: 'file', gone }); break; } }
    }
    if (hits.length) out.stale.push(...confirmed(root, hits.slice(0, 60)).map(({ gone, ...h }) => h));
  }
  return out;
}

// The line that says what is not documented and why: "Documentación: nada ← <why>", its part of the plan, or a "Decidí:" about it. → [{ line, docs: the documents it names }]
export function saidNoDocs(texts) {
  const text = [].concat(texts).join('\n').replace(/\*\*|__/g, '').replace(/^(#+\s*Documentaci[oó]n)\s*\n+/gim, 'Documentación: '), out = [];
  // the refusal opens the statement, or follows the documents it is about: "actualizar X, que ya no es cierto" refuses nothing, and a decision counts when it is about documenting
  for (const m of text.matchAll(/^[ \t\-*>]*(?:Documentaci[oó]n:[ \t]*(?=(?:(?:[\w./-]+\.(?:md|mdx|rst|adoc)`?|[`,:]|y|and)[ \t]*)*(?:nada|no|omitid[oa]|sin|nothing|none|unchanged)\b)|Decid[ií]:[ \t]*(?=(?:no|sin)[ \t]+(?:se[ \t]+)?(?:document|(?:tocar|toca|actualizar|actualiza|cambiar|cambia)[ \t]+(?:la[ \t]+documentaci|`?[\w./-]+\.(?:md|mdx|rst|adoc)\b))))([^\n]*?(?:←|\(|<-)[ \t]*[^\s)][^\n]{2,})/gimu)) out.push({ line: m[0].trim().slice(0, 160), docs: m[1].split(/←|<-/)[0].match(/[\w./-]+\.(?:md|mdx|rst|adoc)\b/gi) || [] });
  return out;
}
export const excusedBy = (doc, said) => said.find((s) => !s.docs.length || s.docs.some((d) => norm(doc) === norm(d) || norm(doc).endsWith(`/${norm(d)}`)));
