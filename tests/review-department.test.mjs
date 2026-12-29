// Waymark 2.0.24 · dept-review (docs/adr/0083): one department judges plans, decisions and code; the review the hook looks for stays one. And what a task leaves
// undone or runs twice is said where it is of use (docs/adr/0084). Run: node --test tests/review-department.test.mjs
import './helpers/isolate.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills'), SCRIPTS = path.join(SKILLS, 'waymark', 'scripts');
process.env.WAYMARK_REVIEW_MODE = 'always';
const S = await import(`file://${SCRIPTS}/stop-hook.mjs`), T = await import(`file://${SCRIPTS}/transcript.mjs`), R0 = await import(`file://${SCRIPTS}/rule0-hook.mjs`);
const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), 'utf8');

let n = 0;
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input, out = 'ok', failed = false) => { const id = `t${++n}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: failed }] } }]; };
const skill = (s, args) => call('Skill', { skill: s, ...(args ? { args } : {}) }), sh = (command, out, failed) => call('Bash', { command }, out, failed);
const FILE = '/work/web/src/orders.ts', edit = () => call('Edit', { file_path: FILE, old_string: 'const a = 1;', new_string: 'const a = 2;' });
function judge(lines, ctx = {}) {
  const turn = T.currentTurn([{ type: 'user', uuid: `p${++n}`, message: { role: 'user', content: 'mejora los pedidos' } }, ...lines.flat()]);
  return S.cierreGaps(turn, '## Cierre · 2026-12-29 · T1\nResultado: hecho\nEvidencia: inferida de x (check: y)\nAprendido: x ← y', turn.tools, [turn.prompt], { cwd: '/work/web', root: '/work/web', repoOf: () => '/work/web', gitChanged: [FILE], ids: { next: '2026-12-29 · T1', known: new Set() }, decisions: [], ...ctx });
}
const step = (g, id) => g.steps.find((s) => s.id === id);
const route = (d) => say(`Waymark → L2 · ${d} · skills: code-review`);

test('the routing line names dept-review, with its prefix or without', () => {
  assert.equal(T.routedDept(['Waymark → L2 · dept-review · skills: judgement'], []), 'dept-review');
  assert.equal(T.routedDept(['Waymark → L2 · review'], [{ name: 'Skill', input: { skill: 'dept-review' } }]), 'dept-review');
});

test('dept-review beside another department does not take its task; alone, or named by the route, it owns it', () => {
  assert.equal(judge([route('dept-backend'), skill('dept-backend'), edit(), skill('dept-review'), skill('code-review')]).dept.declared, 'dept-backend');
  assert.equal(judge([edit(), skill('dept-review'), skill('code-review')], { sessionDepts: ['dept-backend'] }).dept.declared, 'dept-backend', 'a follow-up turn that only loads the review');
  assert.equal(judge([route('dept-review'), skill('dept-review'), edit()]).dept.declared, 'dept-review');
  assert.equal(judge([skill('dept-review'), edit()]).dept.declared, 'dept-review', 'no other department');
  assert.deepEqual(T.ownerCall(['dept-qa', 'dept-review']), ['dept-qa']);
});

test('the review is one: code-review inside a judgement passes and its judge is permitted; a judgement alone judged no code', () => {
  const deep = judge([route('dept-backend'), skill('dept-backend'), edit(), skill('dept-review'), skill('judgement'), skill('code-review'), call('Agent', { prompt: 'juez B' })]);
  assert.equal(step(deep, 'review').pass, true);
  assert.ok(!deep.findings.some((f) => /sub-agent was launched/.test(f)));
  assert.equal(step(judge([route('dept-backend'), skill('dept-backend'), edit(), skill('judgement')]), 'review').pass, false, 'counter-example: a plan may be all it judged');
});

test('one place says how deep: the two skills name each other, qa hands the review over, and the depths follow the risk', () => {
  const j = read('judgement', 'SKILL.md'), p = read('dept-review', 'procedures.md'), qa = read('dept-qa', 'SKILL.md');
  assert.match(j, /owner dept-review/); assert.match(j, /## Mode plan/); assert.match(j, /## Mode code/); assert.match(j, /in the foreground/);
  assert.match(p, /### Choose the depth/); assert.match(p, /do not run another/); assert.match(p, /### Quality score/);
  assert.doesNotMatch(qa, /\| review\.diff \|/); assert.match(qa, /dept-review/);
  assert.doesNotMatch(read('dept-qa', 'procedures.md'), /### Quality score/, 'moved, not copied');
  for (const f of ['dept-review', 'dept-qa']) assert.ok(read(f, 'SKILL.md').length <= 8000, f);
  assert.match(read('waymark', 'templates', 'instructions.md'), /review, judgement → `dept-review`/);
  for (const f of ['Normal code review', 'Deep code review (two blind judges)', 'Judge a plan or a decision', 'Answer and fix the findings']) assert.ok(read('dept-review', 'SKILL.md').includes(`- ${f}`) && p.includes(`### ${f}`), f);
});

test('the whole suite run again with nothing changed since it passed is said; after a change, a red or in another folder it is not', () => {
  const waste = (...x) => judge([route('dept-backend'), skill('dept-backend'), edit(), ...x]).findings.filter((f) => /ran again/.test(f));
  const all = 'pnpm exec vitest run 2>&1 | tail -3', ok = 'Tests  9 passed';
  assert.match(waste(sh(all, ok), sh(all, ok), sh(all, ok))[0], /ran again 2 time/);
  assert.deepEqual(waste(sh(all, ok), edit(), sh(all, ok)), []);
  assert.deepEqual(waste(sh(all, 'Tests  1 failed'), sh(all, ok)), []);
  assert.deepEqual(waste(sh(all, ok), sh(`cd ../api && ${all}`, ok)), []);
  assert.deepEqual(waste(sh(all, ok), sh('pnpm exec vitest run src/orders.spec.ts', ok)), []);
  assert.deepEqual(waste(sh(all, 'Command timed out after 2m', true), sh(all, ok)), [], 'the first was cut');
  assert.deepEqual(waste(call('Bash', { command: all, run_in_background: true }, 'running'), sh(all, ok)), []);
  assert.deepEqual(waste(sh(all, ok), sh('cd ../api', ''), sh(all, ok)), [], 'the shell stayed in the other repository');
});

test('what the last task of the session left undone reaches the agent at the next task; a clean one, another session or an old one says nothing', () => {
  const at = '2026-12-29T10:00:00Z', now = Date.parse(at) + 3600000;
  const rec = (steps, causes, x = {}) => ({ id: '2026-12-29 · T3', session: 's', at, evaluation: { steps }, causes, ...x });
  const left = rec({ Build: 'exception', Suite: 'exception', Review: true, Decision: 'exception' }, { Build: 'none', Suite: 'none', Decision: 'x' });
  assert.match(R0.leftLine([left], 's', now), /T3: Suite, Build \(/);
  assert.equal(R0.leftLine([left], 'other', now), '');
  assert.equal(R0.leftLine([left], 's', now + 2 * 86400000), '');
  assert.equal(R0.leftLine([rec({ Build: true }, {})], 's', now), '');
  assert.equal(R0.leftLine([left, rec({ Build: true }, {}, { id: '2026-12-29 · T4' })], 's', now), '', 'only the last one');
  assert.equal(R0.leftLine([left, { kind: 'Q', session: 's', at }], 's', now), '', 'said once: a question came after');
  assert.equal(R0.leftLine([rec({ Tests: 'exception' }, { Tests: 'a spec that adds cases (a.spec.ts) never ran before the code it tests' })], 's', now), '', 'a red proof is not asked for late');
});
