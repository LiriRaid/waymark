// Waymark 2.0.25 · point 27 (docs/adr/0117): what each system does its own way. Every rule is asked as the system it is for, so macOS and Ubuntu are checked from any machine.
// Run: node --test tests/systems.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts'), lib = (f) => import(pathToFileURL(path.join(SCRIPTS, f)).href);
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-systems-')), slash = (p) => p.replace(/\\/g, '/');
const file = (p, text = '', mode = 0o755) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text, { mode }); return p; };
const link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(to, at, process.platform === 'win32' ? 'junction' : 'dir'); };
// A Homebrew folder: each version in Cellar, and the link in opt that an upgrade moves.
const brew = (name, formulas) => { const at = path.join(base, name); for (const [formula, version, exe] of formulas) { file(path.join(at, 'Cellar', formula, version, ...exe.split('/'))); link(path.join(at, 'Cellar', formula, version), path.join(at, 'opt', formula)); } return at; };

test('27: a Node from Homebrew is kept by the link an upgrade moves, not by the folder it deletes', async () => {
  const { pinNode } = await lib('install-hooks.mjs'), at = brew('brew-pin', [['node', '24.1.0', 'bin/node']]), old = process.env.WAYMARK_HOME;
  process.env.WAYMARK_HOME = path.join(base, 'pin');
  try {
    assert.equal(pinNode(path.join(at, 'Cellar', 'node', '24.1.0', 'bin', 'node')), slash(path.join(fs.realpathSync(at), 'opt', 'node', 'bin', 'node')));
    const nvm = file(path.join(base, 'nvm', 'v24.1.0', 'bin', 'node')); assert.equal(pinNode(nvm), slash(fs.realpathSync(nvm)), 'any other is kept by its real path');
  } finally { process.env.WAYMARK_HOME = old; }
});

test('27: with an old Node active and nothing kept, a hook runs with Homebrew\'s', () => {
  const at = path.join(base, 'brew-run'), exe = process.platform === 'win32' ? 'node.exe' : 'node', node = path.join(at, 'bin', exe), hook = file(path.join(base, 'hook.mjs'), 'console.log("ran " + process.env.WAYMARK_ACTIVE_NODE);');
  fs.mkdirSync(path.dirname(node), { recursive: true }); try { fs.linkSync(process.execPath, node); } catch { fs.copyFileSync(process.execPath, node); }
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'hook-run.cjs'), hook], { encoding: 'utf8', env: { ...process.env, WAYMARK_ACTIVE_NODE: '12.0.0', WAYMARK_HOME: path.join(base, 'none'), NVM_DIR: path.join(base, 'none'), NVM_HOME: '', APPDATA: '', HOMEBREW_PREFIX: at } });
  assert.match(r.stdout, /^ran 12\.0\.0/, r.stdout + r.stderr);
});

test('27: the runtimes Homebrew and python.org keep on a Mac are found by their version', async () => {
  const { runtimeFolder } = await lib('runtime.mjs');
  const at = brew('brew-langs', [['node', '24.1.0', 'bin/node'], ['node@20', '20.11.1', 'bin/node'], ['node-build', '5.0.0', 'bin/node-build'], ['python@3.99', '3.99.9', 'libexec/bin/python'], ['openjdk@99', '99.0.9', 'bin/java'], ['php@8.1', '8.1.29', 'bin/php']]);
  const o = { env: { HOMEBREW_PREFIX: at }, home: path.join(base, 'nobody'), platform: 'darwin' }, opt = (...p) => ({ via: 'homebrew', dir: path.join(at, 'opt', ...p) });
  assert.deepEqual(runtimeFolder('node', (v) => v[0] === 20, o), opt('node@20', 'bin')); assert.deepEqual(runtimeFolder('node', (v) => v[0] === 24, o), opt('node', 'bin'));
  assert.equal(runtimeFolder('node', (v) => v[0] === 5, o), null, 'another formula that starts the same is not Node');
  assert.deepEqual(runtimeFolder('python', (v) => v[1] === 99, o), opt('python@3.99', 'libexec', 'bin')); assert.deepEqual(runtimeFolder('java', (v) => v[0] === 99, o), opt('openjdk@99', 'bin')); assert.deepEqual(runtimeFolder('php', (v) => v[0] === 8, o), opt('php@8.1', 'bin'));
  assert.equal(runtimeFolder('node', (v) => v[0] === 20, { ...o, platform: 'win32' }), null, 'Windows has no Homebrew');
});

test('27: the temp folders of macOS are scratch by both their names, and a project kept in one is still a project', async () => {
  const { exemptPath } = await lib('lib/paths.mjs'), { changesProject } = await lib('runs.mjs');
  for (const f of ['/tmp/a.txt', '/private/tmp/claude-501/a.txt', '/private/var/folders/x1/T/a.txt', '/var/folders/x1/T/a.txt']) assert.equal(exemptPath(f), true, f);
  assert.equal(exemptPath('/private/tmp/shop/src/a.ts', '/private/tmp/shop'), false); assert.equal(exemptPath('/private/tmp/a.ts', '/private/tmp'), true, 'the temp folder itself is no project');
  assert.equal(exemptPath('/Users/u/shop/src/a.ts', '/Users/u/shop'), false); assert.equal(exemptPath('/var/www/a.php'), false);
  assert.equal(changesProject('echo x > /var/folders/x1/T/a.txt'), false); assert.equal(changesProject('echo x > /var/www/a.php'), true);
});

test('27: Ubuntu\'s Chromium is a snap, which cannot see /tmp: its profile goes where it can write', async () => {
  const { profileBase } = await lib('lib/chromium.mjs'), home = path.join(base, 'ubuntu'), common = path.join(home, 'snap', 'chromium', 'common'), o = { env: { HOME: home }, platform: 'linux', tmp: '/tmp' };
  const wrapper = file(path.join(base, 'usr', 'bin', 'chromium-browser'), '#!/bin/sh\nexec /snap/bin/chromium "$@"\n'), own = file(path.join(base, 'usr', 'bin', 'google-chrome'), '#!/bin/bash\nexec /opt/google/chrome/chrome "$@"\n');
  assert.equal(profileBase('/snap/bin/chromium', o), common); assert.ok(fs.existsSync(common)); assert.equal(profileBase(wrapper, o), common, 'the program apt installs only starts the snap');
  assert.equal(profileBase(own, o), '/tmp'); assert.equal(profileBase('/Applications/Chromium.app/Contents/MacOS/Chromium', { ...o, platform: 'darwin' }), '/tmp');
});

test('27: the browser of a Mac is found in its applications, and an empty WAYMARK_CHROMIUM says there is none to use', async () => {
  const { chromiumPath } = await lib('lib/chromium.mjs'), home = path.join(base, 'mac'), chrome = file(path.join(home, 'Applications', 'Google Chrome.app', 'Contents', 'MacOS', 'Google Chrome'));
  assert.ok(chromiumPath({ HOME: home, PATH: '' }, 'darwin')); assert.equal(chromiumPath({ HOME: home, PATH: '', WAYMARK_CHROMIUM: '' }, 'darwin'), null); assert.equal(chromiumPath({ HOME: home, PATH: '', WAYMARK_CHROMIUM: chrome }, 'darwin'), chrome);
});

test('27: the sessions of Gemini are found where its folders keep their capitals', async () => {
  const home = path.join(base, 'gemini'), old = process.env.GEMINI_CLI_HOME; process.env.GEMINI_CLI_HOME = home;
  try {
    const { sessions } = await lib('agents/gemini.mjs'), { agentDir, KNOWN } = await lib('agents/paths.mjs'), dir = agentDir(KNOWN.find((a) => a.key === 'gemini'));
    file(path.join(dir, 'projects.json'), JSON.stringify({ projects: { '/Users/Ana/Shop': 'shop', 'c:\\users\\ana\\shop': 'shop' } })); const chat = file(path.join(dir, 'tmp', 'shop', 'chats', 'session-1.jsonl'), '{}\n');
    assert.deepEqual(sessions('/Users/Ana/Shop'), [chat]); assert.deepEqual(sessions('C:\\Users\\Ana\\Shop'), [chat]); assert.deepEqual(sessions('/Users/Ana/Other'), []);
  } finally { if (old === undefined) delete process.env.GEMINI_CLI_HOME; else process.env.GEMINI_CLI_HOME = old; }
});

// A terminal is needed to ask in: `script` gives one, and only these systems have it
if (process.platform !== 'win32') test('27: a locked key never takes the terminal of the user to ask for its passphrase', () => {
  const key = path.join(base, 'locked.key'), run = path.join(base, 'sign.mjs'), out = path.join(base, 'signed.json');
  assert.equal(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', 'a secret', '-f', key]).status, 0);
  file(run, `import fs from 'node:fs'; import { signData } from ${JSON.stringify(pathToFileURL(path.join(SCRIPTS, 'sign.mjs')).href)}; const t = Date.now(), r = signData('x', 'waymark-anchor', ${JSON.stringify(key)}); fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ state: r.state, ms: Date.now() - t }));`);
  const r = spawnSync('script', process.platform === 'darwin' ? ['-q', '/dev/null', process.execPath, run] : ['-qec', `"${process.execPath}" "${run}"`, '/dev/null'], { encoding: 'utf8', timeout: 30000, stdio: [fs.openSync(file(path.join(base, 'nothing'))), 'pipe', 'pipe'] }); // a file: macOS's `script` takes no pipe or socket as its input
  assert.ok(fs.existsSync(out), `${r.stdout}${r.stderr}`); const said = JSON.parse(fs.readFileSync(out, 'utf8')); assert.equal(said.state, 'locked'); assert.ok(said.ms < 5000, `${said.ms} ms`); assert.doesNotMatch(r.stdout, /passphrase/i);
});

test('27: the doctor says the system and what is its own there', async () => {
  const { systemOf, systemLine } = await lib('lib/system.mjs'), release = '6.8.0-generic';
  assert.deepEqual([['win32', {}], ['darwin', {}], ['linux', {}], ['linux', { WSL_DISTRO_NAME: 'Ubuntu' }]].map(([platform, env]) => systemOf({ platform, env, release })), ['windows', 'macos', 'linux', 'wsl']);
  assert.equal(systemOf({ platform: 'linux', env: {}, release: '6.6.87.2-microsoft-standard-WSL2' }), 'wsl');
  assert.match(systemLine(true, { platform: 'darwin', env: {} }), /^Sistema: macOS\. .*PATH/); assert.match(systemLine(false, { platform: 'linux', env: { WSL_DISTRO_NAME: 'U' } }), /^System: Linux \(WSL\)\. /); assert.match(systemLine(true, { platform: 'win32', env: {} }), /waymark thumbnail on$/);
  const { doctor } = await lib('doctor.mjs'), said = []; await doctor({ es: true, check: async () => [], say: (s) => said.push(s) }); assert.match(said.join('\n'), /^• Sistema: /m);
});
