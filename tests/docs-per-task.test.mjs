// Waymark 2.0.24 · docs/adr/0092: what a task changed, renamed or removed and the project's documentation still names. The testigo "Documentación" (recorded, never
// blocks), its counter-examples, its cost, and the texts that say the step. Run: node --test tests/docs-per-task.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SKILLS = path.join(ROOT, 'skills'), SCRIPTS = path.join(SKILLS, 'waymark', 'scripts');
const spawned = [], orig = cp.spawnSync; // every git process this process starts
cp.spawnSync = function (cmd, args, ...rest) { if (cmd === 'git') spawned.push((args || []).join(' ')); return orig.call(this, cmd, args, ...rest); };
syncBuiltinESMExports();
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-dd-')), temps = [home];
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = home; process.env.WAYMARK_AGENTS_HOME = home;
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const load = (f) => import(`file://${SCRIPTS}/${f}`);
const S = await load('stop-hook.mjs'), T = await load('transcript.mjs'), W = await load('testigos.mjs'), D = await load('lib/drift.mjs');
const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), 'utf8');

const gitT = (cwd, ...a) => orig('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8' });
const put = (d, files) => { for (const [f, text] of Object.entries(files)) { const p = path.join(d, f); if (text === null) fs.rmSync(p); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); } } };
function repo(files) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wm-dd-'))); temps.push(d);
  gitT(d, 'init', '-q'); put(d, files); gitT(d, 'add', '-A'); gitT(d, 'commit', '-q', '-m', 'one');
  return d;
}
// The task changes `files` in the repo; the hook reads the same diff it reads for the secrets.
let n = 0;
const ID = '2026-12-29 · T1';
function task(d, files, { level = 'L2', said = '', cierre = '', result = 'hecho', commit = false, tools = [] } = {}) {
  put(d, files);
  let commits = [];
  if (commit) { gitT(d, 'add', '-A'); gitT(d, 'commit', '-q', '-m', 'two'); commits = [gitT(d, 'rev-parse', 'HEAD').stdout.trim()]; }
  const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const turn = T.currentTurn([{ type: 'user', uuid: `p${++n}`, message: { role: 'user', content: 'mejora los pedidos' } }, say(`Waymark → ${level} · dept-backend${said ? `\n${said}` : ''}`), ...tools.map(([name, input], i) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `u${n}-${i}`, name, input }] } }))]);
  const diffs = [], reply = `## Cierre · ${ID}\nResultado: ${result}\n${cierre ? `${cierre}\n` : ''}Evidencia: inferida de x (check: y)\nAprendido: x ← y`;
  const ctx = { cwd: d, root: d, gitChanged: Object.keys(files).map((f) => path.join(d, f)), ids: { next: ID, known: new Set() }, decisions: [], agent: 'claude', diffs, scanSecrets: (list) => W.secretSources(list, commits, d, null, 0, diffs) };
  const g = S.cierreGaps(turn, reply, turn.tools, [turn.prompt], ctx);
  return { g, step: g.steps.find((s) => s.id === 'documented') };
}
const why = (r) => { assert.equal(r.step.applies, true, 'it applies'); assert.equal(r.step.pass, false); assert.equal(r.step.unfinished, true, '⚠, never ✘'); return r.step.why.join(' '); };
const silent = (r, text) => assert.equal(r.step.applies, false, `${text}: ${r.step.why.join(' ')}`);
const CODE = 'export function buildInvoice(cart, user) {\n  return cart;\n}\nexport const OTHER = 1;\n';

test('a removed file, an exported symbol, a flag, a variable and a script the docs still name: each is said with the document and its line', () => {
  const base = { 'src/invoice.ts': CODE, 'src/legacyTotals.ts': 'export const a = 1;\n', 'cli/report.mjs': "const all = args.includes('--with-totals');\nconst u = process.env.REPORT_BASE_URL;\n", 'package.json': '{\n  "scripts": {\n    "dev": "x",\n    "report:all": "node cli/report.mjs"\n  }\n}\n' };
  const doc = (text) => ({ ...base, 'README.md': `# App\n\n${text}\n` });
  assert.match(why(task(repo(doc('See `src/legacyTotals.ts`.')), { 'src/legacyTotals.ts': null })), /README\.md:3 names src\/legacyTotals\.ts/);
  assert.match(why(task(repo(doc('Call `buildInvoice` first.')), { 'src/invoice.ts': CODE.replace('buildInvoice', 'createInvoice') })), /README\.md:3 names buildInvoice/);
  assert.match(why(task(repo(doc('Run `node cli/report.mjs --with-totals`.')), { 'cli/report.mjs': 'const u = process.env.REPORT_BASE_URL;\n' })), /README\.md:3 names --with-totals/);
  assert.match(why(task(repo(doc('Set REPORT_BASE_URL.')), { 'cli/report.mjs': "const all = args.includes('--with-totals');\n" })), /README\.md:3 names REPORT_BASE_URL/);
  assert.match(why(task(repo(doc('```\npnpm report:all\n```')), { 'package.json': '{\n  "scripts": {\n    "dev": "x"\n  }\n}\n' })), /README\.md:4 names report:all/);
});

test('a changed signature: the example that no longer fits it is said; one that fits, or a name with no arguments, is not', () => {
  const d = (text) => repo({ 'src/invoice.ts': CODE, 'docs/api.md': `# API\n\n${text}\n` }), now = { 'src/invoice.ts': CODE.replace('(cart, user)', '(cart)') };
  assert.match(why(task(d('`buildInvoice(cart, user)` returns it.'), now)), /docs\/api\.md:3 shows buildInvoice/);
  silent(task(d('`buildInvoice(cart)` returns it.'), now), 'it fits the new one');
  silent(task(d('`buildInvoice()` returns it.'), now), 'a name, not an example');
  silent(task(d('`buildInvoice(cart, user)` returns it.'), { 'src/invoice.ts': CODE.replace('(cart, user)', '(cart, user, tax = 0)') }), 'a new optional argument');
});

test('the work of a commit counts as the uncommitted one, and a file moved in the task is said by its old path', () => {
  const files = { 'src/invoice.ts': CODE, 'README.md': '# App\n\nSee [it](src/invoice.ts).\n' }, moved = { 'src/invoice.ts': null, 'lib/invoice.ts': CODE };
  assert.match(why(task(repo(files), moved, { commit: true })), /README\.md:3 names src\/invoice\.ts/);
  assert.match(why(task(repo(files), moved)), /README\.md:3 names src\/invoice\.ts/);
  silent(task(repo({ ...files, 'README.md': '# App\n\nSee `invoice.ts`.\n' }), moved), 'the bare name still exists');
});

test('✔ when the task touched the document; a line that says why not is an exception, for the documents it names', () => {
  const files = { 'src/invoice.ts': CODE, 'README.md': '# App\n\nCall `buildInvoice`.\n', 'docs/api.md': '# API\n\nCall `buildInvoice`.\n' }, now = { 'src/invoice.ts': CODE.replace('buildInvoice', 'createInvoice') };
  const both = task(repo(files), { ...now, 'README.md': '# App\n\nCall `createInvoice`.\n', 'docs/api.md': '# API\n\nCall `createInvoice`.\n' });
  assert.deepEqual([both.step.applies, both.step.pass, both.step.exception], [true, true, undefined]);
  const one = why(task(repo(files), { ...now, 'README.md': '# App\n\nCall `createInvoice`.\n' }));
  assert.match(one, /docs\/api\.md:3/); assert.doesNotMatch(one, /README/);
  for (const line of ['Documentación: nada ← la página se retira mañana', '## Documentación\nnada ← la página se retira mañana', 'Decidí: no actualizar la documentación ← la página se retira mañana'])
    assert.match(task(repo(files), now, { said: line }).step.exception, /se retira mañana/, line);
  assert.match(task(repo(files), now, { cierre: 'Documentación: nada ← la página se retira mañana' }).step.exception, /se retira/);
  assert.match(why(task(repo(files), now, { said: 'Documentación: README.md sin cambios ← se reescribe en otra tarea' })), /docs\/api\.md:3/, 'it answers only for the document it names');
  for (const other of ['Decidí: sin ADR, solo documentación ← no es estructural', 'Decidí: no crear una página nueva, actualizar la documentación existente ← la cubre']) why(task(repo(files), now, { said: other })); // a decision about something else
  assert.match(why(task(repo(files), now, { said: 'Decidí: no tocar README.md ← se reescribe en otra tarea' })), /docs\/api\.md:3/);
  const l3 = repo({ ...files, '.gitignore': '.waymark/\n', '.waymark/plans/2026-12-29-T1.md': '# Plan\n\n## Documentación\nnada ← la página se retira mañana\n' });
  assert.match(task(l3, now, { level: 'L3', tools: [['Read', { file_path: path.join(l3, '.waymark/plans/2026-12-29-T1.md') }]] }).step.exception, /se retira mañana/, 'said in the plan file');
  why(task(repo(files), now, { said: 'Documentación: nada' })); // no reason, no exception
  why(task(repo(files), now, { said: 'Documentación: actualizar README.md y docs/api.md, que ya no son ciertos ← cambió el nombre' })); // a promise is no refusal
  why(task(repo(files), now, { said: 'Documentación: actualiza README.md ← cambia el nombre' })); // said and not done
});

test('counter-examples: what still exists, what is common or short, and what another tool owns is not said', () => {
  const inv = (text) => repo({ 'src/invoice.ts': CODE, 'src/other.ts': 'import { buildInvoice } from "pkg";\n', 'README.md': `# App\n\n${text}\n` });
  silent(task(inv('Call `buildInvoice`.'), { 'src/invoice.ts': 'export const OTHER = 1;\n' }), 'the code still names it');
  const one = (code, text) => task(repo({ 'src/a.ts': code, 'README.md': `# App\n\n${text}\n` }), { 'src/a.ts': 'export const keep = 2;\n' });
  silent(one('export function close() {}\nexport const Button = 1;\nexport const id = 1;\n', 'Then `close` the `Button` and read its `id`.'), 'common words and short names');
  silent(one('export function buildInvoice() {}\n', 'We buildInvoicesDaily and rebuildInvoice.'), 'part of another word');
  silent(one('export function buildInvoice() {}\n', 'People say buildInvoice in prose.'), 'a symbol outside code');
  silent(one("run('tsc', ['--noEmitOnError']);\n", 'Check with `tsc --noEmitOnError`.'), 'a flag of another tool');
  silent(one("const e = process.env.NODE_ENV;\n", 'Set `NODE_ENV`.'), 'a variable everyone has');
  silent(one('const private1 = 1;\nfunction hiddenHelper() {}\n', 'See `hiddenHelper`.'), 'it was not exported');
  silent(task(repo({ 'src/a/index.ts': 'export {};\n', 'src/b/index.ts': 'export {};\n', 'README.md': '# App\n\nEach folder has an `index.ts`.\n' }), { 'src/a/index.ts': null }), 'a name other files have');
  silent(task(repo({ 'package.json': '{\n  "scripts": {\n    "dev": "x"\n  },\n  "dependencies": {\n    "left-pad": "^1.0.0"\n  }\n}\n', 'README.md': '# App\n\n`npm run dev`, `npm install left-pad`\n' }), { 'package.json': '{\n  "scripts": {\n    "dev": "y"\n  }\n}\n' }), 'a script that changed its command, a dependency');
});

test('counter-examples: history is not rewritten, and what is generated, ignored or installed is not the project\'s documentation', () => {
  const now = { 'src/invoice.ts': 'export const OTHER = 1;\n' }, at = (file, text = '# x\n\nCall `buildInvoice`.\n', more = {}) => task(repo({ 'src/invoice.ts': CODE, 'README.md': '# App\n', [file]: text, ...more }), now);
  for (const f of ['CHANGELOG.md', 'docs/adr/0001-x.md', 'docs/decisions/x.md', 'docs/plans/x.md', 'docs/archive/x.md', 'docs/2.0.16.md', 'docs/2026-01-02-notes.md', 'docs/release-notes.md', 'docs/01-diario-upgrade.md', 'node_modules/p/README.md', 'docs/dist/x.md']) silent(at(f), f);
  silent(at('docs/api.md', '<!-- Generated by typedoc; do not edit -->\n\nCall `buildInvoice`.\n'), 'generated');
  silent(at('docs/local.md', undefined, { '.gitignore': 'docs/local.md\n' }), 'ignored by git');
  silent(at('docs/guide.md', '# Guide\n\n## Changelog\n\n- 1.2: added `buildInvoice`\n'), 'the history inside a page');
  for (const l of ['`buildInvoice` was removed in 2.0.', 'dependía del viejo `buildInvoice`']) silent(at('docs/guide.md', `# Guide\n\n${l}\n`), l);
  assert.match(why(at('docs/guide.md', '# Guide\n\n## Migrations\n\nCall `buildInvoice`.\n')), /guide\.md:5/, 'the migrations of a database are no history');
  assert.match(why(at('docs/guide.md', '# Guide\n\n## Changelog\n\n- old\n\n## Usage\n\nCall `buildInvoice`.\n')), /docs\/guide\.md:9/, 'the section after it is read');
});

test('it does not apply with no documentation, with none that names the change, in a task left open, nor outside git', () => {
  const now = { 'src/invoice.ts': 'export const OTHER = 1;\n' };
  silent(task(repo({ 'src/invoice.ts': CODE }), now), 'no docs');
  silent(task(repo({ 'src/invoice.ts': CODE, 'README.md': '# App\n' }), now, { level: 'L1' }), 'an L1 with no related docs');
  assert.match(why(task(repo({ 'src/invoice.ts': CODE, 'README.md': '# App\n\n`buildInvoice`\n' }), now, { level: 'L1' })), /README\.md:3/, 'an L1 the docs name');
  silent(task(repo({ 'src/invoice.ts': CODE, 'README.md': '# App\n\n`buildInvoice`\n' }), now, { result: 'parcial' }), 'a task left open');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-dd-nogit-')); temps.push(d); put(d, { 'README.md': '`buildInvoice`\n', 'a.ts': 'x\n' });
  silent(task(d, now), 'no git');
});

test('cost: a task whose documentation names nothing it removed starts no git process; a hit starts two, and the reading has a limit', () => {
  const d = repo({ 'src/invoice.ts': CODE, 'README.md': '# App\n\n`buildInvoice`\n' });
  const diffs = (text) => [{ root: d, text }], diff = '--- a/src/invoice.ts\n+++ b/src/invoice.ts\n@@ -1 +0,0 @@\n';
  spawned.length = 0;
  assert.equal(D.docDrift({ diffs: diffs(`${diff}+export const added = 1;\n`), changed: [] }).stale.length, 0);
  assert.equal(D.docDrift({ diffs: diffs(`${diff}-export const neverWritten = 1;\n`), changed: [] }).stale.length, 0);
  assert.deepEqual(spawned, [], 'nothing asked');
  D.docDrift({ diffs: diffs(`${diff}-export function buildInvoice(cart, user) {\n`), changed: [] });
  assert.ok(spawned.length <= 2, spawned.join(' | '));
  const many = Object.fromEntries(Array.from({ length: D.LIMITS.files + 40 }, (_, i) => [`docs/p${i}.md`, '# p\n']));
  put(d, { ...many, 'docs/huge.md': `${'x'.repeat(D.LIMITS.bytes + 1)}\n\`buildInvoice\`\n` });
  const docs = D.docFiles(d, []);
  assert.ok(docs.length <= D.LIMITS.files); assert.ok(!docs.some((f) => f.endsWith('huge.md')));
});

test('names with accents and spaces, a git config with other prefixes, a linked path, and the page beside the code when docs is large', () => {
  const d = repo({ 'src/mi código.ts': CODE, 'docs/guía rápida.md': '# G\n\nCall `buildInvoice`; see `src/mi código.ts`.\n' });
  gitT(d, 'config', 'diff.mnemonicPrefix', 'true');
  assert.match(why(task(d, { 'src/mi código.ts': 'export const OTHER = 1;\n', 'src/información.ts': 'export const nuevo1 = 1;\n' })), /docs\/guía rápida\.md:3 names buildInvoice/);
  const e = repo({ 'src/orders/invoice.ts': CODE, 'src/orders/README.md': '# O\n\n`buildInvoice`\n', ...Object.fromEntries(Array.from({ length: D.LIMITS.files + 5 }, (_, i) => [`docs/p${i}.md`, '# p\n'])) });
  assert.match(why(task(e, { 'src/orders/invoice.ts': 'export const OTHER = 1;\n' })), /src\/orders\/README\.md:3/);
  const link = `${e}-link`; temps.push(link); fs.symlinkSync(e, link, 'junction');
  const text = '--- a/src/orders/invoice.ts\n+++ b/src/orders/invoice.ts\n-export function buildInvoice(cart, user) {\n';
  assert.deepEqual(D.docDrift({ diffs: [{ root: e, text }], changed: [path.join(link, 'src/orders/README.md')] }).stale, [], 'touched through a link');
  silent(task(repo({ 'src/invoice.ts': CODE, 'README.md': '# A\n\n```npm i```\n\nPeople say buildInvoice in prose.\n' }), { 'src/invoice.ts': 'export const OTHER = 1;\n' }), 'a fence closed on its own line');
});

test('the Stop hook, whole: the record keeps the testigo, the notice says it, nothing blocks, and a hit costs at most two git processes more', () => {
  const run = (doc) => {
    const d = repo({ 'src/invoice.ts': CODE, 'README.md': `# App\n\n${doc}\n`, '.gitignore': '.waymark/\n' }), own = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-dd-home-')), t = path.join(own, 't.jsonl'); temps.push(own);
    put(d, { '.waymark/memory.md': '# P\n\n## Work in progress\n', 'src/invoice.ts': 'export const OTHER = 1;\n' });
    const reply = `## Cierre · ${ID}\nResultado: hecho\nEvidencia: inferida de x (check: y)\nAprendido: x ← y`, say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
    fs.writeFileSync(t, [{ type: 'user', uuid: 'p1', message: { role: 'user', content: 'quita buildInvoice' } }, say('Waymark → L1 · dept-backend'), { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: path.join(d, 'src', 'invoice.ts'), old_string: CODE, new_string: 'export const OTHER = 1;\n' } }] } }, say(reply)].map((l) => JSON.stringify(l)).join('\n') + '\n');
    const pre = path.join(own, 'count.mjs'), count = path.join(own, 'n');
    fs.writeFileSync(pre, `import cp from 'node:child_process'; import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const o = cp.spawnSync; let n = 0; cp.spawnSync = function (c, a, ...r) { if (c === 'git') n++; return o.call(this, c, a, ...r); }; syncBuiltinESMExports(); process.on('exit', () => fs.appendFileSync(process.env.WM_COUNT, n + '\\n'));\n`);
    const r = orig(process.execPath, ['--import', `file://${pre}`, path.join(SCRIPTS, 'stop-hook.mjs')], { cwd: d, encoding: 'utf8', input: JSON.stringify({ session_id: 'dd', transcript_path: t, cwd: d, hook_event_name: 'Stop', last_assistant_message: reply, stop_hook_active: false }), env: { ...process.env, WAYMARK_HOME: own, WM_COUNT: count } });
    const log = fs.readFileSync(path.join(d, '.waymark', 'provenance.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).pop();
    return { out: r.stdout, rec: log, n: Number(fs.readFileSync(count, 'utf8').trim().split('\n').pop()) };
  };
  const hit = run('Call `buildInvoice`.'), none = run('Nothing about it.');
  assert.equal(hit.rec.evaluation.steps['Documentación'], 'exception', '⚠');
  assert.deepEqual(hit.rec.observed.documentation.stale, [{ doc: 'README.md', line: 3, name: 'buildInvoice', kind: 'symbol' }]);
  assert.match(hit.out, /README\.md:3/); assert.doesNotMatch(hit.out, /"decision":\s*"block"/);
  assert.equal(none.rec.evaluation.steps['Documentación'], undefined);
  assert.ok(hit.n - none.n <= 2, `${hit.n} and ${none.n}`);
});

test('factsOf: a name put back, moved between files or only re-indented was not removed', () => {
  const f = (a, b) => D.factsOf(`--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n${a}\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -1 +1 @@\n${b}\n`).names.map((x) => x.name);
  assert.deepEqual(f('-export const taxRate = 1;', '+export const other = 1;'), ['taxRate']);
  assert.deepEqual(f('-export const taxRate = 1;', '+export const taxRate = 1;'), []);
  assert.deepEqual(f('-export const taxRate = 1;', '+export { taxRate } from "./c";'), []);
});

test('the catalog holds it apart from "Docs", and the texts say the step once each', () => {
  const all = JSON.parse(read('waymark', 'routine.json')).testigos, t = all.find((x) => x.id === 'documented');
  assert.equal(t.enforce, 'record'); assert.equal(all.filter((x) => x.label === t.label).length, 1); assert.notEqual(t.label, 'Docs');
  const tpl = read('waymark', 'templates', 'plan.template.md'), part = tpl.match(/\*\*Documentación\*\*\n([^]*?)\n\n/)[1];
  for (const w of [/create/, /update/, /delete/, /nada ← /]) assert.match(part, w);
  assert.ok(tpl.indexOf('T<n>.1') < tpl.indexOf('**Documentación**') && tpl.indexOf('**Documentación**') < tpl.indexOf('**Lo que revisó el juez**'));
  assert.match(read('waymark', 'references', 'protocol', 'l2.md'), /Documentación/);
  const proc = read('dept-devex', 'procedures.md').match(/### Documentation of a task[^\n]*\n([^]*?)\n###? /)[1];
  for (const w of [/README/, /CHANGELOG/, /comments/i, /no longer/, /ADR/, /supersede/, /nada ← /]) assert.match(proc, w);
});
