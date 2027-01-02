// Waymark 2.0.25 · point 21 (docs/adr/0113): a task is taken back as a faulty batch is, without throwing the others away. Run: node --test tests/recall.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-recall-'));
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm'); process.env.WAYMARK_SIGNING_KEY = '';
process.env.GIT_CONFIG_GLOBAL = path.join(base, 'gitconfig'); fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\n\tname = t\n\temail = t@localhost\n');
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const R = await import(`file://${SCRIPTS}/recall.mjs`);
const { appendRecord, readTaskRecords, projectHome, verifyChain, readRecords } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { precedentFor } = await import(`file://${SCRIPTS}/precedent.mjs`);
const { orderFile, openOrders } = await import(`file://${SCRIPTS}/lib/order.mjs`);

const DAY = new Date().toLocaleDateString('sv'), id = (k) => `${DAY} · T${k}`;
let n = 0;
function repo(files) {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, '.waymark', 'orders'), { recursive: true });
  const git = (...a) => { const r = spawnSync('git', a, { cwd: d, encoding: 'utf8' }); if (r.status) throw new Error(`${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const put = (o) => { for (const [f, t] of Object.entries(o)) { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); } };
  git('init', '-q', '-b', 'main'); git('config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n'); fs.writeFileSync(path.join(d, '.git', 'info', 'exclude'), '.waymark/\n');
  put(files); git('add', '-A'); git('commit', '-qm', 'chore: start');
  let at = Date.now() - 600000;
  const task = (k, msg, o, more = {}) => {
    put(o); git('add', '-A'); git('commit', '-qm', `${msg}\n\nWaymark-Task: ${id(k)}`); const sha = git('rev-parse', 'HEAD');
    fs.writeFileSync(orderFile(path.join(d, '.waymark'), id(k)), `# T${k} · ${msg}\n\n**Resultado:** ✔ hecho\n`);
    appendRecord(d, { id: id(k), agent: 'claude', at: new Date(at += 1000).toISOString(), session: `s${k}`, prompt: msg, files: Object.keys(o).map((f) => path.join(d, f)), commits: [sha], decisions: [], commands: [], cierre: `## Cierre · ${id(k)}\nResultado: hecho\nDecidí: usar porcentaje ← lo pide el cupón\nEvidencia: observada x\nAprendido: y`, outcome: { result: 'hecho' }, ...more });
    return sha;
  };
  return { d, git, put, task };
}
const TOTAL = 'export const total = (xs) => {\n  let sum = 0;\n  for (const x of xs) sum += x;\n  return sum;\n};\n', TEST = (n, body) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`;
// three tasks one over the other: the total, the coupon (the one in the middle) and the mail
const chain = () => {
  const r = repo({ 'package.json': '{"type":"module"}' });
  r.task(1, 'feat: total del carrito', { 'src/total.js': TOTAL, 'src/total.test.js': TEST(1, "import { total } from './total.js';\ntest('t', () => assert.equal(total([1, 2]), 3));") });
  r.task(2, 'feat: cupón del carrito', { 'src/coupon.js': "export const coupon = (sum, pct) => sum - (sum * pct) / 100;\n", 'src/total.js': TOTAL.replace('return sum;', 'return Math.round(sum);') });
  return r;
};
const suite = (d) => spawnSync(process.execPath, ['--test'], { cwd: d, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } }).status;
const plan = (d, k, o) => R.planRecall(d, [id(k)], o);

test('21: first it shows everything the task touched, and changes nothing', () => {
  const { d, git, task } = chain(); task(3, 'feat: correo', { 'src/mail.js': "import { total } from './total.js';\nexport const mail = (xs) => `Total ${total(xs)}`;\n", 'src/mail.test.js': TEST(3, "import { mail } from './mail.js';\ntest('m', () => assert.equal(mail([1]), 'Total 1'));") });
  const p = plan(d, 2);
  assert.deepEqual(p.files.sort(), ['src/coupon.js', 'src/total.js']); assert.equal(p.commits.length, 1); assert.ok(p.decisions.some((x) => /porcentaje/.test(x)));
  assert.deepEqual(p.clashes, []); assert.deepEqual(p.broken, []);
  assert.equal(git('status', '--porcelain'), ''); assert.equal(git('worktree', 'list').split('\n').length, 1, 'the copy it tried in is gone');
  assert.match(R.planText(p), /T2[\s\S]*src\/coupon\.js[\s\S]*Se puede retirar/);
});

test('21: the one in the middle goes, the others go on passing their tests, history is not rewritten and the record tells it', () => {
  const { d, git, task } = chain(); task(3, 'feat: correo', { 'src/mail.js': "import { total } from './total.js';\nexport const mail = (xs) => `Total ${total(xs)}`;\n", 'src/mail.test.js': TEST(3, "import { mail } from './mail.js';\ntest('m', () => assert.equal(mail([1]), 'Total 1'));") });
  const before = git('rev-list', '--count', 'HEAD'), a = R.applyRecall(d, [id(2)], { reason: 'el cupón no se va a usar' });
  assert.equal(a.state, 'ready', a.text); assert.equal(git('rev-list', '--count', 'HEAD'), before, 'nothing is committed before its tests');
  assert.ok(a.tests.some((t) => /total\.test\.js/.test(t)) && a.tests.some((t) => /mail\.test\.js/.test(t)), 'it names the tests of what it touches');
  assert.equal(suite(d), 0);
  const c = R.commitRecall(d, { by: id(4) });
  assert.equal(c.state, 'done', c.text); assert.equal(fs.existsSync(path.join(d, 'src/coupon.js')), false); assert.equal(fs.readFileSync(path.join(d, 'src/total.js'), 'utf8'), TOTAL);
  assert.equal(Number(git('rev-list', '--count', 'HEAD')), Number(before) + 1); assert.match(git('log', '-1', '--format=%B'), new RegExp(`el cupón no se va a usar[\\s\\S]*Waymark-Recall: ${id(2)}[\\s\\S]*Waymark-Task: ${id(4)}`));
  const home = projectHome(d), recs = readTaskRecords(home), t2 = recs.find((r) => r.id === id(2) && !r.kind);
  assert.equal(t2.recalled.by, id(4)); assert.equal(t2.recalled.reason, 'el cupón no se va a usar'); assert.equal(t2.recalled.commit, c.commit); assert.equal(t2.prompt, 'feat: cupón del carrito', 'the task stays in the chain');
  assert.equal(verifyChain(readRecords(home.log)).ok, true);
  assert.match(fs.readFileSync(orderFile(home.dir, id(2)), 'utf8'), /Resultado:\*\* ✘ retirada/); assert.deepEqual(openOrders(home.dir), []);
  assert.match(fs.readFileSync(home.tasks, 'utf8'), /T2[^\n]*retirada/);
  assert.notEqual(precedentFor('feat: cupón del carrito', recs, 0)?.task, id(2), 'and it is no example for the next one');
  assert.match(plan(d, 2).error, /ya se retiró/);
});

test('21: a later task that uses it is said with the file and the line, and offers both ways', () => {
  const { d, git, task } = chain(); task(3, 'feat: pago', { 'src/pay.js': "import { coupon } from './coupon.js';\n\nexport const pay = (sum) => coupon(sum, 10);\n" });
  const p = plan(d, 2);
  assert.ok(p.broken.some((b) => b.file === 'src/pay.js' && b.line === 1 && b.task === id(3)), JSON.stringify(p.broken));
  assert.ok(p.broken.some((b) => b.file === 'src/pay.js' && b.line === 3));
  assert.match(R.planText(p), /src\/pay\.js:3[\s\S]*--with "[^"]*T3"[\s\S]*--fix/);
  const no = R.applyRecall(d, [id(2)], { reason: 'x' }); assert.equal(no.state, 'refused'); assert.equal(git('status', '--porcelain'), '');
  const both = R.applyRecall(d, [id(2), id(3)], { reason: 'x' }); assert.equal(both.state, 'ready', both.text);
  R.commitRecall(d, { by: id(4) }); assert.equal(fs.existsSync(path.join(d, 'src/pay.js')), false);
  assert.ok(readTaskRecords(projectHome(d)).filter((r) => r.recalled).length === 2);
  assert.equal(new Set(readRecords(projectHome(d).log).filter((r) => r.kind === 'recall').map((r) => r.at)).size, 2, 'each with its own time: a clone tells them apart');
});

test('21: a later task over the same lines clashes; --fix leaves only that to be corrected, and it is committed once it is', () => {
  const { d, git, task, put } = chain(); task(3, 'feat: céntimos', { 'src/total.js': TOTAL.replace('return sum;', 'return Math.round(sum) + 0.5;') });
  const p = plan(d, 2);
  assert.deepEqual(p.clashes.map((c) => [c.file, c.line, c.task]), [['src/total.js', 4, id(3)]]);
  const f = R.applyRecall(d, [id(2)], { reason: 'no gusta', fix: true }); assert.equal(f.state, 'fix', f.text); assert.match(f.text, /src\/total\.js/);
  assert.equal(R.commitRecall(d, { by: id(4) }).state, 'refused', 'with the marks still there it is not committed');
  put({ 'src/total.js': TOTAL.replace('return sum;', 'return sum + 0.5;') });
  const c = R.commitRecall(d, { by: id(4) }); assert.equal(c.state, 'done', c.text); assert.equal(git('status', '--porcelain', '-uno'), ''); assert.match(fs.readFileSync(path.join(d, 'src/total.js'), 'utf8'), /sum \+ 0\.5/);
});

test('21: a file a later task deleted does not come back by itself', () => {
  const { d, git, task } = chain(); fs.rmSync(path.join(d, 'src/total.js')); fs.rmSync(path.join(d, 'src/total.test.js')); task(3, 'refactor: fuera el total', { 'src/other.js': 'export const o = 1;\n' });
  assert.equal(plan(d, 2).clashes[0]?.file, 'src/total.js'); const f = R.applyRecall(d, [id(2)], { reason: 'x', fix: true }); assert.equal(f.state, 'fix'); assert.match(f.text, /git rm/);
  assert.equal(R.commitRecall(d, { by: id(4) }).state, 'refused'); git('rm', '-q', 'src/total.js'); assert.equal(R.commitRecall(d, { by: id(4) }).state, 'done'); assert.equal(fs.existsSync(path.join(d, 'src/total.js')), false);
});

test('21: the line that keeps .waymark/ out of git does not go with the task that happened to commit it; one the task wrote does', () => {
  const { d, git, task } = chain(); task(5, 'feat: a', { 'src/a.js': 'export const a = 1;\n', '.gitignore': '# Waymark (.waymark/ is local)\n.waymark/\n' }); task(6, 'feat: b', { 'src/b.js': 'export const b = 1;\n', '.gitignore': '# Waymark (.waymark/ is local)\n.waymark/\ndist/\n' });
  R.applyRecall(d, [id(6)], { reason: 'x' }); assert.doesNotMatch(fs.readFileSync(path.join(d, '.gitignore'), 'utf8'), /dist/); R.undoRecall(d);
  assert.equal(R.applyRecall(d, [id(5)], { reason: 'x' }).state, 'ready'); assert.match(fs.readFileSync(path.join(d, '.gitignore'), 'utf8'), /\.waymark\//); assert.equal(fs.existsSync(path.join(d, 'src/a.js')), false);
});

test('21: it is left as it was with --undo, and work not saved stops it before it starts', () => {
  const { d, git, put } = chain();
  R.applyRecall(d, [id(2)], { reason: 'x' }); assert.notEqual(git('status', '--porcelain'), ''); assert.equal(R.undoRecall(d).state, 'undone'); assert.equal(git('status', '--porcelain'), '');
  put({ 'src/total.js': 'mine' }); const r = R.applyRecall(d, [id(2)], { reason: 'x' }); assert.equal(r.state, 'refused'); assert.match(r.text, /sin guardar/); assert.equal(fs.readFileSync(path.join(d, 'src/total.js'), 'utf8'), 'mine');
});

test('21: what git does not undo is told apart: a migration stays and needs its opposite, a published version, a dependency', () => {
  const { d, git, task } = repo({ 'package.json': '{"name":"x","version":"1.0.0"}' });
  task(1, 'feat: tabla de cupones', { 'db/migrate/001_coupons.sql': 'create table coupons();\n', 'src/a.js': 'export const a = 1;\n', 'package.json': '{"name":"x","version":"1.1.0","dependencies":{"left-pad":"1.3.0"}}' }, { commands: ['npm publish', 'curl -X POST https://x.test/hook'] }); git('tag', 'v1.1.0');
  const p = plan(d, 1), text = R.planText(p);
  assert.match(text, /db\/migrate\/001_coupons\.sql[^\n]*se queda/); assert.match(text, /v1\.1\.0/); assert.match(text, /npm publish/); assert.match(text, /dependencias/);
  assert.equal(R.applyRecall(d, [id(1)], { reason: 'x' }).state, 'ready'); assert.ok(fs.existsSync(path.join(d, 'db/migrate/001_coupons.sql')), 'a migration that may have run is not deleted'); assert.equal(fs.existsSync(path.join(d, 'src/a.js')), false);
});

test('21: what the user does meanwhile is never lost nor taken in: --undo and --commit touch only what the recall did', () => {
  for (const end of ['undo', 'commit']) {
    const { d, git, put, task } = chain(); task(3, 'feat: nota', { 'src/note.js': 'export const note = 1;\n' });
    R.applyRecall(d, [id(2)], { reason: 'x' }); put({ 'src/note.js': 'mine\n' });
    const r = end === 'undo' ? R.undoRecall(d) : R.commitRecall(d, { by: id(4) }); assert.match(r.text, /src\/note\.js/);
    assert.equal(fs.readFileSync(path.join(d, 'src/note.js'), 'utf8'), 'mine\n', end); assert.equal(git('status', '--porcelain', '-uno'), 'M src/note.js');
  }
});

test('21: in a worktree it works on that worktree; a commit shared with another task, or of another, is not undone in silence; a name with accents is a file like any other', () => {
  const { d, git, put } = chain(), wt = path.join(base, 'wt'); git('worktree', 'add', '-q', '-b', 'side', wt);
  assert.equal(R.applyRecall(wt, [id(2)], { reason: 'x' }).state, 'ready'); assert.equal(fs.existsSync(path.join(wt, 'src/coupon.js')), false); assert.ok(fs.existsSync(path.join(d, 'src/coupon.js'))); R.undoRecall(wt); assert.ok(fs.existsSync(path.join(wt, 'src/coupon.js')));
  put({ 'src/niño.js': 'export const a = 1;\n', 'db/migrate/001_añadir.sql': 'create table x();\n' }); git('add', '-A'); git('commit', '-qm', `feat: dos\n\nWaymark-Task: ${id(5)}\nWaymark-Task: ${id(6)}`); const two = git('rev-parse', 'HEAD');
  const p = plan(d, 5); assert.deepEqual(p.shared.map((s) => s.tasks), [[id(6)]]); assert.match(R.planText(p), /T6/); assert.equal(R.applyRecall(d, [id(5)], { reason: 'x' }).state, 'refused');
  assert.equal(R.applyRecall(d, [id(5), id(6)], { reason: 'x' }).state, 'ready'); assert.ok(fs.existsSync(path.join(d, 'db/migrate/001_añadir.sql'))); assert.equal(fs.existsSync(path.join(d, 'src/niño.js')), false); R.undoRecall(d); assert.ok(fs.existsSync(path.join(d, 'src/niño.js')));
  appendRecord(d, { id: id(7), at: new Date().toISOString(), session: 's7', prompt: 'x', files: [], commits: [two] }); assert.match(plan(d, 7).error, /sin commit/);
});

test('21: a task with no commit, one that does not exist, and a reason that is missing are said', () => {
  const { d } = chain(); appendRecord(d, { id: id(3), at: new Date().toISOString(), session: 's3', prompt: 'x', files: [path.join(d, 'a')], commits: [] });
  assert.match(plan(d, 3).error, /sin commit/); assert.match(plan(d, 9).error, /T9/); assert.equal(R.applyRecall(d, [id(2)], {}).state, 'refused');
});

test('21: in the user\'s words, with the number of the task; other messages about a task start nothing', () => {
  for (const t of ['quita lo que hiciste en la T5', 'Retira la T5 por favor', 'deshaz todo lo de la tarea T5', 'no me gustó, revierte T5', 'undo T5', 'quiero que quites los cambios de la T5']) assert.equal(R.recallAsked(t), 'T5', t);
  for (const t of ['quita el botón que agregaste en la T5', 'sigue con la T5', '¿qué hiciste en la T5?', 'no quites lo de la T5', 'elimina el archivo a.js y sigue con T5', 'cuando te diga "quita lo que hiciste en la T5" qué pasa', 'quita el margen', 'retira la T5 del plan y sigue']) assert.equal(R.recallAsked(t), '', t);
});
