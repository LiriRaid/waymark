// Waymark 2.0.25 · point 3 (docs/adr/0098): from the moment .waymark/ is made, git does not see it: its line goes to the project's .gitignore, and to this clone's exclude.
// Run: node --test tests/first-use.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-first-')), home = path.join(base, 'wm');
fs.mkdirSync(home); process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = home; process.env.WAYMARK_ENGRAM = '';
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { projectHome, ensureLocal } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { footprint, localize } = await import(`file://${SCRIPTS}/waymark.mjs`);
let n = 0;
const git = (d, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'core.autocrlf=false', ...a], { cwd: d, encoding: 'utf8' }).stdout;
const repo = (files = {}, init = true) => {
  const d = path.join(base, `r${++n}`); fs.mkdirSync(d);
  for (const [f, t] of Object.entries({ 'a.mjs': 'x\n', ...files })) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  if (init) { git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'x'); }
  return d;
};
const ignore = (d) => fs.readFileSync(path.join(d, '.gitignore'), 'utf8');
const LINE = '# Waymark: project memory, local only\n.waymark/\n';
const before = (d, name, input, agent) => JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs'), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: d, session_id: `s${n}`, tool_name: name, tool_input: input }), encoding: 'utf8' }).stdout || '{}');

test('3: before the agent writes the first file of .waymark/, the folder is already out of git: a "git add ." of that same turn never takes it', () => {
  for (const how of ['Write', 'Bash']) {
    const d = repo(), f = path.join(d, '.waymark', 'memory.md');
    before(d, how, how === 'Write' ? { file_path: f, content: '# P' } : { command: "mkdir -p .waymark && cat > .waymark/memory.md <<'EOF'\n# P\nEOF" });
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# P\n');
    assert.doesNotMatch(git(d, 'status', '--porcelain', '-uall'), /waymark/, how);
    git(d, 'add', '.'); assert.equal(git(d, 'diff', '--cached', '--name-only').trim(), '.gitignore', how);
  }
});

test('3: the line is added once, at the end, and nothing else of the file changes; with no .gitignore it is made', () => {
  const none = repo(); ensureLocal(projectHome(none)); assert.equal(ignore(none), LINE);
  const own = repo({ '.gitignore': 'dist/\nnode_modules/' }); ensureLocal(projectHome(own)); ensureLocal(projectHome(own));
  assert.equal(ignore(own), `dist/\nnode_modules/\n${LINE}`);
  const crlf = repo({ '.gitignore': 'dist/\r\n' }); ensureLocal(projectHome(crlf)); assert.equal(ignore(crlf), `dist/\r\n${LINE.replace(/\n/g, '\r\n')}`);
  for (const has of ['.waymark/\n', '/.waymark\n']) { const d = repo({ '.gitignore': has }); ensureLocal(projectHome(d)); assert.equal(ignore(d), has); }
  assert.match(fs.readFileSync(path.join(none, '.git', 'info', 'exclude'), 'utf8'), /^\.waymark\/$/m, 'and this clone\'s exclude');
  assert.doesNotMatch(ignore(none), /\.agents|\.engram|\.claude/, 'the other local folders stay in the exclude');
});

test('3: a line the user takes out later is not put back, and a project that already had .waymark/ is not touched', () => {
  const d = repo(); ensureLocal(projectHome(d)); fs.writeFileSync(path.join(d, '.gitignore'), ''); ensureLocal(projectHome(d)); assert.equal(ignore(d), '');
  const old = repo(); fs.mkdirSync(path.join(old, '.waymark')); fs.writeFileSync(path.join(old, '.waymark', 'README.md'), 'x'); ensureLocal(projectHome(old));
  assert.equal(fs.existsSync(path.join(old, '.gitignore')), false);
});

test('3: a folder with no git yet has its line ready for the day it has one', () => {
  const d = repo({}, false); ensureLocal({ dir: path.join(d, '.waymark'), root: d }); git(d, 'init', '-q');
  assert.doesNotMatch(git(d, 'status', '--porcelain', '-uall'), /waymark\//);
});

test('3: a .waymark/ somebody already committed is said, and not touched', () => {
  const d = repo({ '.waymark/memory.md': '# P\n' }); ensureLocal(projectHome(d));
  assert.equal(fs.existsSync(path.join(d, '.gitignore')), false); assert.match(footprint(d), /\.waymark\/ is versioned/);
});

test('3: check and localize no longer propose to take that line out; the other folders an old version wrote still move', () => {
  const d = repo({ '.gitignore': `dist/\n${LINE}# project skills, every agent, local only\n.agents/\n` }); ensureLocal(projectHome(d)); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n');
  assert.deepEqual(localize(d).moved, ['.agents/']); localize(d, { apply: true }); assert.equal(ignore(d), `dist/\n${LINE}`); assert.equal(footprint(d), '');
});
