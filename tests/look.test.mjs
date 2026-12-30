// Waymark 2.0.24 · the eyes for everyone (docs/adr/0085): ego first, the agent's own browser next, the project's Playwright, and the Chrome, Edge or Chromium of the
// machine last, through `waymark.mjs look`. Run: node --test tests/look.test.mjs
import { REAL_HOME } from './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const E = await import(`file://${SCRIPTS}/eyes.mjs`), L = await import(`file://${SCRIPTS}/look.mjs`), C = await import(`file://${SCRIPTS}/lib/chromium.mjs`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-eyes-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the provider: ego, then the agent\'s own browser, then Playwright, then the browser of the machine, else none', () => {
  const root = path.join(tmp, 'p'), bin = path.join(tmp, 'bin'), chrome = path.join(tmp, 'chrome.exe');
  fs.mkdirSync(root); fs.mkdirSync(bin); fs.writeFileSync(chrome, '');
  const env = { PATH: '' };
  assert.equal(E.eyesProvider({ root, env }), null);
  assert.equal(E.eyesProvider({ root, env: { ...env, WAYMARK_CHROMIUM: chrome } }), 'chromium');
  fs.writeFileSync(path.join(root, 'package.json'), '{"devDependencies":{"playwright":"1"}}');
  assert.equal(E.eyesProvider({ root, env: { ...env, WAYMARK_CHROMIUM: chrome } }), 'playwright');
  assert.equal(E.eyesProvider({ root, env, panel: true }), 'panel');
  fs.writeFileSync(path.join(bin, process.platform === 'win32' ? 'ego-browser.exe' : 'ego-browser'), '');
  assert.equal(E.eyesProvider({ root, env: { PATH: bin }, panel: true }), 'ego');
});

test('the agent\'s own browser is seen from its tools: the desktop app, a listed tool or a call; a terminal has none', () => {
  assert.equal(E.hasPanel([], { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), true);
  assert.equal(E.hasPanel([{ type: 'attachment', attachment: { type: 'deferred_tools_delta', addedNames: ['mcp__claude-in-chrome__navigate'] } }], {}), true);
  assert.equal(E.hasPanel([{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__Claude_Browser__read_page', input: {} }] } }], {}), true);
  assert.equal(E.hasPanel([{ type: 'user', message: { content: 'usa mcp__Claude_Browser__navigate' } }], { CLAUDE_CODE_ENTRYPOINT: 'cli' }), false, 'counter-example: words of a message');
});

test('a look counts as the eyes only when it measured; the block names the command of each provider', () => {
  const see = (command, out = 'http://localhost:4200/\n{"select":"h1","count":1}') => E.observeEyes([{ name: 'Bash', input: { command } }], { outOf: () => out });
  const ok = see('node "/s/waymark.mjs" look http://localhost:4200 --select h1');
  assert.deepEqual([ok.provider, ok.measures, ok.afterLastChange, ok.ports], ['chromium', 1, true, ['4200']]);
  assert.equal(see('node /s/waymark.mjs look http://localhost:4200 --select h1', 'look: http://localhost:4200 did not open').measures, 0);
  assert.equal(see('node /s/waymark.mjs look http://localhost:4200/x --select h1', 'http://localhost:4200/login\n{"count":0}').login, true);
  assert.equal(see('grep "waymark.mjs look" docs').calls, 0, 'counter-example: a mention');
  assert.match(E.eyesGaps({}, 'chromium')[0], /waymark\.mjs"? look http:\/\/localhost/);
  assert.match(E.eyesGaps({}, 'panel')[0], /browser panel/);
});

test('look: its arguments, and what it refuses', () => {
  const o = L.parseLook(['http://localhost:3000/a', '--select', '.card', '--select=h1', '--width', '390', '--click', '#go']);
  assert.deepEqual([o.url, o.select, o.width, o.click], ['http://localhost:3000/a', ['.card', 'h1'], 390, '#go']);
  const no = (args, x = { chrome: '/c', socket: true }) => L.lookRefusal(L.parseLook(args), x);
  assert.equal(no(['http://localhost:3000', '--select', 'h1']), null);
  assert.match(no(['https://example.com', '--select', 'h1']), /local dev server/);
  assert.match(no(['file:///etc/passwd', '--select', 'h1']), /local dev server/);
  assert.match(no(['http://localhost:3000']), /nothing to measure/);
  assert.match(no(['http://localhost:3000', '--select', 'h1'], { chrome: null, socket: true }), /no Chrome/);
  assert.match(no(['http://localhost:3000', '--select', 'h1'], { chrome: '/c', socket: false }), /Node 22/);
});

// Windows refuses to delete a folder a process still works in, as the browser's own processes do for some seconds after it closes; elsewhere it goes at once
test('look: its profile is deleted when the last process that holds it ends, and a folder never let go does not hang it', async () => {
  const held = async (ms) => { const dir = fs.mkdtempSync(path.join(tmp, 'held-')); fs.writeFileSync(path.join(dir, 'f'), ''); const c = spawn(process.execPath, ['-e', `console.log(1);setTimeout(()=>{},${ms})`], { cwd: dir }); const ended = new Promise((r) => c.once('close', r)); await new Promise((r) => c.stdout.once('data', r)); return { dir, c, ended }; };
  const a = await held(1500);
  await L.removeProfile(a.dir);
  assert.equal(fs.existsSync(a.dir), false);
  const b = await held(60000);
  await L.removeProfile(b.dir, 500);
  assert.equal(b.c.exitCode, null, 'it gave up while the folder was held, and left the process alone');
  b.c.kill(); await Promise.all([a.ended, b.ended]);
});

// on Windows a detached child of a process that is ended goes on by itself and keeps the folder, as the browser's own do
test('look: the browser is closed with every process it started, and no other', async () => {
  const wait = 'setTimeout(()=>{},60000)', first = (c) => new Promise((r) => c.stdout.once('data', (d) => r(Number(d))));
  const browser = spawn(process.execPath, ['-e', `const c=require('node:child_process').spawn(process.execPath,['-e','${wait}'],{stdio:'ignore',detached:true,windowsHide:true});console.log(c.pid);${wait}`]);
  const other = spawn(process.execPath, ['-e', `console.log(1);${wait}`]);
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const [own] = await Promise.all([first(browser), first(other)]);
  try {
    await L.endBrowser(browser);
    await new Promise((r) => (browser.exitCode === null && browser.signalCode === null ? browser.once('exit', r) : r()));
    if (process.platform === 'win32') assert.equal(alive(own), false, 'what the browser started ended with it');
    assert.equal(alive(other.pid), true, 'a process it did not start goes on');
  } finally { try { process.kill(own); } catch {} other.kill(); }
});

// the browser of Windows does not start under a moved home folder: only its process gets the real one, and its profile is a temporary folder
const real = C.chromiumPath() && typeof WebSocket !== 'undefined';
test(`look: a real page is opened, clicked and measured${real ? '' : ' (no browser here: only the message is checked)'}`, async () => {
  const server = http.createServer((q, r) => { if (q.url === '/fuera') { r.writeHead(302, { location: 'http://192.0.2.1/' }); return r.end(); } r.setHeader('content-type', 'text/html'); r.end('<style>body{margin:0}#b{width:120px;height:40px}</style><button id="b" onclick="document.querySelector(\'p\').textContent=\'listo\'">Ir</button><p>antes</p>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const run = (...args) => new Promise((resolve) => { const c = spawn(process.execPath, [path.join(SCRIPTS, 'waymark.mjs'), 'look', ...args], { env: { ...process.env, HOME: REAL_HOME, USERPROFILE: REAL_HOME } }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => resolve({ code, out })); });
  try {
    const r = await run(url, '--select', '#b', '--select', 'p', '--click', '#b', '--width', '390');
    if (!real) { assert.equal(r.code, 1); assert.match(r.out, /no Chrome|Node 22/); return; }
    assert.equal(r.code, 0, r.out);
    const [first, click, b, p] = r.out.split('\n');
    assert.equal(first, url); assert.match(click, /done/);
    assert.deepEqual([JSON.parse(b).width, JSON.parse(b).height, JSON.parse(p).text], [120, 40, 'listo']);
    const away = await run(`${url}fuera`, '--select', '#b');
    assert.equal(away.code, 1); assert.doesNotMatch(away.out, /"count":/);
    const missing = await run(url, '--select', '.no-existe');
    assert.equal(missing.code, 1); assert.match(missing.out, /"count":0/);
  } finally { server.close(); }
});
