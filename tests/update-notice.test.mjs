// Waymark 2.0.22 · the notice that a newer Waymark exists (docs/adr/0066): the session card says it in every session until the install is updated, from a cached
// remote version that a detached process refreshes, so no hook waits for the network. Run: node --test tests/update-notice.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const INSTALLED = fs.readFileSync(path.join(ROOT, 'skills', 'waymark', 'VERSION'), 'utf8').trim();
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-latest-'));
const temps = [home];
process.env.WAYMARK_HOME = home; // the in-process reads (lib/latest.mjs) and the spawned hooks see the same folder
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const L = await import(`file://${SCRIPTS}/lib/latest.mjs`);
const cache = path.join(home, '.latest.json');
const put = (o) => fs.writeFileSync(cache, JSON.stringify(o));
const env = (extra = {}) => ({ ...process.env, WAYMARK_HOME: home, WAYMARK_NO_REFRESH: '1', ...extra });
const card = (extra) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-latest-p-')); temps.push(dir);
  spawnSync('git', ['init', '-q'], { cwd: dir });
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'session-hook.mjs')], { input: JSON.stringify({ cwd: dir, session_id: 's-up' }), env: env(extra), encoding: 'utf8' });
  return JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
};
const serve = (body, status = 200) => new Promise((resolve) => { const s = http.createServer((q, r) => { r.statusCode = status; r.end(body); }).listen(0, '127.0.0.1', () => resolve({ s, url: `http://127.0.0.1:${s.address().port}/VERSION` })); });

test('the line for the agent names the two versions and the command that updates every agent; nothing when the cache says the install is current, older, missing or broken', () => {
  put({ latest: '9.0.0', at: Date.now() });
  const line = L.updateLine(INSTALLED);
  assert.match(line, new RegExp(`Waymark ${INSTALLED.replace(/\./g, '\\.')} → 9\\.0\\.0`));
  assert.match(line, /npx @liriraid\/waymark@latest update/); assert.match(line, /CHANGELOG\.md/);
  put({ latest: INSTALLED, at: Date.now() }); assert.equal(L.updateLine(INSTALLED), '', 'the same version');
  put({ latest: '1.0.0', at: Date.now() }); assert.equal(L.updateLine(INSTALLED), '', 'an older one');
  fs.rmSync(cache, { force: true }); assert.equal(L.updateLine(INSTALLED), '', 'no cache');
  fs.writeFileSync(cache, '{not json'); assert.equal(L.updateLine(INSTALLED), '', 'a broken cache');
});

test('the session card carries the notice in every session until the install is updated, with no network and no weekly pause', () => {
  put({ latest: '9.0.0', at: Date.now() });
  fs.writeFileSync(path.join(home, '.check.json'), JSON.stringify({ checkedAt: Date.now(), pointedAt: Date.now() })); // the weekly pointer was just said
  for (const n of [1, 2]) assert.match(card(), /Waymark .* → 9\.0\.0/, `session ${n}`);
  put({ latest: INSTALLED, at: Date.now() });
  assert.doesNotMatch(card(), /is published/, 'current: nothing');
});

test('the user hears it from the hook, not only the agent: at the start, at the next prompt when it came out later, and not again at once; an agent that shows no such text gets none', () => {
  const run = (script, session, agent) => JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, script), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ cwd: home, session_id: session, prompt: 'sigue' }), env: env(), encoding: 'utf8' }).stdout || '{}');
  put({ latest: '9.0.0', at: Date.now() });
  const first = run('session-hook.mjs', 'u-1');
  assert.match(first.systemMessage, new RegExp(`Waymark 9\\.0\\.0 está disponible \\(tienes la ${INSTALLED.replace(/\./g, '\\.')}\\)`));
  assert.match(first.systemMessage, /npx @liriraid\/waymark@latest update/);
  assert.ok(first.hookSpecificOutput.additionalContext, 'the card still goes in');
  assert.equal(run('rule0-hook.mjs', 'u-1').systemMessage, undefined, 'said once in the session');
  put({ latest: '9.1.0', at: Date.now() });
  const later = run('rule0-hook.mjs', 'u-1');
  assert.match(later.systemMessage, /9\.1\.0/, 'a version that came out with the session open');
  assert.match(later.hookSpecificOutput.additionalContext, /Waymark Rule 0/);
  assert.equal(run('rule0-hook.mjs', 'u-2', 'codex').systemMessage, undefined, 'counter-example: only where the agent is known to show it');
  put({ latest: INSTALLED, at: Date.now() });
  assert.equal(run('session-hook.mjs', 'u-3').systemMessage, undefined, 'current: nothing');
});

test('it comes back every two hours while the install is behind, and stops once it is updated', () => {
  const t0 = Date.now(), H = 3600000;
  put({ latest: '9.0.0', at: t0 });
  assert.match(L.updateNotice('long', INSTALLED, t0), /9\.0\.0/);
  assert.equal(L.updateNotice('long', INSTALLED, t0 + 1.9 * H), '', 'not before two hours');
  assert.match(L.updateNotice('long', INSTALLED, t0 + 2 * H), /9\.0\.0/, 'two hours later, the same session');
  assert.equal(L.updateNotice('long', INSTALLED, t0 + 3 * H), '');
  assert.match(L.updateNotice('long', INSTALLED, t0 + 4 * H), /9\.0\.0/);
  assert.equal(L.updateNotice('long', '9.0.0', t0 + 9 * H), '', 'updated: silent');
});

test('where the hook\'s own message may not be seen, the agent says it: outside the terminal and in an agent with no message of its own, and at the same two hours', () => {
  const run = (session, extra = {}, agent) => { const o = JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, 'rule0-hook.mjs'), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ cwd: home, session_id: session, prompt: 'sigue' }), env: env(extra), encoding: 'utf8' }).stdout || '{}'); return [o.systemMessage || '', o.hookSpecificOutput?.additionalContext || '']; };
  put({ latest: '9.0.0', at: Date.now() });
  const SAYS = /first line of your reply[^]*9\.0\.0/;
  for (const surface of ['claude-desktop', 'claude-vscode']) { const [msg, ctx] = run(`v-${surface}`, { CLAUDE_CODE_ENTRYPOINT: surface }); assert.match(msg, /9\.0\.0/); assert.match(ctx, SAYS, surface); }
  const [msg, ctx] = run('v-cli', { CLAUDE_CODE_ENTRYPOINT: 'cli' });
  assert.match(msg, /9\.0\.0/); assert.doesNotMatch(ctx, SAYS, 'the terminal shows the message: it is not said twice');
  assert.match(run('v-codex', {}, 'codex')[1], SAYS);
  assert.doesNotMatch(run('v-codex', {}, 'codex')[1], SAYS, 'not at every prompt');
});

test('the terminal\'s status line keeps it in view while the install is behind', () => {
  const line = () => spawnSync(process.execPath, [path.join(SCRIPTS, 'statusline.mjs')], { input: JSON.stringify({ session_id: 'sl' }), env: env(), encoding: 'utf8' }).stdout;
  put({ latest: '9.0.0', at: Date.now() }); assert.match(line(), /Waymark 9\.0\.0: waymark update/);
  put({ latest: INSTALLED, at: Date.now() }); assert.doesNotMatch(line(), /waymark update/);
});

test('refreshDue: due when there is no cache or it is older than two hours, not before', () => {
  fs.rmSync(cache, { force: true });
  assert.equal(L.refreshDue(Date.now()), true);
  put({ latest: '9.0.0', at: Date.now() - 3600000 }); assert.equal(L.refreshDue(Date.now()), false, 'an hour old');
  put({ latest: '9.0.0', at: Date.now() - 7 * 3600000 }); assert.equal(L.refreshDue(Date.now()), true, 'seven hours old');
});

test('the refresher writes the version main publishes; a failed fetch keeps the last one and moves its time, so a bad network is not asked again at once', async () => {
  fs.rmSync(cache, { force: true });
  const ok = await serve('9.1.0\n');
  const run = (url) => new Promise((resolve) => { const c = spawn(process.execPath, [path.join(SCRIPTS, 'latest.mjs')], { env: env({ WAYMARK_UPDATE_URL: url }), stdio: 'ignore' }); c.on('close', (status) => resolve({ status })); }); // async: the server answering lives in this process
  assert.equal((await run(ok.url)).status, 0); ok.s.close();
  const first = JSON.parse(fs.readFileSync(cache, 'utf8'));
  assert.equal(first.latest, '9.1.0');
  put({ ...first, at: Date.now() - 8 * 3600000 });
  const bad = await serve('boom', 500);
  assert.equal((await run(bad.url)).status, 0); bad.s.close();
  const second = JSON.parse(fs.readFileSync(cache, 'utf8'));
  assert.equal(second.latest, '9.1.0', 'the last known version stays');
  assert.ok(Date.now() - second.at < 60000, 'the attempt is dated');
  assert.equal(L.refreshDue(Date.now()), false);
});

test('the version is read as npm serves it, so it is announced only once it can be installed; an answer with no version is none', async () => {
  const ask = async (body, status) => { const s = await serve(body, status); process.env.WAYMARK_UPDATE_URL = s.url; try { return await L.fetchLatest(); } finally { delete process.env.WAYMARK_UPDATE_URL; s.s.close(); } };
  assert.equal(await ask('{"name":"@liriraid/waymark","version":"9.3.0"}'), '9.3.0');
  assert.equal(await ask('9.4.0\n'), '9.4.0');
  for (const [body, status] of [['{"error":"not found"}', 404], ['{"name":"x"}', 200], ['{broken', 200]]) assert.equal(await ask(body, status), '', body);
  assert.match(fs.readFileSync(path.join(SCRIPTS, 'lib', 'latest.mjs'), 'utf8'), /registry\.npmjs\.org\/@liriraid%2Fwaymark\/latest/);
});

test('the session hook starts the refresh by itself when it is due, detached: the card is not held for it', async () => {
  fs.rmSync(cache, { force: true });
  const ok = await serve('9.2.0\n');
  const t0 = Date.now();
  card({ WAYMARK_NO_REFRESH: '', WAYMARK_UPDATE_URL: ok.url });
  assert.ok(Date.now() - t0 < 8000, 'the hook returned');
  let got = null;
  for (let i = 0; i < 40 && !got; i++) { await new Promise((r) => setTimeout(r, 250)); try { got = JSON.parse(fs.readFileSync(cache, 'utf8')).latest; } catch {} }
  ok.s.close();
  assert.equal(got, '9.2.0', 'the detached process wrote the cache');
});

test('INSTALL.md §12 says how the clean reinstall is really made: a signed export of origin/main, every agent, the Kiro IDE per project, the skill map and the Claude Code block', () => {
  const install = fs.readFileSync(path.join(ROOT, 'INSTALL.md'), 'utf8'), s12 = install.slice(install.indexOf('## 12. Clean reinstall'));
  for (const [re, what] of [[/git archive origin\/main/, 'the export'], [/verify --install --require-signature/, 'the signature'], [/--project/, 'Kiro IDE per project'], [/skill-map\.json/, 'the skill map'], [/waymark-backups/, 'the backup'], [/\$\{?[A-Za-z]+:\?|never a link|never a junction/i, 'the removal that cannot expand to nothing'], [/npx @liriraid\/waymark@latest update/, 'the command that does it']]) assert.match(s12, re, what);
});
