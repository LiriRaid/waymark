// Waymark 2.0.22 · point 1 (docs/adr/0067): the hook consults, suggests and asks; it never answers a run with an error that stops the agent. Every case is a synthetic
// copy of a pattern seen in the real use (ADR 0042): no project name, path or prompt of a real project. Run: node --test tests/zero-blocks.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-zb-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
process.env.WAYMARK_REVIEW_MODE = 'always';
const temps = [home];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { owedAtClose } = await import(`file://${SCRIPTS}/tool-hook.mjs`);

const FILE = '/work/proj/src/orders.service.mjs';
const prompt = (text) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const answered = (question, labels, chosen) => ({ type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question, options: labels.map((label) => ({ label })) }], answers: { [question]: chosen } } });
const L2 = [prompt('agrega reintentos al servicio de pedidos'), say('Waymark → L2 · dept-backend · skills: code-review'), call('Skill', { skill: 'dept-backend' }), call('AskUserQuestion', { questions: [] }), answered('¿Cómo?', ['Backoff', 'Cola'], 'Backoff'), call('Edit', { file_path: FILE })];

let n = 0;
function stop(lines, last, extra = {}) {
  const cwd = `/work/zb-${++n}`, transcript = path.join(home, `t-${n}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: transcript, cwd, session_id: `zb${n}`, last_assistant_message: last, ...extra }), env: { ...process.env, WAYMARK_HOME: home }, encoding: 'utf8' });
  return { out: JSON.parse(r.stdout || '{}'), records: fs.existsSync(path.join(home, 'provenance')) ? readLog(cwd) : [], cwd };
}

test('routine.json: no testigo of the catalog stops a run: every one records, none blocks (ADR 0067)', () => {
  const routine = JSON.parse(fs.readFileSync(path.join(SCRIPTS, '..', 'routine.json'), 'utf8'));
  assert.deepEqual(routine.testigos.filter((t) => t.enforce === 'block').map((t) => t.id), []);
  assert.ok(routine.testigos.every((t) => t.enforce === 'record'));
});

test('stop: an L1 reply with no Cierre is not blocked: the task is recorded and the notice says what to do', () => {
  const L1 = [prompt('corrige el typo'), say('Waymark → L1 · dept-backend'), call('Edit', { file_path: FILE })];
  const { out, records } = stop(L1, 'Listo.');
  assert.notEqual(out.decision, 'block', JSON.stringify(out));
  assert.equal(records.length, 1, 'the record is written');
  assert.ok(records[0].unresolved.some((m) => /Cierre/.test(m)), 'it keeps what was missing');
  assert.match(out.systemMessage || '', /Cierre/);
  assert.match(out.systemMessage || '', /waymark\.mjs" (done|evaluate)|W (done|evaluate)/, 'and the way to close it');
});

test('stop: an unbacked Cierre is recorded with what stayed unbacked and is never blocked, not even the first time', () => {
  const { out, records } = stop(L2, '## Cierre\nGates: ✔');
  assert.notEqual(out.decision, 'block', JSON.stringify(out));
  assert.equal(records.length, 1);
  assert.ok(records[0].unresolved.length > 0);
  assert.match(out.systemMessage || '', /Cierre ✘|Resultado/, 'the notice names what is missing');
});

test('stop: a close that lacks a proof (no build, no review) is a suggestion in the notice, not a block', () => {
  const lines = [...L2, call('Bash', { command: 'node --check src/orders.service.mjs' })];
  const day = new Date().toLocaleDateString('sv');
  const { out, records } = stop(lines, `## Cierre · ${day} · T1\nResultado: hecho\nEvidencia: observada timeouts en el log\nAprendido: x ← y`);
  assert.notEqual(out.decision, 'block', JSON.stringify(out));
  assert.equal(records.length, 1);
  assert.match(out.systemMessage || '', /sugerencia|suggest|falt/i);
});

test('stop: a turn routed Q that carries a Cierre is answered with a notice, not a block', () => {
  const lines = [prompt('¿cómo funciona el guard?'), say('Waymark → Q · dept-backend'), call('Read', { file_path: FILE }), say('Funciona así.')];
  const day = new Date().toLocaleDateString('sv');
  const { out } = stop(lines, `Funciona así.\n## Cierre · ${day} · T1\nResultado: hecho`);
  assert.notEqual(out.decision, 'block', JSON.stringify(out));
});

test('the checklist handed at the first change of an L2+ task makes the review findings a question to the user in the same turn, before the Cierre', () => {
  const text = owedAtClose(['src/orders.service.mjs']);
  assert.match(text, /findings/i);
  assert.match(text, /choice window|ventana/i);
  assert.match(text, /before (writing )?the Cierre|antes del Cierre/i);
  assert.match(text, /background|segundo plano|foreground/i, 'the review and the tests run in the foreground, so no turn is deferred');
});

test('review: an L2 turn that ends with no Cierre keeps the task open: an unevaluated record and a notice, no task record, so the next turn continues it', () => {
  const { out, records } = stop(L2, 'Sigo con la subtarea 2.');
  assert.notEqual(out.decision, 'block');
  assert.ok(!records.some((r) => r.id), 'no task record yet');
  assert.ok(records.some((r) => r.kind === 'unevaluated' && /no Cierre yet/.test(r.cause) && r.files?.length), JSON.stringify(records));
  assert.match(out.systemMessage || '', /Cierre/);
});

// ---- 2.0.25 · point 8 (docs/adr/0095): nothing stops the work, and nobody is waited for when the user left ----
const repoOf = (name) => {
  const d = fs.mkdtempSync(path.join(os.homedir(), `.wm-zb-${name}-`)); temps.push(d);
  spawnSync('git', ['init', '-q'], { cwd: d });
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Conventions\n- Push: el usuario\n- PRs: el usuario\n- Migrations: `rails g migration`\n');
  fs.writeFileSync(path.join(d, '.env'), 'K=1\n'); fs.mkdirSync(path.join(d, 'src')); fs.writeFileSync(path.join(d, 'src', 'a.mjs'), 'x\n');
  return d;
};
const tool = (agent, cwd, command, session) => {
  const transcript = path.join(home, `z-${++n}.jsonl`);
  fs.writeFileSync(transcript, [prompt('sigue con los pedidos'), say('Waymark → L2 · dept-backend\nDecidí: a ← b')].map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs'), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ hook_event_name: 'PreToolUse', transcript_path: transcript, cwd, session_id: session, tool_name: 'Bash', tool_input: { command }, tool_use_id: `u${n}` }), encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home } });
  return { ...(JSON.parse(r.stdout || '{}').hookSpecificOutput || {}), raw: r.stdout + r.stderr };
};
const HARD = ['cat .env', 'git push origin main', 'gh pr create --title x'], other = (from) => `cd ${path.relative(from, repoOf('other')).replace(/\\/g, '/')} && sed -i s/x/y/ src/a.mjs`; // relative: these repositories live under the test's temp folder

test('2.0.25: in Claude Code no call is refused: what is the user\'s is asked, everything else runs', () => {
  const d = repoOf('claude');
  for (const c of [...HARD, other(d)]) assert.equal(tool('', d, c, `zc${n}`).permissionDecision, 'ask', c);
  assert.equal(tool('', d, 'sed -i s/x/y/ src/a.mjs', 'zc').permissionDecision, undefined);
});

test('2.0.25: where the agent cannot ask, only what cannot be undone or leaves the machine is set aside, and the text says to go on; another repository is told and runs', () => {
  const d = repoOf('codex');
  for (const c of HARD) { const r = tool('codex', d, c, `zx${n}`); assert.equal(r.permissionDecision, 'deny', c); assert.match(r.permissionDecisionReason, /Only this call was set aside[^]*go on with everything/, c); }
  const soft = tool('codex', d, other(d), 'zx');
  assert.equal(soft.permissionDecision, undefined, soft.raw); assert.match(soft.additionalContext || '', /told, not stopped/);
});

test('2.0.25: an errand with nobody in front opens no window: what cannot be undone is set aside, the rest runs', () => {
  const d = repoOf('errand');
  fs.writeFileSync(path.join(home, '.errands.json'), JSON.stringify({ 's-errand': { at: Date.now() } }));
  for (const c of HARD) assert.equal(tool('', d, c, 's-errand').permissionDecision, 'deny', c);
  assert.equal(tool('', d, other(d), 's-errand').permissionDecision, undefined);
  assert.equal(tool('', d, 'cat .env', 's-here').permissionDecision, 'ask', 'counter-example: a session with its user');
});

test('2.0.25: no hook of any agent stops a prompt or the end of a turn, and no adapter keeps the way to stop a prompt', () => {
  for (const f of ['stop-hook.mjs', 'rule0-hook.mjs', 'session-hook.mjs']) assert.doesNotMatch(fs.readFileSync(path.join(SCRIPTS, f), 'utf8'), /out\.block(?:Prompt)?\(|decision: 'block'/, f);
  for (const f of fs.readdirSync(path.join(SCRIPTS, 'agents'))) assert.doesNotMatch(fs.readFileSync(path.join(SCRIPTS, 'agents', f), 'utf8'), /blockPrompt:/, f);
  assert.doesNotMatch(fs.readFileSync(path.join(SCRIPTS, 'rule0-hook.mjs'), 'utf8'), /process\.env\.WAYMARK_BRAKE_MODE/);
});
