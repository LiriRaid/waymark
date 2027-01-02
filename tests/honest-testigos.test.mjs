// Waymark 2.0.22 · point 4 (docs/adr/0068): every testigo judges for real and says what happened: ✔ the real proof passed, ✘ it failed, ⚠ only when something was not
// finished. The hook never blocks for a ✘ or a ⚠, and never skips a typecheck for its time: the task runs its own gate. Synthetic copies of real-use patterns (ADR 0042).
// Run: node --test tests/honest-testigos.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-ht-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
process.env.WAYMARK_REVIEW_MODE = 'always';
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);
const T = await import(`file://${SCRIPTS}/testigos.mjs`);

const FILE = '/work/proj/src/orders.service.mjs';
const prompt = (text) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
let ids = 0;
const ran = (command, failed = false) => { const id = `t${++ids}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: failed ? 'Error: 2 failed' : 'ok', is_error: failed }] } }]; };
const answered = (question, labels, chosen) => ({ type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question, options: labels.map((label) => ({ label })) }], answers: { [question]: chosen } } });
const base = (file = FILE) => [prompt('agrega reintentos al servicio de pedidos'), say('Waymark → L2 · dept-backend · skills: code-review'), call('Skill', { skill: 'dept-backend' }), call('AskUserQuestion', { questions: [] }), answered('¿Cómo?', ['Backoff', 'Cola'], 'Backoff'), call('Edit', { file_path: file })];
const day = new Date().toLocaleDateString('sv');
const CIERRE = `## Cierre · ${day} · T1\nResultado: hecho\nEvidencia: observada timeouts en el log\nAprendido: x ← y`;

let n = 0;
function stop(lines, last = CIERRE) {
  const cwd = `/work/ht-${++n}`, transcript = path.join(home, `t-${n}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: transcript, cwd, session_id: `ht${n}`, last_assistant_message: last }), env: { ...process.env, WAYMARK_HOME: home }, encoding: 'utf8' });
  const out = JSON.parse(r.stdout || '{}');
  return { out, rec: readLog(cwd).find((x) => x.id) };
}

test('a gate that passed after the last change is ✔; one that failed is ✘; none run is ⚠ (not finished): never a block, never the hook re-running a typecheck', () => {
  const passed = stop([...base(), ...ran('node --check src/orders.service.mjs')]);
  assert.equal(passed.rec.evaluation.steps.Verificar, true);
  assert.notEqual(passed.out.decision, 'block');
  const failed = stop([...base(), ...ran('node --check src/orders.service.mjs', true)]);
  assert.equal(failed.rec.evaluation.steps.Verificar, false, 'a real failure is ✘: ' + JSON.stringify(failed.rec.evaluation.steps) + JSON.stringify(failed.rec.causes));
  assert.notEqual(failed.out.decision, 'block');
  const none = stop(base());
  assert.equal(none.rec.evaluation.steps.Verificar, 'exception', 'not run: ⚠, the proof was not finished');
  assert.match(none.out.systemMessage, /⚠ Falta: pasar los tipos o el lint/);
  assert.notEqual(none.out.decision, 'block');
  assert.ok(none.rec.unresolved.some((m) => /no typecheck, lint or build ran/.test(m)), 'and what was missing stays in the record');
});

test('a build and a review that were not run are ⚠ (unfinished), not ✘', () => {
  const { rec } = stop([...base(), ...ran('node --check src/orders.service.mjs')]);
  assert.equal(rec.evaluation.steps.Review, 'exception');
  assert.equal(rec.evaluation.steps.Build, 'exception');
});

test('the gate the hook used to skip for its time no longer exists: no threshold, no skipped run', () => {
  assert.equal(T.slowLimit, undefined);
  assert.equal(typeof T.rerunGate, 'function', 'the manual re-run (W evaluate) stays');
  const src = fs.readFileSync(path.join(SCRIPTS, 'testigos.mjs'), 'utf8');
  assert.doesNotMatch(src, /WAYMARK_SLOW_GATE_S|skipped: true|too slow for the hook/);
});

test('a testigo that does not apply does not appear: an API-only task carries no Ojos', () => {
  const { rec } = stop([...base(), ...ran('node --check src/orders.service.mjs')]);
  assert.ok(!('Ojos' in rec.evaluation.steps), JSON.stringify(Object.keys(rec.evaluation.steps)));
});

test('review: a proof not finished (⚠ with its cause) still opens an incident; a declared exception does not', async () => {
  const { incidents } = await import(`file://${SCRIPTS}/incidents.mjs`);
  const rec = (i, v, causes) => ({ id: `2026-11-27 · T${i}`, at: new Date().toISOString(), evaluation: { steps: { Build: v } }, ...(causes ? { causes: { Build: 'run the build' } } : {}) });
  const open = (records) => incidents(records, { version: '', start: 0 }).open.map((o) => o.label);
  assert.deepEqual(open([rec(1, 'exception', true), rec(2, 'exception', true)]), ['Build']);
  assert.deepEqual(open([rec(1, 'exception', false)]), [], 'a declared exception: no cause, no incident');
  assert.deepEqual(open([rec(1, 'exception', true), rec(2, true, false)]), [], 'a later ✔ closes it');
});
