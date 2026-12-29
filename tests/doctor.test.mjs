// Waymark 2.0.24 · doctor (docs/adr/0085): the state of the install for the person at the terminal, and `check` without its waits. Run: node --test tests/doctor.test.mjs
import './helpers/isolate.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const D = await import(`file://${SCRIPTS}/doctor.mjs`), W = await import(`file://${SCRIPTS}/waymark.mjs`);
const run = async (items, extra = {}) => { const out = []; const code = await D.doctor({ es: true, check: async () => items, say: (s) => out.push(s), ...extra }); return { code, out: out.join('\n') }; };

test('each line of check becomes one plain sentence and its command, in the language of the system', () => {
  const open = D.plain('open: 2026-12-29 · T2, 2026-12-29 · T4 in Work in progress. Ask the user once, in the choice window', true);
  assert.deepEqual([open.problem, open.text, open.command], [false, 'Tareas abiertas: 2026-12-29 · T2, 2026-12-29 · T4. Ciérralas si ya funcionan', 'waymark done "2026-12-29 · T2" "2026-12-29 · T4"']);
  assert.match(D.plain('update: Waymark 2.0.23 → 2.0.24. Tell the user', false).text, /2\.0\.24 \(you have 2\.0\.23\)/);
  assert.equal(D.plain('hooks: not answering: codex stop-hook.mjs — tasks there are not recorded.', true).problem, true);
  assert.match(D.plain('hooks slower than their cap in the last 7 days: Stop p95 2.6 s > 2.3 s (28 runs). Tell the user', true).text, /Stop p95 2\.6 s > 2\.3 s \(28 runs\)$/);
  assert.equal(D.plain('something new: a line nobody mapped. More words', true).text, 'something new: a line nobody mapped', 'a kind with no sentence of its own is shown, not dropped');
});


test('doctor: advice breaks nothing (exit 0), a hook that does not answer does (exit 1); the agent\'s words only with --full', async () => {
  const skills = path.join(ROOT, 'skills');
  const advice = await run(['git: core.longpaths is not on in this repo. Offer, with the choice window: x'], { skills });
  assert.match(advice.out, /Recomendaciones/); assert.match(advice.out, /git config core\.longpaths true/); assert.doesNotMatch(advice.out, /choice window/);
  assert.match((await run(['git: core.longpaths is not on. Offer, with the choice window'], { skills, full: true })).out, /choice window/);
  const dead = await run(['hooks: not answering: claude stop-hook.mjs — tasks there are not recorded.'], { skills });
  assert.equal(dead.code, 1); assert.match(dead.out, /✘ Hooks que no responden: claude stop-hook\.mjs/);
});

test('doctor: an install with no manifest says what to do, with no trace', async () => {
  const r = await run([], { skills: path.join(ROOT, 'docs') });
  assert.equal(r.code, 1); assert.match(r.out, /incompleta[\s\S]*waymark install/);
});

test('hooks: probed several at a time, with the same answer as one by one', async () => {
  const list = [{ agent: 'claude', commands: [`node "${SCRIPTS}/stop-hook.mjs"`, `node "${SCRIPTS}/gone-hook.mjs"`, `node "${SCRIPTS}/rule0-hook.mjs"`] }];
  assert.equal(await W.hooksHealthy(list), W.hooksHealth(list));
  assert.match(await W.hooksHealthy(list), /not answering: claude gone-hook\.mjs —/);
});
