// Waymark 2.0.22 · point 4 (docs/adr/0077): the Stop's notice reaches an adapter only through a documented field. Cursor's stop has `followup_message` (it is sent as the next prompt, a block) and
// Copilot's hooks have no field that shows text to the user at the end of a turn: for both the notice stays in the record (`W tasks`, tasks.md) and the adapter page says so. Run: node --test tests/stop-notice-adapters.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = (n) => import(`file://${ROOT}/skills/waymark/scripts/agents/${n}.mjs`);

for (const name of ['cursor', 'copilot']) {
  test(`${name}: the Stop notice is empty (no documented field shows it) and the adapter page says where it stays`, async () => {
    const { out } = await A(name);
    assert.equal(typeof out.notice, 'function', 'the adapter has a notice');
    assert.deepEqual(out.notice('x'), {}, 'nothing is invented');
    const page = fs.readFileSync(path.join(ROOT, 'adapters', `${name}.md`), 'utf8');
    assert.match(page, /Stop notice/i, 'the page names the Stop notice');
    assert.match(page, /tasks\.md/, 'and says it stays in the record (tasks.md)');
  });
}
