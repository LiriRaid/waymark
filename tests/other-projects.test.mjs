// Waymark 2.0.25 · point 20 (docs/adr/0093): a file, a commit or a pull request of one project never names another project of the user. The names live only on the
// user's machine; the hook says the line and lets the work go on. Every name here is invented. Run: node --test tests/other-projects.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-names-')), home = path.join(base, 'wm');
fs.mkdirSync(home);
process.env.WAYMARK_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { projectNames, namesIn, othersOf } = await import(`file://${SCRIPTS}/lib/names.mjs`);
const { checkNames, checkSource, isCommit } = await import(`file://${SCRIPTS}/tool-hook.mjs`);

const { parseLines } = await import(`file://${SCRIPTS}/transcript.mjs`);
const row = (slug, dir) => `| ${slug} | ${dir} | web | x | — | ${dir}/.waymark/memory.md |`;
fs.writeFileSync(path.join(home, 'projects.md'), ['| Project | Path | Stack | Purpose | Related to | Memory |', '|---|---|---|---|---|---|',
  '<!-- | <slug> | <absolute path> | x | y | z | w | -->', row('ZorroVentas-Chat', 'C:/w/zorro/ZorroVentas-Chat'), row('zorroventas-chat-api', 'C:/w/zorro/zorroventas-chat-api'), row('qx-starter', 'C:/w/qx-starter'), row('landing', 'C:/w/landing')].join('\n'));
fs.writeFileSync(path.join(home, 'project-names.md'), '# one name per line\n- Quimerix\n- KLT\n');

const git = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
let n = 0;
const repo = (name = `tienda-${++n}`) => { const d = path.join(base, name); fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q'); fs.writeFileSync(path.join(d, 'a.md'), 'uno\n'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'x'); return d; };
const write = (d, f, t) => fs.writeFileSync(path.join(d, f), t);
const bash = (cwd, command) => ({ hook: { tool_name: 'Bash', tool_input: { command }, cwd, session_id: `s${++n}` }, call: { command } });
const edit = (cwd, file, text, session = `s${++n}`) => ({ hook: { tool_name: 'Edit', tool_input: { file_path: path.join(cwd, file), old_string: 'de ZorroVentas', new_string: text }, cwd, session_id: session }, call: { files: [path.join(cwd, file)] } });
const said = ({ hook, call }) => checkNames(call, hook);

test('20: the names come from the machine: its index of projects and the user\'s own list; a common word alone is no name', () => {
  const names = projectNames().map((x) => x.name);
  for (const x of ['ZorroVentas-Chat', 'qx-starter', 'Quimerix', 'KLT']) assert.ok(names.includes(x), `${x} in ${names}`);
  assert.ok(!names.includes('landing') && !names.some((x) => /[<>]/.test(x)), 'a common word and the template row are left out');
});

test('20: a name is found however it is written, and only whole', () => {
  const found = (t) => namesIn(t, projectNames());
  for (const t of ['en ZorroVentas-Chat', 'zorroventas chat', 'zorroventas_chat-api', 'src/ZorroVentasChat/x', '`qx-starter`', 'QUIMERIX.', 'the KLT folders']) assert.equal(found(t).length, 1, t);
  for (const t of ['as a landing page', 'ventas chat', 'quimerixes', 'qx starter kit words', 'KLTX', 'klt in lower case is a word', '']) assert.equal(found(t).length, 0, t);
});

test('20: inside a project its own name, and the ones its memory calls related, are normal', () => {
  const own = othersOf('C:/w/zorro/ZorroVentas-Chat', '- Related projects: qx-starter (../qx-starter) (confirmed 2026-01-01 by the user)').map((x) => x.name);
  assert.ok(!own.includes('ZorroVentas-Chat') && !own.includes('qx-starter'), String(own));
  assert.ok(!own.includes('zorroventas-chat-api'), 'its API is the same product');
  assert.ok(own.includes('Quimerix'));
});

test('20: a commit whose diff or message names another project is told the file and the line, and is not stopped', () => {
  const d = repo();
  write(d, 'a.md', 'uno\ndos\ncomo en ZorroVentas-Chat\n'); git(d, 'add', '-A');
  assert.match(said(bash(d, 'git commit -m "docs: x"')) || '', /a\.md:3[^]*ZorroVentas-Chat[^]*proyecto ya trabajado[^]*--amend/);
  git(d, 'commit', '-q', '-m', 'y');
  write(d, 'a.md', 'uno\n'); git(d, 'add', '-A');
  assert.equal(said(bash(d, 'git commit -m "docs: take it away"')), null, 'removing the name is not naming it');
  assert.match(said(bash(d, 'git commit -m "feat: igual que en Quimerix"')) || '', /message[^]*Quimerix/);
  assert.match(said(bash(d, "git commit -F - <<'EOF'\nfeat: x\n\nas in qx-starter\nEOF")) || '', /qx-starter/);
  assert.match(said(bash(d, 'gh pr create --title x --body "traído de Quimerix"')) || '', /Quimerix/);
});

test('20: what the same command stages is read too: git add, -a, and a new file', () => {
  const d = repo();
  write(d, 'nuevo.md', 'x\nQuimerix\n');
  assert.match(said(bash(d, 'git add nuevo.md && git commit -m x')) || '', /nuevo\.md:2/);
  assert.match(said(bash(d, 'git add -A && git commit -m x')) || '', /nuevo\.md:2/);
  assert.equal(said(bash(d, 'git add a.md && git commit -m x')), null, 'a file that does not go in this commit is not of it');
  write(d, 'a.md', 'uno\nKLT\n');
  assert.match(said(bash(d, 'git commit -am x')) || '', /a\.md:2/);
  const other = repo();
  assert.match(said(bash(other, `cd ${d.replace(/\\/g, '/')} && git commit -am x`)) || '', /a\.md:2/, 'the repository of the commit is the one it runs in');
});

test('20: a change is told as it is written, once per file and session; the name it replaces, and Waymark\'s own memory, are not', () => {
  const d = repo();
  assert.match(said(edit(d, 'a.md', 'como en Quimerix', 's-one')) || '', /a\.md[^]*Quimerix/);
  assert.equal(said(edit(d, 'a.md', 'como en Quimerix otra vez', 's-one')), null, 'once');
  assert.equal(said(edit(d, 'a.md', 'como en un proyecto ya trabajado')), null, 'old_string is what goes away');
  assert.equal(said(edit(d, '.waymark/memory.md', 'como en Quimerix')), null);
});

test('20: with no list, or no other project named, nothing is said and git is not asked', () => {
  const d = repo();
  write(d, 'a.md', 'uno\ndos\n');
  assert.equal(said(bash(d, 'git commit -am "docs: dos"')), null);
  assert.equal(said(bash(d, 'npm test')), null);
  process.env.WAYMARK_HOME = path.join(base, 'empty');
  try { write(d, 'a.md', 'Quimerix\n'); assert.equal(said(bash(d, 'git commit -am x')), null); } finally { process.env.WAYMARK_HOME = home; }
});

test('20: through the hook, the commit goes on: context for the agent, never a permission', () => {
  const d = repo();
  write(d, 'a.md', 'uno\nQuimerix\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git commit -am "x\n\nWaymark-Task: 2026-01-01 · T1"' }, cwd: d, session_id: 's-hook' }), encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home } });
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.match(out.additionalContext, /a\.md:2/); assert.equal(out.permissionDecision, undefined);
});

test('20: an agent told after the call reads the commit that was made', () => {
  const d = repo();
  write(d, 'a.md', 'uno\nQuimerix\n'); git(d, 'commit', '-q', '-am', 'x');
  const { hook, call } = bash(d, 'git commit -am x');
  assert.match(checkNames(call, hook, undefined, true) || '', /a\.md:2/);
  assert.equal(checkNames(call, hook), null, 'before the call there is nothing staged');
});

test('20: a search for the words "git commit" is no commit', () => {
  for (const c of ['grep -n "isCommit\\|git commit" a.mjs', 'grep -nE "a|git commit" a.mjs', "rg '; git commit' docs"]) assert.equal(isCommit(c), false, c);
  for (const c of ['git commit -m x', 'cd a && git commit -m "a | b"', 'git -c "user.name=a b" commit -m x', 'X=1 git commit', 'bash -c "git commit -m x"', '(git commit -m x)']) assert.equal(isCommit(c), true, c);
});

const talk = (d, ...turns) => { const f = path.join(base, `talk-${++n}.jsonl`); fs.writeFileSync(f, turns.map((t, i) => JSON.stringify(typeof t === 'string' ? { type: 'user', uuid: `u${i}`, message: { role: 'user', content: t } } : { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: `t${i}`, name: 'Bash', input: t }] } })).join('\n') + '\n'); return f; };
const commit = (d, transcript, command = 'git commit -am "feat: x"') => { const b = bash(d, command); return checkSource(b.call, b.hook, () => parseLines(fs.readFileSync(transcript, 'utf8'))); };

test('6: a commit that names the repository the user asked to look at is told, however it was named: a link, a clone, the message', () => {
  const link = 'mira https://github.com/acme-labs/zumbador y toma la idea de su cola';
  for (const [text, message] of [['// idea de Zumbador', 'feat: x'], ['ver https://github.com/acme-labs/zumbador', 'feat: x'], ['// una cola', 'feat: cola como en acme-labs/zumbador']]) {
    const d = repo(); write(d, 'a.md', `uno\n${text}\n`);
    assert.match(commit(d, talk(d, link), `git commit -am "${message}"`) || '', /zumbador[^]*license/i, text);
  }
  const d = repo(); write(d, 'a.md', 'uno\n// as in zumbador\n');
  assert.match(commit(d, talk(d, 'busca un repo con colas y toma la idea', { command: 'git clone --depth 1 https://github.com/acme-labs/zumbador.git /tmp/z' })) || '', /a\.md:2/, 'the agent cloned it');
  assert.match(commit(d, talk(d, 'busca un repo con colas', { command: 'gh repo clone acme-labs/zumbador' })) || '', /a\.md:2/);
});

test('6: it is quiet when the name is not a debt: the user allows it, a dependency, its own remote, a name the project already uses, an issue link, the idea alone', () => {
  const link = 'mira https://github.com/acme-labs/zumbador y toma la idea', named = 'uno\n// as in zumbador\n';
  let d = repo(); write(d, 'a.md', named);
  assert.equal(commit(d, talk(d, `${link}, y cita la fuente en el comentario`)), null, 'the user allows it');
  assert.match(commit(d, talk(d, `${link}, pero no cites la fuente`)) || '', /zumbador/, 'a no is no yes');
  assert.equal(commit(d, talk(d, 'arregla https://github.com/acme-labs/zumbador/issues/12')), null, 'an issue is no source');
  assert.equal(commit(d, talk(d, 'arregla el botón')), null);
  git(d, 'remote', 'add', 'origin', 'git@github.com:acme-labs/zumbador.git');
  assert.equal(commit(d, talk(d, link)), null, 'its own remote');
  d = repo(); write(d, 'package.json', '{"dependencies":{"zumbador":"1.0.0"}}'); write(d, 'a.md', "import z from 'zumbador';\n"); git(d, 'add', '-A');
  assert.equal(commit(d, talk(d, link)), null, 'a dependency has to be named');
  d = repo(); write(d, 'b.md', 'zumbador\n'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'b'); write(d, 'a.md', named);
  assert.equal(commit(d, talk(d, link)), null, 'the project names it already');
  d = repo(); write(d, 'a.md', 'uno\n// una cola con espera\n');
  assert.equal(commit(d, talk(d, link)), null, 'the idea alone');
});

test('20: the rule is in the block every agent reads', () => {
  const block = fs.readFileSync(path.join(SCRIPTS, '..', 'templates', 'instructions.md'), 'utf8');
  assert.match(block, /\*\*Other projects\*\*[^\n]*never named[^\n]*un proyecto ya trabajado/);
  assert.match(block, /its idea, written this project's way[^\n]*license[^\n]*the user decides/, '6: an idea is taken; code as it is, is asked');
  assert.ok(block.length <= 6500, `${block.length}`);
});
