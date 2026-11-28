// Waymark 2.0.22 · point 1 (docs/adr/0076): "tasks closed with nothing owed after the Cierre", per level, shown beside parcial and unresolved in the real-use report. It is a measure, not a check:
// the lock of the scorecard (ADR 0049) does not move. Run: node --test tests/closed-clean.test.mjs
import './helpers/isolate.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = await import(`file://${ROOT}/skills/waymark/scripts/scorecard.mjs`);

const t = (level, unresolved = [], result = 'hecho') => ({ level, unresolved, outcome: { result } });

test('closedCleanByLevel: per level, the share of judged tasks that closed with nothing left unresolved', () => {
  const r = S.closedCleanByLevel([t(1), t(1), t(1, ['no review']), t(2), t(2, ['build owed']), t(3), t(3), t(3), t(3, ['x']), t(2, [], 'parcial')]);
  assert.deepEqual(r[1], { tasks: 3, clean: 2, share: 2 / 3 });
  assert.deepEqual(r[2], { tasks: 3, clean: 2, share: 2 / 3 });
  assert.deepEqual(r[3], { tasks: 4, clean: 3, share: 3 / 4 });
});

test('closedCleanByLevel: a level with no task has no share, a task of an external cause (the quota) is not judged, and L0 is not a level', () => {
  const r = S.closedCleanByLevel([t(1), { level: 1, unresolved: [], outcome: { result: 'parcial', cause: 'external' } }, t(0)]);
  assert.deepEqual(r[1], { tasks: 1, clean: 1, share: 1 });
  assert.equal(r[2].share, null);
  assert.equal(r[3].tasks, 0);
  assert.equal(r[0], undefined);
});

test('the report prints it per level, and the card, its lock and its weights are untouched', async () => {
  const r = { projects: [{ name: 'p', tasks: 4, parcialShare: 0, unresolvedShare: 0.25, agents: { claude: 4 }, cleanByLevel: S.closedCleanByLevel([t(1), t(2), t(3, ['x'])]) }],
    total: { tasks: 3, parcialShare: 0, unresolvedShare: 0.33, agents: { claude: 3 }, oneAgent: true, medianTokens: null, cleanByLevel: S.closedCleanByLevel([t(1), t(2), t(3, ['x'])]) }, checks: [] };
  const text = S.renderProjects(r);
  assert.match(text, /closed clean[^\n]*L1 100 % \(1\)[^\n]*L2 100 % \(1\)[^\n]*L3 0 % \(1\)/);
  const card = S.readScorecard(ROOT), before = S.lockOf(card);
  assert.equal(S.adrLock(ROOT, card), before, 'the lock of ADR 0049 holds');
  assert.equal(fs.readFileSync(path.join(ROOT, 'docs', 'scorecard.json'), 'utf8').includes('closedClean'), false, 'no check of the card was added');
});
