// Waymark 2.0.22 · point 2 (docs/adr/0074): the Docs testigo judges what the task ended up doing. The same command failing twice and running again
// without the docs is ✔ when the task got it passing (it worked it out), ⚠ only when it ended without passing, and never ✘ nor a block.
// Run: node --test tests/docs-resolved.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-docs-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
process.env.WAYMARK_REVIEW_MODE = 'always';
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const { taskIds } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { cierreGaps, evaluate } = await import(`file://${SCRIPTS}/stop-hook.mjs`);
const { currentTurn } = await import(`file://${SCRIPTS}/transcript.mjs`);

const FILE = '/work/proj/src/orders.service.mjs';
const prompt = (text) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const answered = (question, labels, chosen) => ({ type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question, options: labels.map((label) => ({ label })) }], answers: { [question]: chosen } } });
let n = 0;
const ran = (command, failed = false) => { const id = `d${++n}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: failed, content: failed ? 'exit 1' : 'ok' }] } }]; };
const cierre = (id) => `## Cierre · ${id}\nResultado: hecho\nEvidencia: observada timeouts en el log de pedidos\nAprendido: "backoff ← timeouts"`;

const cwd = '/work/proj-docs';
const ctx = { ids: taskIds(cwd), decisions: [{ question: '¿Cómo?', chosen: 'Backoff', discarded: ['Cola'] }] };
const head = [prompt('agrega reintentos'), say('Waymark → L1 · dept-backend'), call('Skill', { skill: 'dept-backend' }), call('Read', { file_path: '/skills/dept-backend/procedures.md' }),
  call('AskUserQuestion', { questions: [] }), answered('¿Cómo?', ['Backoff', 'Cola'], 'Backoff'), call('Edit', { file_path: FILE })];
const TSC = 'npx tsc --noEmit';
const twice = [...head, ...ran(TSC, true), call('Edit', { file_path: FILE }), ...ran(TSC, true), call('Edit', { file_path: FILE })];
const judge = (lines) => cierreGaps(currentTurn(lines), cierre(ctx.ids.next), undefined, undefined, ctx);
const docs = (g) => g.steps.find((x) => x.id === 'docs');
const mark = (g) => evaluate(g, {}).steps.Docs;

test('retried without docs and the command passes at the end: ✔, the finding stays as a note', () => {
  const g = judge([...twice, ...ran(TSC)]);
  assert.equal(docs(g).pass, true, 'the task worked it out: the testigo passes');
  assert.equal(mark(g), true);
  assert.ok(g.findings.some((m) => /failed twice and ran again without docs/.test(m)), 'what happened is still recorded');
  assert.deepEqual(g.missing.filter((m) => /docs/i.test(m)), [], 'nothing is asked');
});

test('retried without docs and it still fails at the end: ⚠ not finished, never ✘', () => {
  const g = judge([...twice, ...ran(TSC, true)]);
  assert.equal(docs(g).pass, false);
  assert.equal(mark(g), 'exception', '⚠');
});

test('not retried yet: ⚠ (the docs are owed), never ✘; with the docs consulted it is ✔', () => {
  assert.equal(mark(judge(twice)), 'exception');
  assert.equal(mark(judge([...twice, call('Skill', { skill: 'library-docs' }), ...ran(TSC)])), true);
});

test('a retry that left no result in the transcript is not a pass: ⚠', () => {
  const noResult = [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'bg1', name: 'Bash', input: { command: TSC } }] } }];
  const g = judge([...twice, ...noResult]);
  assert.equal(docs(g).pass, false);
  assert.equal(mark(g), 'exception');
});
