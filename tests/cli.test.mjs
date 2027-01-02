// Waymark 2.0.23 · the command line (docs/adr/0082): install, update and remove for every agent of the user, on a home folder of its own.
// Run: node --test tests/cli.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-cli-'));
after(() => fs.rmSync(home, { recursive: true, force: true }));
const ENV = { WAYMARK_AGENTS_HOME: home, WAYMARK_HOME: path.join(home, '.waymark'), WAYMARK_BACKUPS: path.join(home, 'backups'), CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_HOME: path.join(home, '.codex'), WAYMARK_NO_REFRESH: '1', WAYMARK_LANG: 'es' };
for (const k of Object.keys(process.env)) if (/^(WAYMARK_\w+_(?:SETTINGS|HOOKS|PLUGIN)|GEMINI_CLI_HOME|XDG_CONFIG_HOME|CURSOR_CONFIG_DIR|KIRO_HOME|COPILOT_HOME)$/.test(k)) delete process.env[k];
Object.assign(process.env, ENV);
const S = await import(`file://${ROOT}/cli/setup.mjs`);
const at = (...p) => path.join(home, ...p), text = (...p) => fs.readFileSync(at(...p), 'utf8');
const cli = (args, extra = {}) => new Promise((resolve) => { const c = spawn(process.execPath, [path.join(ROOT, 'cli', 'waymark.mjs'), ...args], { env: { ...process.env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => resolve({ code, out })); });

before(() => {
  fs.mkdirSync(at('.claude'), { recursive: true }); fs.mkdirSync(at('.codex'), { recursive: true });
  fs.writeFileSync(at('.claude', 'CLAUDE.md'), '# Mis reglas\n\nNo tocar.\n');
  fs.writeFileSync(at('.claude', 'settings.json'), JSON.stringify({ model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  fs.writeFileSync(at('.codex', 'config.toml'), '');
});

test('the plan names the agents found and writes nothing', async () => {
  const p = await S.plan();
  assert.deepEqual(p.agents.map((a) => a.key).sort(), ['claude', 'codex']);
  assert.deepEqual([p.from, p.to, p.blocked], [null, fs.readFileSync(path.join(ROOT, 'skills', 'waymark', 'VERSION'), 'utf8').trim(), '']);
  assert.equal(fs.existsSync(S.installedSkills()), false);
  assert.deepEqual((await S.plan({ pick: ['nope'] })).unknown, ['nope']);
});

test('install: the skills, the hooks and the rules of every agent; what was the user\'s stays; a second install keeps what they learned, added and mapped', async () => {
  const r = await S.apply(await S.plan());
  assert.deepEqual(r.failed, []);
  assert.ok(fs.existsSync(at('.agents', 'skills', 'judgement', 'SKILL.md')));
  const settings = JSON.parse(text('.claude', 'settings.json'));
  assert.equal(settings.model, 'opus');
  assert.match(JSON.stringify(settings.hooks.Stop), /echo mine.*stop-hook\.mjs/);
  assert.match(JSON.stringify(settings.hooks.PreToolUse), new RegExp(home.replace(/\\/g, '/').split('/').pop()), 'the hooks run from the installed copy');
  const rules = text('.claude', 'CLAUDE.md');
  assert.match(rules, /^<!-- waymark:begin -->[\s\S]*<!-- waymark:end -->\n\n# Mis reglas\n\nNo tocar\.\n$/);
  assert.match(text('.codex', 'AGENTS.md'), /waymark:begin/);
  assert.match(text('.codex', 'hooks.json'), /--agent codex/);
  assert.ok(fs.existsSync(at('.waymark', 'preferences.md')));
  const seen = () => JSON.parse(text('.waymark', '.skills-signature.json'))['*'].map((n) => n.split('/').pop());
  assert.ok(seen().includes('judgement'), 'the install leaves the list of skills seen, so nobody is told to sync');
  // the user's own marks on the installed skills
  const dept = at('.agents', 'skills', 'dept-qa', 'SKILL.md'), map = at('.agents', 'skills', 'waymark', 'skill-map.json');
  fs.writeFileSync(dept, `${fs.readFileSync(dept, 'utf8').trimEnd()}\n- [2026-12-01] a lesson of mine\n- Build: run it once at the end (2026-12-18)\n`);
  fs.writeFileSync(at('.agents', 'skills', 'dept-qa', 'mine.md'), 'mine');
  fs.writeFileSync(at('.waymark', 'preferences.md'), 'my preferences');
  const m = JSON.parse(fs.readFileSync(map, 'utf8')); m.skills['my-skill'] = { type: 'skill', departments: ['dept-qa'], when: 'mine' }; fs.writeFileSync(map, JSON.stringify(m));
  fs.mkdirSync(at('.agents', 'skills', 'my-skill')); fs.writeFileSync(at('.agents', 'skills', 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: mine\n---\n');
  const again = await S.apply(await S.plan(), { now: new Date(Date.now() + 60000) });
  assert.deepEqual(again.failed, [], 'the manifest still verifies with a learned line');
  assert.match(fs.readFileSync(dept, 'utf8'), /a lesson of mine\n- Build: run it once at the end/);
  assert.equal(text('.agents', 'skills', 'dept-qa', 'mine.md'), 'mine');
  assert.equal(text('.waymark', 'preferences.md'), 'my preferences');
  assert.ok(JSON.parse(fs.readFileSync(map, 'utf8')).skills['my-skill']);
  assert.ok(fs.existsSync(at('.agents', 'skills', 'my-skill', 'SKILL.md')), 'a skill that is not Waymark\'s is not touched');
  assert.equal(text('.claude', 'CLAUDE.md'), rules, 'one block, in its place');
  assert.ok(fs.existsSync(path.join(again.backup, 'skills', 'dept-qa', 'mine.md')), 'the backup holds what was there');
  assert.deepEqual(fs.readdirSync(S.installedSkills()).filter((n) => n.startsWith('.')), [], 'no half-made folder is left');
});

test('install for one agent writes its rules too, and only its; a skill folder that cannot be replaced stops it with the old one in place and the backup named', async () => {
  const codex = at('.codex', 'AGENTS.md'), claude = at('.claude', 'CLAUDE.md'), was = fs.readFileSync(claude, 'utf8');
  fs.rmSync(codex); fs.writeFileSync(claude, 'mine\n');
  const r = await S.apply(await S.plan({ pick: ['codex'] }), { now: new Date(Date.now() + 120000) });
  assert.deepEqual(r.failed, []);
  assert.match(fs.readFileSync(codex, 'utf8'), /waymark:begin/);
  assert.equal(fs.readFileSync(claude, 'utf8'), 'mine\n', 'not chosen, not touched');
  fs.writeFileSync(claude, was);
  const rename = fs.renameSync;
  fs.renameSync = (a, b) => { if (/dept-qa$/.test(a)) throw Object.assign(new Error('EPERM: in use'), { code: 'EPERM' }); return rename(a, b); };
  let bad;
  try { bad = await S.apply(await S.plan(), { now: new Date(Date.now() + 180000) }); } finally { fs.renameSync = rename; }
  assert.deepEqual([bad.ok, bad.failed[0].step, fs.existsSync(bad.backup)], [false, 'skill: dept-qa', true]);
  assert.ok(fs.existsSync(at('.agents', 'skills', 'dept-qa', 'mine.md')));
  assert.deepEqual(fs.readdirSync(S.installedSkills()).filter((n) => n.startsWith('.')), []);
});

test('reinstall: cleans what Waymark wrote and puts back by itself what the user would have to: rules in their place, learned lines, Kiro in each project, what they hid, the agents that had it', async () => {
  const proj = at('proj'), gone = at('gone'), g = (d, ...a) => spawnSync('git', a, { cwd: d }), K = await import(`file://${ROOT}/skills/waymark/scripts/kiro-workspace.mjs`), scripts = at('.agents', 'skills', 'waymark', 'scripts');
  for (const d of [proj, gone]) { fs.mkdirSync(d); g(d, 'init', '-q'); K.applyWorkspace(K.planWorkspace(d, { scripts })); }
  fs.rmSync(path.join(gone, '.kiro'), { recursive: true }); // the user took Waymark out of this one
  fs.mkdirSync(at('.gemini'), { recursive: true }); fs.writeFileSync(at('.gemini', 'projects.json'), '{}'); // on the machine, never given Waymark
  const claude = at('.claude', 'CLAUDE.md'), was = fs.readFileSync(claude, 'utf8'), block = was.match(/<!-- waymark:begin -->[^]*<!-- waymark:end -->/)[0];
  fs.writeFileSync(claude, `# Lo mío arriba\n\n${block}\n\n# Lo mío abajo\n`);
  const settings = at('.claude', 'settings.json'), s = JSON.parse(fs.readFileSync(settings, 'utf8')); s.hooks.Notification = [{ hooks: [{ type: 'command', command: 'node "/old/waymark/scripts/retired-hook.mjs"' }] }]; fs.writeFileSync(settings, JSON.stringify(s));
  const manifest = at('.agents', 'skills', 'waymark', 'MANIFEST.json'), m = JSON.parse(fs.readFileSync(manifest, 'utf8')); m.files['retired-skill/SKILL.md'] = 'x'; fs.writeFileSync(manifest, JSON.stringify(m));
  fs.mkdirSync(at('.agents', 'skills', 'retired-skill')); fs.writeFileSync(at('.agents', 'skills', 'retired-skill', 'SKILL.md'), 'old');
  fs.writeFileSync(at('.waymark', 'skill-fit.json'), JSON.stringify({ skills: { x: 1 } }));
  const r = await S.reinstall({ now: new Date(Date.now() + 240000) });
  assert.deepEqual(r.failed, []);
  assert.equal(fs.readFileSync(claude, 'utf8'), `# Lo mío arriba\n\n${block}\n\n# Lo mío abajo\n`, 'the rules, where they were');
  const now = text('.claude', 'settings.json');
  assert.doesNotMatch(now, /retired-hook/); assert.match(now, /echo mine/); assert.match(now, /stop-hook\.mjs/);
  assert.match(text('.agents', 'skills', 'dept-qa', 'SKILL.md'), /a lesson of mine/); assert.equal(text('.agents', 'skills', 'dept-qa', 'mine.md'), 'mine');
  assert.equal(fs.existsSync(at('.agents', 'skills', 'retired-skill')), false, 'a skill this version no longer has'); assert.doesNotMatch(text('.waymark', '.skills-signature.json'), /retired-skill/, 'nor in the list of skills seen'); assert.ok(fs.existsSync(path.join(r.backup, 'skills', 'retired-skill', 'SKILL.md')));
  assert.ok(fs.existsSync(at('.agents', 'skills', 'my-skill', 'SKILL.md')));
  assert.match(fs.readFileSync(path.join(proj, '.kiro', 'steering', 'waymark.md'), 'utf8'), /waymark:begin/); assert.ok(fs.existsSync(path.join(proj, '.kiro', 'hooks', 'waymark-stop.kiro.hook')));
  assert.match(fs.readFileSync(path.join(proj, '.git', 'info', 'exclude'), 'utf8'), /\/\.kiro\//); assert.equal(fs.existsSync(path.join(gone, '.kiro')), false);
  assert.match(text('.codex', 'hooks.json'), /stop-hook/); assert.doesNotMatch(fs.existsSync(at('.gemini', 'settings.json')) ? text('.gemini', 'settings.json') : '', /waymark/, 'an agent that did not have it is not given it');
  assert.ok(fs.existsSync(at('.waymark', 'skill-fit.json')) && text('.waymark', 'skill-fit.json').includes('"x"'), 'what the user hid stays hidden');
  fs.rmSync(at('.waymark', 'skill-fit.json')); fs.rmSync(at('.gemini'), { recursive: true }); fs.writeFileSync(claude, was);
});

test('update does it all: installing over another version cleans what that one left, in every agent, and keeps what is the user\'s; with named agents, only theirs is cleaned', async () => {
  const claude = at('.claude', 'CLAUDE.md'), was = fs.readFileSync(claude, 'utf8'), settings = at('.claude', 'settings.json'), manifest = at('.agents', 'skills', 'waymark', 'MANIFEST.json'), version = at('.agents', 'skills', 'waymark', 'VERSION'), old = at('.agents', 'skills', 'retired-skill');
  const older = () => { // as the version before left it: a hook and a skill this one no longer has
    fs.writeFileSync(version, '2.0.1\n');
    const s = JSON.parse(fs.readFileSync(settings, 'utf8')); s.hooks.Notification = [{ hooks: [{ type: 'command', command: 'node "/old/waymark/scripts/retired-hook.mjs"' }] }]; fs.writeFileSync(settings, JSON.stringify(s));
    const m = JSON.parse(fs.readFileSync(manifest, 'utf8')); m.files['retired-skill/SKILL.md'] = 'x'; fs.writeFileSync(manifest, JSON.stringify(m)); fs.mkdirSync(old, { recursive: true }); fs.writeFileSync(path.join(old, 'SKILL.md'), 'old');
  };
  let clock = 300000; const go = async (o = {}) => { const steps = [], r = await S.install(await S.plan({ pick: o.pick }), { ...o, say: (s) => steps.push(s), now: new Date(Date.now() + (clock += 60000)) }); assert.deepEqual(r.failed, []); return steps; };
  const codex = text('.codex', 'hooks.json'); older();
  assert.ok((await go({ pick: ['claude'] })).includes('clean')); assert.doesNotMatch(text('.claude', 'settings.json'), /retired-hook/); assert.equal(text('.codex', 'hooks.json'), codex, 'an agent nobody named keeps its hooks');
  older();
  assert.ok((await go()).includes('clean'), 'what waymark update runs, from the new package');
  assert.equal(fs.existsSync(old), false); assert.doesNotMatch(text('.claude', 'settings.json'), /retired-hook/); assert.match(text('.claude', 'settings.json'), /echo mine[^]*stop-hook\.mjs/); assert.match(text('.codex', 'hooks.json'), /stop-hook/);
  assert.equal(fs.readFileSync(claude, 'utf8'), was); assert.match(text('.agents', 'skills', 'dept-qa', 'SKILL.md'), /a lesson of mine/); assert.ok(fs.existsSync(at('.agents', 'skills', 'my-skill', 'SKILL.md'))); assert.equal(text('.waymark', 'preferences.md'), 'my preferences');
  assert.ok(!(await go()).includes('clean'), 'the same version over itself cleans nothing: that is waymark reinstall');
});

test('a framework that already governs an agent stops the install until the user says who leads', async () => {
  const file = at('.claude', 'CLAUDE.md'), was = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, `${was}\n<!-- acme-orch:persona -->\n`);
  try { assert.equal((await S.plan()).blocked, 'framework'); } finally { fs.writeFileSync(file, was); }
});

test('the program: help, version, a command passed to the install, and update that says when there is nothing newer or the registry does not answer', async () => {
  const reg = await new Promise((resolve) => { const s = http.createServer((q, a) => a.end(JSON.stringify({ version: '0.0.1' }))).listen(0, '127.0.0.1', () => resolve(s)); });
  reg.unref(); // a failure below must not leave the whole suite waiting for it
  const [help, version, passed, bad] = await Promise.all([cli([]), cli(['version']), cli(['verify', '--install']), cli(['update'], { WAYMARK_UPDATE_URL: 'http://127.0.0.1:9/x' })]);
  assert.match(help.out, /waymark install[\s\S]*waymark update[\s\S]*waymark uninstall/);
  assert.match(version.out, new RegExp(`instalada: ${fs.readFileSync(path.join(ROOT, 'skills', 'waymark', 'VERSION'), 'utf8').trim().replace(/\./g, '\\.')}`));
  assert.match(passed.out, /install: [\s\S]*dept-qa\/mine\.md/); assert.doesNotMatch(passed.out, /my-skill/, 'another skill in the folder is no part of the release');
  assert.equal(bad.code, 1); assert.match(bad.out, /No pude leer/);
  if (S.versionOf(path.join(ROOT, 'skills')) === JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version) { const same = await cli(['update'], { WAYMARK_UPDATE_URL: `http://127.0.0.1:${reg.address().port}/` }); assert.match(same.out, /Ya tienes la última/); }
  reg.close();
});

test('a command in the terminal says that a newer version exists, on stderr and only while it does', async () => {
  const cache = at('.waymark', '.latest.json'), run = () => { const r = spawnSync(process.execPath, [path.join(ROOT, 'cli', 'waymark.mjs'), 'version'], { env: process.env, encoding: 'utf8' }); return [r.stdout, r.stderr]; };
  fs.writeFileSync(cache, JSON.stringify({ latest: '99.0.0', at: Date.now() }));
  const [out, err] = run();
  assert.match(err, /Waymark 99\.0\.0 está disponible \(tienes la .*\): waymark update/);
  assert.doesNotMatch(out, /99\.0\.0/, 'the output of the command is not touched');
  fs.writeFileSync(cache, JSON.stringify({ latest: '0.0.1', at: Date.now() }));
  assert.equal(run()[1], '', 'counter-example: nothing newer');
});

test('uninstall: the hooks, the rules and Waymark\'s skills go; the memory, the user\'s text and their skills stay', () => {
  const r = S.remove();
  assert.equal(r.ok, true, r.out);
  assert.doesNotMatch(text('.claude', 'settings.json'), /waymark/);
  assert.match(text('.claude', 'settings.json'), /echo mine/);
  assert.match(text('.claude', 'CLAUDE.md'), /^\s*# Mis reglas\n\nNo tocar\.\n$/);
  assert.equal(fs.existsSync(at('.agents', 'skills', 'waymark')), false);
  assert.ok(fs.existsSync(at('.agents', 'skills', 'my-skill')) && fs.existsSync(at('.waymark', 'preferences.md')));
});

test('the package carries what the program needs, at the version of the skills once released', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.deepEqual([pkg.name, pkg.bin.waymark, pkg.dependencies], ['@liriraid/waymark', 'cli/waymark.mjs', undefined]);
  for (const f of pkg.files) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  assert.equal(spawnSync(process.execPath, ['--check', path.join(ROOT, 'cli', 'waymark.mjs')]).status, 0);
});

test('one command leaves both: run from npx or pnpm dlx it also installs the global command, with the same manager; from a global install or a checkout it does not', () => {
  const o = (dir, agent = '') => S.origin(dir, agent);
  assert.deepEqual(o('C:\\Users\\u\\AppData\\Local\\pnpm-cache\\dlx\\54107b\\my8-46c\\node_modules\\@liriraid\\waymark', 'pnpm/12.9.1 npm/? node/? win32 x64'), { manager: 'pnpm', once: true });
  assert.deepEqual(o('/home/u/.cache/pnpm/dlx/54107b/node_modules/@liriraid/waymark'), { manager: 'pnpm', once: true });
  assert.deepEqual(o('C:\\Users\\u\\AppData\\Local\\npm-cache\\_npx\\f456\\node_modules\\@liriraid\\waymark', 'npm/11.12.1 node/v24'), { manager: 'npm', once: true });
  assert.deepEqual(o('C:\\Users\\u\\AppData\\Local\\pnpm\\global\\v11\\38e8\\node_modules\\.pnpm\\x\\node_modules\\@liriraid\\waymark'), { manager: 'pnpm', once: false }, 'its global folder');
  assert.deepEqual(o('/usr/lib/node_modules/@liriraid/waymark'), { manager: 'npm', once: false });
  assert.equal(S.origin().once, false, 'this checkout');
  assert.equal(S.globalCommand('pnpm', '9.9.9'), 'pnpm add -g @liriraid/waymark@9.9.9');
  assert.equal(S.onceCommand('npm', '9.9.9'), 'npx --yes @liriraid/waymark@9.9.9');
});
