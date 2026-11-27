// Waymark 2.0.22 · point 3 (docs/adr/0069): a turn or task that is not evaluated can always be evaluated and closed, and the Stop hook is silent on a finished task. 62 and 59 turns stayed
// "not evaluated" in the 2.0.21 real use and neither the agent nor `W done` could close them. Synthetic copies of the pattern (ADR 0042). Run: node --test tests/evaluate-close.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-ec-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
const temps = [home];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const P = await import(`file://${SCRIPTS}/provenance.mjs`);
const { unjudgedRows } = await import(`file://${SCRIPTS}/provenance/rows.mjs`);

const git = (dir, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
const W = (dir, ...a) => spawnSync(process.execPath, [path.join(SCRIPTS, 'waymark.mjs'), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home } });
const day = new Date().toLocaleDateString('sv');
function project(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `wm-ec-${name}-`)); temps.push(dir);
  git(dir, 'init', '-q'); fs.mkdirSync(path.join(dir, '.waymark'));
  fs.writeFileSync(path.join(dir, '.waymark', 'memory.md'), '# Project: p\n\n## Work in progress\nRead first.\n\n## Identity\n- Stack: node\n');
  fs.writeFileSync(path.join(dir, 'a.mjs'), 'a\n'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'base');
  return dir;
}
const unevaluated = (dir, session, extra = {}) => P.appendRecord(dir, { kind: 'unevaluated', cause: 'unevaluated:deferred: a background task is still running', agent: 'claude', at: new Date(Date.now() - 60000).toISOString(), session, cwd: dir, prompt: 'ajusta el servicio', files: [path.join(dir, 'a.mjs')], ...extra });

test('rows: a turn left not evaluated is covered by a later close of its session, by a later close that holds its files, and by a resolve record', () => {
  const cell = (x) => String(x), clip = (x) => String(x);
  const un = { kind: 'unevaluated', cause: 'unevaluated:deferred', prompt: 'x', session: 's1', at: '2026-11-20T10:00:00Z', files: ['/p/a.mjs'] };
  assert.equal(unjudgedRows([un], { cell, clip }).length, 1, 'alone it is listed');
  assert.equal(unjudgedRows([un, { id: 'T1', session: 's1', at: '2026-11-20T11:00:00Z' }], { cell, clip }).length, 0, 'same session closed later');
  assert.equal(unjudgedRows([un, { id: 'T1', session: 's2', at: '2026-11-20T11:00:00Z', files: ['/p/a.mjs'] }], { cell, clip }).length, 0, 'another session closed the same files later');
  assert.equal(unjudgedRows([un, { id: 'T1', session: 's2', at: '2026-11-20T11:00:00Z', files: ['/p/other.mjs'] }], { cell, clip }).length, 1, 'a close of unrelated files does not cover it');
  assert.equal(unjudgedRows([un, { kind: 'resolved', at: '2026-11-20T12:00:00Z' }], { cell, clip }).length, 0, 'a resolve record covers everything before it');
});

test('W evaluate --all: every turn not evaluated and every open task is evaluated, closed and chained; the command never fails', () => {
  const dir = project('all');
  unevaluated(dir, 's1'); unevaluated(dir, 's2', { prompt: 'otra cosa' });
  P.markOpen(dir, 's3', 'una tarea que nunca terminó', new Date(), 'claude');
  P.refreshTasks(P.projectHome(dir), true);
  assert.match(fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8'), /not evaluated/);
  const r = W(dir, 'evaluate', '--all');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /evaluated/i);
  const tasks = fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8');
  assert.doesNotMatch(tasks, /not evaluated/);
  assert.doesNotMatch(tasks, /Started, not closed/);
  const recs = P.readRecords(P.projectHome(dir).log);
  assert.ok(recs.some((x) => x.kind === 'resolved'), 'a chained record keeps what was closed');
  assert.equal(P.verifyChain(recs, null).ok, true, 'the chain holds');
});

test('W evaluate <ID> and W done <ID> reach a task that has no Work in progress line: it was started and never closed', () => {
  const dir = project('id');
  P.markOpen(dir, 's9', 'ajusta algo', new Date(), 'claude');
  const id = P.taskIds(dir).next;
  const done = W(dir, 'done', id);
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8'), /Started, not closed/);
  P.markOpen(dir, 's10', 'ajusta otra cosa', new Date(), 'claude');
  const id2 = P.taskIds(dir).next;
  const ev = W(dir, 'evaluate', id2);
  assert.equal(ev.status, 0, ev.stdout + ev.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8'), /Started, not closed/);
});

test('W evaluate with nothing open says so and exits 0', () => {
  const dir = project('none');
  const r = W(dir, 'evaluate', '--all');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /nothing|nada/i);
});

test('review: W evaluate with no ID and no --all prints its usage and closes nothing', () => {
  const dir = project('bare');
  P.markOpen(dir, 's-live', 'una tarea en curso de otra sesión', new Date(), 'claude');
  const r = W(dir, 'evaluate');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage/);
  assert.match(fs.readFileSync(path.join(dir, '.waymark', 'tasks.md'), 'utf8') + JSON.stringify(P.otherOpen ? [] : []), /Started, not closed|started/i);
  assert.ok(fs.existsSync(path.join(dir, '.waymark', 'open.json')), 'the live session\'s open turn stays');
});
