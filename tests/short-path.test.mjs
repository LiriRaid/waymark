// Waymark 2.0.25 · the short path of an L1 (docs/adr/0104): in small tasks the routine cost 9 to 13 responses for a change of three. The hook makes the project's
// memory, the plan goes with the change, the commits are listed and not asked in a window, and nothing foreign to the ask comes before it.
// Run: node --test tests/short-path.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-short-'));
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const load = (f) => import(`file://${SCRIPTS}/${f}`), read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const claude = await load('agents/claude.mjs'), T = await load('tool-hook.mjs');
let n = 0;
const repo = (files = { 'package.json': '{"name":"tienda","scripts":{"test":"node --test"},"dependencies":{"@nestjs/core":"^10.0.0"}}\n', 'src/a.mjs': 'export const a = 1;\n' }) => {
  const d = fs.mkdtempSync(path.join(home, 'repo-')), g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d });
  g('init', '-q'); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } g('add', '.'); g('commit', '-qm', 'uno');
  return d;
};
const turn = (d, level) => {
  const t = path.join(home, `t${++n}.jsonl`), at = new Date().toISOString();
  fs.writeFileSync(t, [{ type: 'user', timestamp: at, message: { content: 'corrige el total' } }, { type: 'assistant', timestamp: at, message: { id: 'm', content: [{ type: 'text', text: `Waymark → ${level} · dept-backend · skills: ninguna` }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  return (tool, input) => T.packContext({ session_id: `s${n}`, cwd: d, transcript_path: t, tool_name: tool, tool_input: input }, claude);
};
const memory = (d) => path.join(d, '.waymark', 'memory.md');

test('the hook makes the project\'s memory at the first change, from what the repository shows; a question or a folder that is no repository gets none', async () => {
  const d = repo();
  fs.writeFileSync(path.join(home, 'projects.md'), '# Projects\n\n| Project | Path | Stack · architecture | Purpose | Related to | Memory |\n|---|---|---|---|---|---|\n');
  await turn(d, 'Q')('Bash', { command: 'ls' });
  assert.ok(!fs.existsSync(memory(d)), 'nothing changed: nothing made');
  await turn(d, 'L1')('Edit', { file_path: path.join(d, 'src/a.mjs') });
  const text = read(memory(d));
  assert.match(text, new RegExp(`^# Project: ${path.basename(d)}$`, 'm')); assert.match(text, /^## Work in progress$/m); assert.match(text, /^\| test \(full\) \|/m);
  assert.doesNotMatch(text, /^- Stack: </m, 'the stack is the repository\'s');
  assert.match(read(d, '.gitignore'), /^\.waymark\/$/m);
  assert.equal(read(home, 'projects.md').split(path.basename(d)).length > 1, true, 'its row is in the index');
  fs.writeFileSync(memory(d), '# Mía\n'); await turn(d, 'L1')('Edit', { file_path: path.join(d, 'src/a.mjs') });
  assert.equal(read(memory(d)), '# Mía\n', 'one that exists is never touched');
  const loose = fs.mkdtempSync(path.join(home, 'suelta-')); await turn(loose, 'L1')('Write', { file_path: path.join(loose, 'x.txt') });
  assert.ok(!fs.existsSync(memory(loose)));
});

test('the card no longer sends the agent to make the memory, nor to run the check before the task', async () => {
  const S = await load('session-hook.mjs'), d = repo();
  const card = S.digest(d);
  assert.match(card, /the hook makes it at the first change/); assert.doesNotMatch(card, /Create .* now/);
  const p = S.checkPointer(Date.now());
  assert.match(p, /do not run it now/i); assert.match(p, /one line/); assert.doesNotMatch(p, /before the task, run/);
});

test('an L1 is told its short path when its department loads; an L2 keeps its plan first', async () => {
  const d = repo(), l1 = await turn(d, 'L1')('Skill', { skill: 'dept-backend', args: 'L1' });
  assert.match(l1, /short path/i); assert.match(l1, /\.waymark\/orders\//); assert.match(l1, /same response/); assert.match(l1, /procedures\.md/);
  const l2 = await turn(d, 'L2')('Skill', { skill: 'dept-backend', args: 'L2' });
  assert.match(l2, /the plan comes before the work/); assert.doesNotMatch(l2, /short path/i);
});

test('an L1 that began without its plan is not sent back to write it, and nobody opens its order in between; an L2 is', async () => {
  const d = repo(); fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(memory(d), '# P\n\n## Quality gates (verified commands)\n');
  const l1 = await turn(d, 'L1')('Edit', { file_path: path.join(d, 'src/a.mjs') });
  assert.doesNotMatch(l1, /has no plan yet/); assert.doesNotMatch(l1, /run .* prepare once/);
  assert.ok(!fs.existsSync(path.join(d, '.waymark', 'orders')), 'the plan the agent writes in that same response is a new file');
  const l2 = await turn(d, 'L2')('Edit', { file_path: path.join(d, 'src/a.mjs') });
  assert.match(l2, /has no plan yet/);
});

test('the commits of an L1 are listed and made on the user\'s "sí", with no window; from L2 on they are asked in it', () => {
  const l1 = T.owedAtClose(['src/a.mjs'], 1), l2 = T.owedAtClose(['src/a.mjs'], 2);
  assert.match(l1, /Commits sugeridos/); assert.match(l1, /no window/); assert.doesNotMatch(l1, /ask the user in the choice window/);
  assert.match(l1, /Waymark-Task/); assert.match(l1, /never push/);
  assert.match(l2, /ask the user in the choice window which to make/);
});

test('the departments look in the browser only when the user asks, as the rest of Waymark says', () => {
  for (const f of ['dept-frontend/SKILL.md', 'dept-ux-ui/SKILL.md', 'dept-qa/procedures.md']) { const s = read(ROOT, 'skills', f); assert.doesNotMatch(s, /automatic at the end of a seen change/, f); assert.match(s, /only when the user asks/, f); }
});

test('an L1 is asked to see its test fail before the change, in the same command, and the close says when nobody saw it', async () => {
  assert.match(T.owedAtClose(['src/a.mjs'], 1), /write the test first[^.]*fail[^.]*change[^.]*pass/i); assert.match(T.owedAtClose(['src/a.mjs'], 1), /affected tests/);
  assert.match(await turn(repo(), 'L1')('Skill', { skill: 'dept-backend', args: 'L1' }), /the test with its run: it fails/);
  const { closeNotice } = await load('lib/notice.mjs'), rec = (tests) => ({ id: '2026-12-30 · T1', outcome: { result: 'hecho' }, observed: { tests } });
  assert.match(closeNotice(rec({ red: false, notRed: ['a.test.mjs'] }), { steps: { Tests: true } }, { ask: false }), /✔ Pruebas \(sin verla fallar antes\)/);
  assert.match(closeNotice(rec({ red: true, afterCode: ['a.test.mjs'] }), { steps: { Tests: true } }, { ask: false }), /✔ Pruebas \(sin verla fallar antes\)/);
  assert.match(closeNotice(rec({ red: true }), { steps: { Tests: true } }, { ask: false }), /✔ Pruebas(?! \()/);
});
