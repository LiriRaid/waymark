// Waymark 2.0.22 · point 5 (docs/adr/0070): the eyes open a tab or a URL without an error. A tab already open, the design link of Conventions and the links of the request pass by
// themselves; a host in none of them is asked with `Eyes allow: <host>` (this task / this session / always), reusing lib/grants.mjs; a profile-wide clear and a typed password
// are never allowed by any answer. Synthetic copies of the real-use pattern (ADR 0042). Run: node --test tests/eyes-allow.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-ea-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const Eyes = await import(`file://${SCRIPTS}/eyes.mjs`);
const G = await import(`file://${SCRIPTS}/lib/grants.mjs`);

const goto = (u) => `ego-browser nodejs <<'EOF'\nconst page = await browser.newPage();\nawait page.goto("${u}");\nEOF`;

test('a tab already open is found by its URL, never opened: a script that only reads or matches URLs passes, one that navigates to a host nobody allowed does not', () => {
  const matches = 'const tab = (await browser.tabs()).find((t) => t.url().includes("https://claude.ai/design/p/abc"));\nawait tab.evaluate(() => document.title);';
  assert.equal(Eyes.eyesRefusal(matches, []), null, 'a URL used to find an open tab is no navigation');
  assert.match(Eyes.eyesRefusal('await page.goto("https://claude.ai/design/p/abc");', []) || '', /claude\.ai/);
  assert.equal(Eyes.eyesRefusal('await page.goto("https://claude.ai/design/p/abc");', ['claude.ai']), null, 'an allowed host opens');
  assert.equal(Eyes.eyesRefusal('await page.goto("http://localhost:4200/");', []), null, 'the local server always');
});

test('a profile-wide clear and a typed password are refused whatever the host and whatever was allowed', () => {
  assert.match(Eyes.eyesRefusal('await cdp.send("Network.clearBrowserCookies");', ['claude.ai']) || '', /whole browser profile/);
  assert.match(Eyes.eyesRefusal('await page.fill("input[type=password]", "x");', ['claude.ai']) || '', /password/i);
});

test('the grants of lib/grants.mjs read an Eyes allow window as the host and its scope', () => {
  const d = (chosen) => [{ question: '¿Abro claude.ai? Eyes allow: claude.ai', chosen, labels: ['Solo esta tarea', 'Esta sesión', 'Siempre este host', 'No'] }];
  assert.deepEqual(G.grantsIn(d('Esta sesión')).map((g) => [g.kind, g.host, g.scope]), [['eyes', 'claude.ai', 'session']]);
  assert.deepEqual(G.grantsIn(d('Siempre este host')).map((g) => [g.kind, g.host, g.scope]), [['eyes', 'claude.ai', 'always']]);
  assert.deepEqual(G.grantsIn(d('No')), []);
  assert.ok(G.EYES_WINDOW.includes('Siempre este host'));
});

test('an Eyes allow line is kept per scope and an exact host only: never a domain wildcard', () => {
  const text = ['- Eyes allow: claude.ai', '- Eyes allow: *.example.com', `- Eyes allow: a.test · session s1 · ${new Date().toISOString()}`, `- Eyes allow: b.test · task 2026-11-27 · T1 · ${new Date().toISOString()}`, '- Sensitive allow: .env'].join('\n');
  const hosts = G.activeEyes(text, { session: 's1' });
  assert.deepEqual(hosts.sort(), ['a.test', 'b.test', 'claude.ai']);
  assert.deepEqual(G.activeEyes(text, { session: 's2' }).sort(), ['b.test', 'claude.ai'], 'a session grant is that session\'s');
  assert.ok(!hosts.includes('*.example.com') && !hosts.includes('example.com'));
});

function hook(command, session, lines = []) {
  const transcript = path.join(home, `${session}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: home, session_id: session, transcript_path: transcript }), env: { ...process.env, WAYMARK_HOME: home }, encoding: 'utf8' });
  return JSON.parse(r.stdout || '{}').hookSpecificOutput || {};
}
const prompt = (t) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: t } });
const ask = (host) => [{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [] } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question: `¿Abro ${host}? Eyes allow: ${host}`, options: ['Solo esta tarea', 'Esta sesión', 'Siempre este host', 'No'].map((label) => ({ label })) }], answers: { [`¿Abro ${host}? Eyes allow: ${host}`]: 'Esta sesión' } } }];

test('a host nobody allowed asks the user in the choice window with Eyes allow and its three scopes; their answer opens it, kept for the session', () => {
  const first = hook(goto('https://design.example.org/p/1'), 'ea-1', [prompt('revisa el diseño')]);
  assert.equal(first.permissionDecision, 'deny');
  assert.match(first.permissionDecisionReason, /Eyes allow: design\.example\.org/);
  assert.match(first.permissionDecisionReason, /Solo esta tarea · Esta sesión · Siempre este host · No/);
  assert.match(first.permissionDecisionReason, /choice window|ventana/i, 'a question, not an error');
  const second = hook(goto('https://design.example.org/p/1'), 'ea-1', [prompt('revisa el diseño'), ...ask('design.example.org')]);
  assert.notEqual(second.permissionDecision, 'deny', JSON.stringify(second));
  assert.match(fs.readFileSync(path.join(home, 'preferences.md'), 'utf8'), /Eyes allow: design\.example\.org · session ea-1/);
  const other = hook(goto('https://design.example.org/p/1'), 'ea-2', [prompt('otra sesión')]);
  assert.equal(other.permissionDecision, 'deny', 'a session grant is not another session\'s');
});

test('the links of the request pass by themselves, and so does a tab already open (a script with no navigation)', () => {
  const byLink = hook(goto('https://claude.ai/design/p/9'), 'ea-3', [prompt('mira https://claude.ai/design/p/9 y compáralo')]);
  assert.notEqual(byLink.permissionDecision, 'deny', JSON.stringify(byLink));
  const tab = hook(`ego-browser nodejs <<'EOF'\nconst t = (await browser.tabs()).find((x) => x.url().includes("https://claude.ai/design"));\nawait t.evaluate(() => 1);\nEOF`, 'ea-4', [prompt('revisa el diseño')]);
  assert.notEqual(tab.permissionDecision, 'deny', JSON.stringify(tab));
});
