// Waymark 2.0.25 · points 13 and 23 (docs/adr/0103): why a hook took more than ten seconds. A file read right after it was written waits for the antivirus, and a
// close waited for the network. The log is read once per change, the notes go up on their own, a slow run says where its time went; and the judge starts small.
// Run: node --test tests/slow-hooks.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-slow-'));
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const opened = [], read = fs.readFileSync; // every file this process opens to read
fs.readFileSync = function (f, ...a) { opened.push(String(f)); return read.call(this, f, ...a); };
syncBuiltinESMExports();
const load = (f) => import(`file://${SCRIPTS}/${f}`), git = (d, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d, encoding: 'utf8' });
const project = (name) => { const d = fs.mkdtempSync(path.join(home, `${name}-`)); git(d, 'init', '-q'); fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n'); fs.writeFileSync(path.join(d, 'a.txt'), 'a'); git(d, 'add', '.'); git(d, 'commit', '-qm', 'uno'); return d; };
const rec = (n) => ({ id: `2026-12-30 · T${n}`, session: 's', at: new Date().toISOString(), cierre: 'Resultado: hecho', files: [], commits: [], prompt: 'x' });

test('13: the record written at a close is not read back from disk', async () => {
  const P = await load('provenance.mjs'), d = project('cache'), log = path.join(d, '.waymark', 'provenance.jsonl');
  P.appendRecord(d, rec(1)); P.appendRecord(d, rec(2));
  opened.length = 0;
  assert.deepEqual(P.readRecords(log).map((r) => r.id), [rec(1).id, rec(2).id]);
  assert.equal(opened.filter((f) => f.endsWith('provenance.jsonl')).length, 0, 'what was written is known');
  const one = P.readRecords(log); one[0].id = 'otro';
  assert.equal(P.readRecords(log)[0].id, rec(1).id, 'a caller that changes a record changes only its own');
});

test('13: a line another session wrote, a log cut or removed, is read from disk', async () => {
  const P = await load('provenance.mjs'), d = project('other'), log = path.join(d, '.waymark', 'provenance.jsonl');
  P.appendRecord(d, rec(1));
  fs.appendFileSync(log, JSON.stringify({ id: 'ajena' }) + '\n');
  assert.deepEqual(P.readRecords(log).map((r) => r.id), [rec(1).id, 'ajena']);
  P.appendRecord(d, rec(2));
  assert.equal(P.readRecords(log).length, 3, 'and an append after it keeps it');
  const lines = read(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(lines[2].prev, 'the chain goes on from the last line');
  fs.writeFileSync(log, ''); assert.deepEqual(P.readRecords(log), []);
  fs.unlinkSync(log); assert.deepEqual(P.readRecords(log), []);
});

test('13: the close does not wait for the network: the notes go up on their own and a failure is said at the next close', async () => {
  const R = await load('notes-remote.mjs'), P = await load('provenance.mjs');
  const remote = fs.mkdtempSync(path.join(home, 'remote-')); git(remote, 'init', '-q', '--bare');
  const d = project('push'), slug = P.projectHome(d).slug;
  git(d, 'remote', 'add', 'origin', remote);
  P.appendRecord(d, rec(1));
  assert.equal(R.startPushNotes(d, slug).state, 'off', 'no yes, nothing leaves');
  R.savePushPref(slug);
  assert.equal(R.startPushNotes(d, slug).state, 'started');
  const until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 100)); return f(); }; // a process of its own, on a machine that may be busy: up to 40 s
  assert.ok(await until(() => /waymark-anchor/.test(git(remote, 'for-each-ref', 'refs/notes').stdout)), 'they arrive');
  assert.ok(await until(() => R.lastPush(d)?.state === 'pushed'));
  assert.equal(R.startPushNotes(d, slug).state, 'nothing');
  git(d, 'remote', 'set-url', 'origin', path.join(home, 'no-existe.git'));
  P.appendRecord(d, rec(2));
  assert.equal(R.startPushNotes(d, slug).failed, undefined);
  assert.ok(await until(() => R.lastPush(d)?.state === 'failed'));
  P.appendRecord(d, rec(3));
  const next = R.startPushNotes(d, slug);
  assert.equal(next.state, 'started', 'it tries again'); assert.ok(next.failed, 'and says the last one did not arrive');
  await until(() => R.lastPush(d)?.at > next.at);
});

test('2.0.25: work left in the background opens no window: every program it starts is hidden, and both processes of their own ask for it', () => {
  const f = path.join(home, 'hidden.mjs'), lib = `file://${SCRIPTS}/lib/hidden.mjs`;
  fs.writeFileSync(f, `import cp, { spawnSync, execFileSync, spawn } from 'node:child_process';\nconst seen = []; for (const k of ['spawnSync', 'execFileSync', 'spawn']) cp[k] = (...a) => { seen.push([k, a.at(-1)]); };\nconst { hideWindows } = await import(${JSON.stringify(lib)}); hideWindows();\nspawnSync('git', ['x'], { cwd: 'a' }); execFileSync('git', ['x']); spawn('git'); spawnSync('git', { cwd: 'b' }); console.log(JSON.stringify(seen));\n`);
  assert.deepEqual(JSON.parse(spawnSync(process.execPath, [f], { encoding: 'utf8' }).stdout), [['spawnSync', { cwd: 'a', windowsHide: true }], ['execFileSync', { windowsHide: true }], ['spawn', { windowsHide: true }], ['spawnSync', { cwd: 'b', windowsHide: true }]]);
  for (const [file, starts] of [['notes-remote.mjs', /=== '--push'[^\n]*\{\s*hideWindows\(\)/], ['share.mjs', /cmd === 'refresh'\) \{\s*hideWindows\(\)/]]) assert.match(fs.readFileSync(path.join(SCRIPTS, file), 'utf8'), starts, file);
});

test('13: a hook that takes too long leaves where its time went; a quick one leaves nothing', async () => {
  const stub = path.join(home, 'stub-hook.mjs'), slow = path.join(home, 'slow.log');
  fs.writeFileSync(path.join(home, 'grande.json'), '{}');
  fs.writeFileSync(stub, `import fs from 'node:fs'; import { spawnSync } from 'node:child_process';\nspawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 400)', 'secreto-del-usuario']); fs.readFileSync(${JSON.stringify(path.join(home, 'grande.json'))}); process.stdout.write('ok');\n`);
  const run = (ms) => spawnSync(process.execPath, [path.join(SCRIPTS, 'hook-run.cjs'), stub], { encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home, WAYMARK_SLOW_MS: String(ms) } });
  assert.equal(run(60000).stdout, 'ok'); assert.ok(!fs.existsSync(slow));
  assert.equal(run(200).stdout, 'ok');
  const line = read(slow, 'utf8');
  assert.match(line, /\tstub-hook\t\d+\tnode \d+ ms/);
  assert.doesNotMatch(line, /secreto-del-usuario/, 'the program, never what it was given');
  const { latencyLine } = await load('waymark.mjs');
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(home, 'latency.log'), Array.from({ length: 12 }, () => `${now}\tstop-hook\t9000`).join('\n') + '\n');
  fs.writeFileSync(slow, Array.from({ length: 3 }, () => `${now}\tstop-hook\t9000\tgit push 5200 ms x1 · read provenance.jsonl 900 ms x2`).join('\n') + '\n');
  assert.match(latencyLine(Date.now(), 0), /Stop p95 9\.0 s[\s\S]*most of it in git push/);
});

test('13: the judge starts small: an agent without the project\'s rules, a case with its evidence, a limit of reading and of words', () => {
  const s = read(path.join(ROOT, 'skills', 'judgement', 'SKILL.md'), 'utf8');
  assert.match(s, /subagent_type: "Plan"/); assert.match(s, /three rounds of reading/); assert.match(s, /file:line/);
  assert.match(s, /third[\s\S]{0,300}does not read the project again/i);
  assert.ok(s.length <= 6400, String(s.length));
});

test('23: the places are compared inside one model, and a session that changed model or ran with no person is left out', async () => {
  const { sessionOf, table } = await import(`file://${ROOT}/bench/surfaces.mjs`);
  const s = (entrypoint, model, n, second) => [{ type: 'user', entrypoint, message: { content: 'hola' } }, ...Array.from({ length: n }, (_, i) => ({ type: 'assistant', entrypoint, message: { id: `${i}`, model: i && second ? second : model, usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 10 }, content: [] } }))];
  assert.equal(sessionOf(s('sdk-cli', 'a', 2)), null); assert.equal(sessionOf(s('cli', 'a', 2, 'b')), null);
  const one = sessionOf(s('cli', 'a', 2));
  assert.deepEqual([one.place, one.first, one.prompts, one.responses, one.cost], ['terminal', 1010, 1, 2, 320]);
  assert.deepEqual(table([one, sessionOf(s('claude-vscode', 'a', 4))]).map((r) => [r.place, r.perPrompt, r.perResponse]), [['terminal', 320, 160], ['VS Code', 640, 160]]);
});
