// Waymark 2.0.22 · point 2 (docs/adr/0071): the way of working by level. L1 is one task with its related tests; L2 and L3 are a parent task whose subtasks (T<n>.1, T<n>.2: a dot, a
// follow-up keeps its letter, T<n>b) run one at a time; the whole suite runs only at the end of an L3 and of a large L2; the commits are suggested by function and made on the
// user's yes. Synthetic copies of the real-use patterns (ADR 0042). Run: node --test tests/level-flow.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-lf-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
process.env.WAYMARK_REVIEW_MODE = 'always';
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { owedAtClose } = await import(`file://${SCRIPTS}/tool-hook.mjs`);
const { subtasksOf, commitsSuggested } = await import(`file://${SCRIPTS}/stop-hook.mjs`);

const prompt = (text) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
let ids = 0;
const ran = (command, failed = false) => { const id = `t${++ids}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: failed ? 'x' : 'ok', is_error: failed }] } }]; };
const answered = (question, labels, chosen) => ({ type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question, options: labels.map((label) => ({ label })) }], answers: { [question]: chosen } } });
const day = new Date().toLocaleDateString('sv');
const files = (n) => Array.from({ length: n }, (_, i) => `/work/proj/src/m${i}.service.mjs`);
const turn = (level, edits, { declare = '', extra = [] } = {}) => [prompt('agrega reintentos al servicio de pedidos'), say(`Waymark → L${level} · dept-backend · skills: code-review`), ...(declare ? [say(declare)] : []), call('Skill', { skill: 'dept-backend' }), call('AskUserQuestion', { questions: [] }), answered('¿Cómo?', ['Backoff', 'Cola'], 'Backoff'), ...edits.map((f) => call('Edit', { file_path: f })), ...extra];
const cierre = (lines = '') => `## Cierre · ${day} · T1\nResultado: hecho\n${lines}Evidencia: observada timeouts en el log\nAprendido: x ← y`;

let n = 0;
function stop(lines, last) {
  const cwd = `/work/lf-${++n}`, transcript = path.join(home, `t-${n}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: transcript, cwd, session_id: `lf${n}`, last_assistant_message: last }), env: { ...process.env, WAYMARK_HOME: home }, encoding: 'utf8' });
  return { out: JSON.parse(r.stdout || '{}'), rec: readLog(cwd).find((x) => x.id) };
}

test('subtasksOf reads T<n>.<k> labels with their state from a Subtareas line, and nothing else', () => {
  assert.deepEqual(subtasksOf('Subtareas: T1.1 reintentos · T1.2 log por intento', 1).map((s) => [s.id, s.state]), [['T1.1', 'open'], ['T1.2', 'open']]);
  assert.deepEqual(subtasksOf('Subtareas: ✔T1.1 reintentos · ▶T1.2 log · ✘T1.3 doc', 1).map((s) => [s.id, s.state]), [['T1.1', 'done'], ['T1.2', 'open'], ['T1.3', 'failed']]);
  assert.deepEqual(subtasksOf('Subtareas: ✔T7.1 x', 1), [], 'another task\'s number is not this task\'s subtask');
  assert.deepEqual(subtasksOf('sin línea', 1), []);
  assert.deepEqual(subtasksOf('Seguimiento T1b', 1), [], 'a follow-up keeps its letter and is no subtask');
});

test('commitsSuggested reads the list of commits by function: message, files and the Waymark-Task trailer', () => {
  const text = `Commits sugeridos:\n- feat(orders): reintentos con backoff — src/a.mjs, src/a.spec.mjs\n- test(orders): casos de espera — tests/b.test.mjs\n`;
  const got = commitsSuggested(text);
  assert.equal(got.length, 2);
  assert.equal(got[0].message, 'feat(orders): reintentos con backoff');
  assert.deepEqual(got[0].files, ['src/a.mjs', 'src/a.spec.mjs']);
  assert.deepEqual(commitsSuggested('nada'), []);
});

test('a task that declares its subtasks and answers every one is recorded with them, hecho, and the Subtareas testigo passes', () => {
  const { rec } = stop(turn(2, files(2), { declare: 'Subtareas: T1.1 reintentos · T1.2 log por intento', extra: ran('node --check src/m0.service.mjs') }), cierre('Subtareas: ✔T1.1 reintentos · ✔T1.2 log por intento\n'));
  assert.deepEqual(rec.subtasks.map((s) => [s.id, s.state]), [['T1.1', 'done'], ['T1.2', 'done']]);
  assert.equal(rec.outcome.result, 'hecho');
  assert.equal(rec.evaluation.steps.Subtareas, true);
});

test('a parent with an unfinished subtask is parcial and its Subtareas testigo is ⚠, never a block', () => {
  const { out, rec } = stop(turn(2, files(2), { declare: 'Subtareas: T1.1 reintentos · T1.2 log por intento' }), cierre('Subtareas: ✔T1.1 reintentos · ▶T1.2 log por intento\n'));
  assert.notEqual(out.decision, 'block');
  assert.equal(rec.outcome.result, 'parcial');
  assert.match(String(rec.outcome.why), /subtarea/i);
  assert.equal(rec.evaluation.steps.Subtareas, 'exception');
});

test('declared and not answered in the Cierre is ⚠; never declared is no testigo at all', () => {
  const missing = stop(turn(2, files(2), { declare: 'Subtareas: T1.1 reintentos · T1.2 log' }), cierre());
  assert.equal(missing.rec.evaluation.steps.Subtareas, 'exception');
  const none = stop(turn(2, files(2)), cierre());
  assert.ok(!('Subtareas' in none.rec.evaluation.steps));
});

test('the whole suite is owed only at the end of an L3 or when something shared changed (2.0.25); how many files changed says nothing, and the related tests are not it', () => {
  const related = ran('node --test tests/orders.test.mjs'), full = ran('node --test tests/*.test.mjs');
  const l3 = (extra) => stop(turn(3, files(2), { extra }), cierre()).rec.evaluation.steps.Suite;
  assert.equal(l3(related), 'exception', 'L3 with only the related tests: ⚠, the suite was not run');
  assert.equal(l3(full), true, 'L3 with the whole suite after the last change: ✔');
  assert.ok(!('Suite' in stop(turn(2, files(6), { extra: related }), cierre()).rec.evaluation.steps), 'six files that nobody shares owe none (tests/affected.test.mjs has the shared ones)');
  assert.ok(!('Suite' in stop(turn(2, files(2), { extra: related }), cierre()).rec.evaluation.steps), 'a small L2 owes none');
  assert.ok(!('Suite' in stop(turn(1, files(1), { extra: related }), cierre()).rec.evaluation.steps), 'an L1 owes none');
});

test('a Cierre of a change with no commits suggested records the finding, and one that lists them keeps the list in the record', () => {
  const without = stop(turn(1, files(1), { extra: ran('node --check src/m0.service.mjs') }), cierre());
  assert.ok(without.rec.findings.some((f) => /commits/i.test(f)), JSON.stringify(without.rec.findings));
  const withList = stop(turn(1, files(1), { extra: ran('node --check src/m0.service.mjs') }), cierre('Commits sugeridos:\n- feat(orders): reintentos — src/m0.service.mjs\n'));
  assert.equal(withList.rec.suggestedCommits.length, 1);
  assert.ok(!withList.rec.findings.some((f) => /no commits suggested/i.test(f)));
});

test('the checklist handed at the first change says what each level owes', () => {
  const l1 = owedAtClose(['src/a.mjs'], 1), l2 = owedAtClose(['src/a.mjs'], 2), l3 = owedAtClose(['src/a.mjs'], 3);
  assert.match(l1, /affected tests/i);
  assert.match(l1, /never the whole suite|not the whole suite/i);
  assert.doesNotMatch(l1, /T<n>\.1/);
  assert.match(l2, /\*\*T<n>\.1 · <title>\*\*/);
  assert.match(l2, /one at a time|una a una/i);
  assert.match(l2, /something shared changed[^.]*the affected tests/i);
  assert.match(l3, /whole suite/i);
  for (const t of [l1, l2, l3]) assert.match(t, /Commits sugeridos/);
  for (const t of [l1, l2, l3]) assert.match(t, /never push|nunca push|never pushes/i);
});

test('tasks.md shows the subtasks of a parent under its result: done over declared', async () => {
  const P = await import(`file://${SCRIPTS}/provenance.mjs`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-lf-md-'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.mkdirSync(path.join(dir, '.waymark'));
  fs.writeFileSync(path.join(dir, '.waymark', 'memory.md'), '# Project: p\n\n## Work in progress\nRead first.\n');
  P.appendRecord(dir, { id: `${day} · T1`, at: new Date().toISOString(), session: 's', level: 2, prompt: 'x', files: [], cierre: '## Cierre\nResultado: parcial\nEvidencia: x\nAprendido: x ← y', outcome: { result: 'parcial' }, unresolved: [], findings: [], subtasks: [{ id: 'T1.1', state: 'done' }, { id: 'T1.2', state: 'open' }], evaluation: { score: '9/10', steps: {} } });
  P.refreshTasks(P.projectHome(dir), true);
  assert.match(fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8'), /1\/2 subtareas/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('review: a declared subtask the Cierre does not answer counts as open, so the parent is parcial', () => {
  const { rec } = stop(turn(2, files(2), { declare: 'Subtareas: T1.1 a · T1.2 b · T1.3 c' }), cierre('Subtareas: ✔T1.1 a\n'));
  assert.equal(rec.outcome.result, 'parcial');
  assert.deepEqual(rec.subtasks.map((s) => [s.id, s.state]), [['T1.1', 'done'], ['T1.2', 'open'], ['T1.3', 'open']]);
});

// ---- 2.0.24 (docs/adr/0089): what the user adds in the middle is one more subtask, and the commits cover all the work ----
const { outsideCommits } = await import(`file://${SCRIPTS}/lib/flow.mjs`), R0 = await import(`file://${SCRIPTS}/rule0-hook.mjs`);

test('a subtask added in a later line belongs to the same parent: answered it closes, forgotten it leaves the parent parcial', () => {
  const said = 'Subtareas: T1.1 reintentos · T1.2 log', added = 'Anotado.\nSubtareas: + T1.3 aviso al usuario';
  assert.deepEqual(subtasksOf(`${said}\n${added}`, 1).map((s) => [s.id, !!s.added]), [['T1.1', false], ['T1.2', false], ['T1.3', true]]);
  const close = (line) => stop(turn(2, files(2), { declare: `${said}\n${added}` }), cierre(`${line}\n`)).rec;
  assert.equal(close('Subtareas: ✔T1.1 a · ✔T1.2 b · ✔T1.3 c').outcome.result, 'hecho');
  assert.equal(close('Subtareas: ✔T1.1 a · ✔T1.2 b').outcome.result, 'parcial');
});

test('a message in the middle of a task is told where it goes; a stop, a thanks, a continue or a question is not an addition', () => {
  for (const p of ['otra cosa agrega el filtro por marca', 'se me olvidó: que también salga el logo', 'cambia el color del título', 'also add a test']) assert.match(R0.addedLine(p, 4), /stops nothing[^]*T4\.1 ·[^]*its own commit/, p);
  for (const p of ['para, no sigas', 'cancela eso', 'gracias', 'sigue', '¿por dónde voy?', '¿cómo funciona el filtro?', '']) assert.equal(R0.addedLine(p, 4), '', p);
});

test('a changed file no suggested commit names is recorded, and the next task is told to complete the list; a folder or a full list covers it', () => {
  const commits = [{ message: 'feat: a', files: ['src/a.ts', '`lib/`'] }];
  assert.deepEqual(outsideCommits(['/p/src/a.ts', '/p/lib/x/b.ts', '/p/src/c.ts'], commits), ['/p/src/c.ts']);
  assert.deepEqual(outsideCommits(['/p/src/c.ts'], [{ message: 'x', files: [] }]), [], 'a list with no files says nothing of them');
  const rec = (line) => stop(turn(1, files(2), { extra: ran('node --check src/m0.service.mjs') }), cierre(line)).rec;
  const part = rec('Commits sugeridos:\n- feat(orders): reintentos — src/m0.service.mjs\n');
  assert.ok(part.findings.some((f) => /1 changed file\(s\) in no suggested commit \(m1\.service\.mjs\)/.test(f)), JSON.stringify(part.findings));
  assert.ok(!rec('Commits sugeridos:\n- feat(orders): reintentos — src/m0.service.mjs, src/m1.service.mjs\n').findings.some((f) => /in no suggested commit/.test(f)));
  const last = { id: `${day} · T3`, session: 's', at: new Date().toISOString(), evaluation: { steps: { Build: true } }, findings: ['no commits suggested in the Cierre'] };
  assert.match(R0.leftLine([last], 's'), /T3 closed without a complete list of commits/);
  assert.equal(R0.leftLine([{ ...last, commits: ['abc'] }], 's'), '', 'already committed');
});
