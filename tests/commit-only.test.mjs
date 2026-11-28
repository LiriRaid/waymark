// Waymark 2.0.22 · point 3 (docs/adr/0075): a task that exists only as a commit with its `Waymark-Task` trailer ("solo commit": a merge, a change made by hand) is evaluated for what a commit
// can prove (secrets in what it added, the trailer's ID), by `W evaluate --all` or `W evaluate <ID>`, and recorded once. It gets no invented routine. Run: node --test tests/commit-only.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-co-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
const temps = [home];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const P = await import(`file://${SCRIPTS}/provenance.mjs`);

const git = (dir, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
const W = (dir, ...a) => spawnSync(process.execPath, [path.join(SCRIPTS, 'waymark.mjs'), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home } });
const day = new Date().toLocaleDateString('sv');
function project(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `wm-co-${name}-`)); temps.push(dir);
  git(dir, 'init', '-q'); fs.mkdirSync(path.join(dir, '.waymark'));
  fs.writeFileSync(path.join(dir, '.waymark', 'memory.md'), '# Project: p\n\n## Work in progress\nRead first.\n\n## Identity\n- Stack: node\n');
  fs.writeFileSync(path.join(dir, 'a.mjs'), 'a\n'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'base');
  return dir;
}
const commit = (dir, n, body) => { fs.writeFileSync(path.join(dir, `f${n}.mjs`), body); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', `feat: cambio ${n}\n\nWaymark-Task: ${day} · T${n}`); };
const tasks = (dir) => fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8');

test('W evaluate --all evaluates a commit-only task: clean is ✔, a secret in what it added is ✘, each recorded once and chained', () => {
  const dir = project('both');
  commit(dir, 1, 'export const a = 1;\n');
  commit(dir, 2, `export const k = "AKIA${'A1B2C3D4E5F6G7H8'}";\n`);
  P.refreshTasks(P.projectHome(dir), true);
  assert.match(tasks(dir), new RegExp(`${day} · T1 \\| solo commit \\|`), 'before: listed as it is');
  const r = W(dir, 'evaluate', '--all');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /2 commit-only/);
  const t = tasks(dir);
  assert.match(t, new RegExp(`${day} · T1 \\| solo commit ✔`), t);
  assert.match(t, new RegExp(`${day} · T2 \\| solo commit ✘`), t);
  const recs = P.readRecords(P.projectHome(dir).log).filter((x) => x.kind === 'commit-evaluated');
  assert.deepEqual(recs.map((x) => [x.task, x.secrets]).sort(), [[`${day} · T1`, 0], [`${day} · T2`, 1]]);
  assert.ok(!JSON.stringify(recs).includes('AKIAA1B2'), 'the value of a secret is never kept');
  assert.equal(P.verifyChain(P.readRecords(P.projectHome(dir).log), null).ok, true);
  const again = W(dir, 'evaluate', '--all');
  assert.equal(again.status, 0);
  assert.equal(P.readRecords(P.projectHome(dir).log).filter((x) => x.kind === 'commit-evaluated').length, 2, 'once: a second run adds nothing');
});

test('W evaluate <ID> reaches one commit-only task and leaves the others', () => {
  const dir = project('one');
  commit(dir, 1, 'export const a = 1;\n'); commit(dir, 2, 'export const b = 2;\n');
  const r = W(dir, 'evaluate', `${day} · T2`);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const recs = P.readRecords(P.projectHome(dir).log).filter((x) => x.kind === 'commit-evaluated');
  assert.deepEqual(recs.map((x) => x.task), [`${day} · T2`]);
  assert.match(tasks(dir), new RegExp(`${day} · T2 \\| solo commit ✔`));
  assert.match(tasks(dir), new RegExp(`${day} · T1 \\| solo commit \\|`), 'T1 stays as it was');
});

test('an evaluation record is no task: it takes no ID and the next task is not shifted', () => {
  const dir = project('ids');
  commit(dir, 1, 'export const a = 1;\n');
  W(dir, 'evaluate', '--all');
  assert.equal(P.taskIds(dir).next, `${day} · T2`);
  assert.equal(P.readTaskRecords(P.projectHome(dir)).filter((x) => x.id).length, 1);
});

test('a later commit with the trailer of an evaluated task is scanned too, and only the new one', () => {
  const dir = project('late');
  commit(dir, 1, 'export const a = 1;\n');
  W(dir, 'evaluate', '--all');
  fs.writeFileSync(path.join(dir, 'late.mjs'), `export const k = "AKIA${'Z1Y2X3W4V5U6T7S8'}";\n`);
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', `fix: otro\n\nWaymark-Task: ${day} · T1`);
  const r = W(dir, 'evaluate', '--all');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const evaluated = () => P.readRecords(P.projectHome(dir).log).filter((x) => x.kind === 'commit-evaluated');
  assert.equal(evaluated().length, 2, 'the first record stays, the new commit adds one');
  assert.equal(evaluated()[1].commits.length, 1, 'only the new commit was scanned');
  assert.match(tasks(dir), new RegExp(`${day} · T1 \\| solo commit ✘`), tasks(dir));
  W(dir, 'evaluate', '--all');
  assert.equal(evaluated().length, 2, 'once more adds nothing');
});

