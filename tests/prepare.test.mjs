// Waymark 2.0.25 · point 25 (docs/adr/0096): a project is prepared once. Its real commands are run, timed and written in its memory, with what already fails; a project with no
// tests, no build or no types goes through the same steps with their equivalent. Run: node --test tests/prepare.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-prep-')), home = path.join(base, 'wm');
fs.mkdirSync(home);
delete process.env.NODE_TEST_CONTEXT; // the projects here run `node --test` themselves: inside another run it would report to it and always end in 0
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { prepare, prepareState } = await import(`file://${SCRIPTS}/prepare.mjs`);
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);

let n = 0, ids = 0;
const MEMORY = '# Project\n\n## Quality gates (verified commands)\n| Gate | Command | Verified |\n|---|---|---|\n| typecheck | | <date> |\n| lint (changed files) | | |\n| test (related) | | |\n| test (full) | | |\n| build | | |\n\n## Conventions\n- x\n';
const repo = (files, memory = MEMORY) => {
  const d = path.join(base, `r${++n}`);
  for (const [f, t] of Object.entries({ '.gitignore': '.waymark/\n', ...files })) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d });
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'x');
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), memory);
  return d;
};
const rows = (d) => Object.fromEntries(fs.readFileSync(path.join(d, '.waymark', 'memory.md'), 'utf8').split('\n').filter((l) => /^\| (?!Gate|-)/.test(l)).map((l) => l.split('|').slice(1, 4).map((x) => x.trim())).map(([k, c, v]) => [k, [c.replace(/`/g, ''), v]]));
const pkg = (scripts) => JSON.stringify({ name: 'x', type: 'module', scripts });
const GREEN = "import { test } from 'node:test'; import './a.mjs'; test('suma', () => {});\n", RED = "import { test } from 'node:test'; import './b.mjs'; test('resta', () => { throw new Error('ya fallaba'); });\n";
const APP = { 'package.json': pkg({ typecheck: 'node --check a.mjs', test: 'node --test', build: 'node -e 0' }), 'a.mjs': 'export const a = 1;\n', 'b.mjs': 'export const b = 1;\n', 'a.test.mjs': GREEN };

test('25: the commands of the project are found, run once and written with their date and how long they take', () => {
  const d = repo(APP), r = prepare(d);
  const got = rows(d);
  for (const [k, cmd] of [['typecheck', 'npm run typecheck'], ['test (full)', 'npm run test'], ['build', 'npm run build']]) { assert.equal(got[k][0], cmd, k); assert.match(got[k][1], /^\d{4}-\d\d-\d\d · \d+ s$/, k); }
  assert.match(got['lint (changed files)'][0], /^none \(/, 'what it has not is said, never left empty');
  assert.equal(got['test model'][0], 'a.test.mjs', 'how a test is written here');
  assert.ok(got.prepared); assert.equal(prepareState(d), 'ok'); assert.ok(r.lines.length >= 4);
});

test('25: what already fails before the task is written as the baseline, with its files, and is not the model', () => {
  const d = repo({ ...APP, 'b.test.mjs': RED }); prepare(d);
  const got = rows(d);
  assert.match(got['test (full)'][1], /fails at HEAD/); assert.match(got.baseline[0], /b\.test\.mjs/); assert.doesNotMatch(got.baseline[0], /a\.test\.mjs/); assert.equal(got['test model'][0], 'a.test.mjs');
});

test('25: with changes pending a failure is no baseline', () => {
  const d = repo({ ...APP, 'b.test.mjs': RED });
  fs.writeFileSync(path.join(d, 'b.mjs'), 'export const b = 2;\n');
  prepare(d);
  assert.equal(rows(d).baseline, undefined); assert.match(rows(d)['test (full)'][1], /changes pending/);
});

test('25: a project with no test, no types and no build says so once; a row somebody wrote is never replaced', () => {
  const d = repo({ 'index.php': '<?php echo 1;', 'composer.json': '{}' }, MEMORY.replace('| build | | |', '| build | `make web` | the user |'));
  prepare(d, { run: false });
  const got = rows(d);
  assert.match(got['test (full)'][0], /^none \(no test file/); assert.deepEqual(got.build, ['make web', 'the user']);
});

test('25: a test file that no script runs still has its command', () => {
  const d = repo({ 'total.js': 'module.exports = 1;\n', 'total.test.js': "require('node:assert').equal(require('./total.js'), 1);\n" }); prepare(d);
  assert.equal(rows(d)['test (full)'][0], 'node --test'); assert.match(rows(d)['test (full)'][1], /· \d+ s$/);
});

test('25: a watcher is run once: vitest, karma and jest scripts end by themselves', () => {
  const cmd = (scripts, dev = {}) => { const d = repo({ ...APP, 'package.json': JSON.stringify({ scripts, devDependencies: dev }) }); prepare(d, { run: false }); return rows(d)['test (full)'][0]; };
  assert.match(cmd({ test: 'vitest' }, { vitest: '3' }), /vitest run$/);
  assert.match(cmd({ test: 'ng test' }, { karma: '5', '@angular/core': '10' }), /ng test --watch=false --browsers=ChromeHeadless$/);
  assert.match(cmd({ test: 'react-scripts test' }, { 'react-scripts': '4' }), /--watchAll=false$/);
});

test('25: a new manifest or lockfile makes the card old, and only then', () => {
  const d = repo(APP);
  assert.equal(prepareState(d), 'missing'); prepare(d, { run: false }); assert.equal(prepareState(d), 'ok');
  fs.writeFileSync(path.join(d, 'a.mjs'), 'export const a = 3;\n'); assert.equal(prepareState(d), 'ok');
  fs.writeFileSync(path.join(d, 'package.json'), pkg({ test: 'node --test', build: 'node -e 0' })); assert.equal(prepareState(d), 'stale');
});

// ---- through the hooks ----
const at = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => ({ type: 'assistant', timestamp: at(), message: { content: [{ type: 'text', text }] } });
const call = (name, input, content = 'ok', error = false) => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: error }] } }]; };
const open = (level = 1) => [{ type: 'user', uuid: `p${ids}`, timestamp: at(), message: { role: 'user', content: 'corrige el total' } }, say(`Waymark → L${level} · dept-backend · skills: ninguna`), ...call('Skill', { skill: 'dept-backend' })];
const CIERRE = `## Cierre · ${new Date().toLocaleDateString('sv')} · T1\nResultado: hecho\nEvidencia: observada la salida del script\nAprendido: x ← y`;
const run = (script, d, lines, extra) => {
  const t = path.join(base, `t${++n}.jsonl`);
  fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n');
  return JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, script)], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: `s${n}`, ...extra }), encoding: 'utf8' }).stdout || '{}');
};
const stop = (d, lines, last = CIERRE) => { run('stop-hook.mjs', d, [...lines, say(last)], { hook_event_name: 'Stop', last_assistant_message: last }); return readLog(d).filter((r) => r.id).at(-1); };
const first = (d, level = 2) => run('tool-hook.mjs', d, open(level), { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, 'a.mjs'), old_string: 'a', new_string: 'b' } }).hookSpecificOutput?.additionalContext || '';

test('25: the first code change of a project with no verified command says to prepare it, once and for all', () => {
  const d = repo(APP);
  assert.match(first(d, 2), /prepare/); assert.doesNotMatch(first(repo(APP), 1), /waymark\.mjs" prepare/, 'an L1 goes its short path'); prepare(d, { run: false }); assert.doesNotMatch(first(d), /waymark\.mjs" prepare/);
});

test('25: with no tests in the project, a check that failed before the change and passes after it is the proof; the same check only after it is not', () => {
  const files = { 'a.mjs': 'export const a = 1;\n', 'composer.json': '{}' }, d = repo(files), check = { command: 'php check-total.php' };
  prepare(d, { run: false });
  const edit = (x) => { fs.appendFileSync(path.join(x, 'a.mjs'), '// c\n'); return call('Edit', { file_path: path.join(x, 'a.mjs'), old_string: 'a', new_string: 'b' }); }, gate = call('Bash', { command: 'node --check a.mjs' });
  const good = stop(d, [...open(), call('Bash', check, 'total 90, esperado 81', true), edit(d), gate, call('Bash', check)]);
  assert.equal(good.evaluation.steps.Tests, true, JSON.stringify(good.unresolved));
  const e = repo(files); prepare(e, { run: false });
  const bad = stop(e, [...open(), edit(e), gate, call('Bash', check)]);
  assert.equal(bad.evaluation.steps.Tests, 'exception'); assert.ok(bad.unresolved.some((u) => /no tests[^]*fails before/.test(u)), JSON.stringify(bad.unresolved));
});

test('25: a failure the baseline already had is not the task\'s; a new one is', () => {
  const d = repo({ ...APP, 'b.test.mjs': RED }); prepare(d);
  const lines = (out) => { fs.appendFileSync(path.join(d, 'a.mjs'), '// c\n'); fs.appendFileSync(path.join(d, 'a.test.mjs'), '// c\n'); return [...open(), call('Edit', { file_path: path.join(d, 'a.test.mjs'), old_string: 'a', new_string: 'b' }), call('Edit', { file_path: path.join(d, 'a.mjs'), old_string: 'a', new_string: 'b' }), call('Bash', { command: 'node --check a.mjs' }), call('Bash', { command: 'npm run test' }, out, true)]; };
  assert.notEqual(stop(d, lines('✖ failing tests:\n\ntest at b.test.mjs:1:1\n✖ resta')).evaluation.steps.Verificar, false);
  assert.equal(stop(d, lines('✖ failing tests:\n\ntest at a.test.mjs:1:1\n✖ suma')).evaluation.steps.Verificar, false);
});

test('25: a tool that is not installed is said as that, in whatever language the shell answers, and leaves no baseline', () => {
  const d = repo({ 'package.json': JSON.stringify({ scripts: { test: 'herramienta-que-no-existe --run', build: 'otra-que-no-existe' } }), 'a.test.js': 'x' });
  prepare(d); const got = rows(d);
  for (const g of ['test (full)', 'build']) assert.match(got[g][1], /^not run here/, `${g}: ${got[g][1]}`); assert.equal(got.baseline, undefined);
});

test('25: a project whose dependencies are not installed says so: nothing is run, and nothing is taken for a failure', () => {
  const d = repo({ ...APP, 'package.json': JSON.stringify({ scripts: { test: 'node --test', build: 'node -e 0' }, devDependencies: { typescript: '4' } }) });
  prepare(d);
  assert.match(rows(d).build[1], /^not run here \(the dependencies are not installed/); assert.match(rows(d)['test (full)'][1], /^not run here/); assert.equal(rows(d).baseline, undefined);
  const e = repo({ 'package.json': JSON.stringify({ scripts: { build: 'node -e 0' }, devDependencies: { typescript: '4' } }), 'node_modules/typescript/package.json': '{}', 'a.mjs': 'export const a = 1;\n' });
  prepare(e); assert.match(rows(e).build[1], /· \d+ s$/, 'counter-example: installed');
});

test('25: with no dependencies installed the check that could not run is said with its reason, not as something left to do', () => {
  const d = repo({ ...APP, 'package.json': JSON.stringify({ scripts: { test: 'node --test' }, devDependencies: { typescript: '4' } }) });
  fs.appendFileSync(path.join(d, 'a.mjs'), '// c\n');
  const r = stop(d, [...open(), call('Edit', { file_path: path.join(d, 'a.mjs'), old_string: 'a', new_string: 'b' })], `${CIERRE}\nTests: no (no hay dependencias)`);
  assert.equal(r.evaluation.steps.Verificar, 'exception'); assert.match(r.evaluation.reasons?.Verificar || '', /dependencias/);
});

test('25: the memory is born with the commands the project declares, to confirm; the first larger task runs them once', async () => {
  const { bornMemory } = await import(`file://${SCRIPTS}/lib/bootstrap.mjs`), { projectHome, ensureLocal } = await import(`file://${SCRIPTS}/provenance.mjs`);
  const born = async (files) => { const d = repo(files); fs.rmSync(path.join(d, '.waymark'), { recursive: true }); assert.equal(await bornMemory(projectHome(d), ensureLocal), true); return d; };
  const d = await born(APP), got = rows(d);
  assert.deepEqual(got['test (full)'], ['npm run test', 'to confirm']); assert.deepEqual(got.build, ['npm run build', 'to confirm']);
  assert.equal(prepareState(d), 'missing', 'declared is not verified');
  prepare(d); assert.match(rows(d).build[1], /· \d+ s$/); assert.equal(prepareState(d), 'ok');
  const e = await born({ 'index.js': 'module.exports = 1;\n' });
  assert.equal(rows(e)['test (full)'][0], '', 'a project with no test yet: the row waits for the first one'); assert.match(rows(e).build[0], /^none \(no build/);
  fs.writeFileSync(path.join(e, 'index.test.js'), "require('node:assert').equal(require('./index.js'), 1);\n"); prepare(e);
  assert.equal(rows(e)['test (full)'][0], 'node --test');
});

test('25: the first test of a project leaves its command in the card at the close, so the next task does not look for it', () => {
  const d = repo({ 'index.js': 'module.exports = 1;\n' });
  fs.writeFileSync(path.join(d, 'index.js'), 'module.exports = 2;\n'); fs.writeFileSync(path.join(d, 'index.test.js'), "require('node:assert').equal(require('./index.js'), 2);\n");
  stop(d, [...open(), call('Write', { file_path: path.join(d, 'index.test.js'), content: "test('dos', () => {})" }), call('Bash', { command: 'node index.test.js' }, 'AssertionError', true), call('Edit', { file_path: path.join(d, 'index.js'), old_string: '1', new_string: '2' }), call('Bash', { command: 'node index.test.js' })]);
  assert.deepEqual(rows(d)['test (full)'], ['node --test', 'to confirm']); assert.equal(rows(d)['test model'][0], 'index.test.js');
});

test('25: a test removed and not committed yet does not stop the card', () => {
  const d = repo({ ...APP, 'old.test.mjs': GREEN }); fs.rmSync(path.join(d, 'old.test.mjs'));
  prepare(d, { run: false }); assert.equal(rows(d)['test model'][0], 'a.test.mjs');
});
