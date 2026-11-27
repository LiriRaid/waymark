// Waymark 2.0.22 · point 7 (docs/adr/0072): the model alone does the work; sub-agents only if the user wants them, as a rule written where the hooks read it (`Subagents: yes` in the
// project's Conventions or in preferences.md). In the 2.0.21 real use 34 runs of code-review and 27 agents ended a turn with a deferral. Run: node --test tests/model-alone.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-ma-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const { subagentsRule } = await import(`file://${SCRIPTS}/lib/flow.mjs`);
const { cierreGaps } = await import(`file://${SCRIPTS}/stop-hook.mjs`);
const { currentTurn } = await import(`file://${SCRIPTS}/transcript.mjs`);

const skills = fs.readdirSync(path.join(ROOT, 'skills')).filter((d) => /^dept-/.test(d));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('no department names an agent as its default tool: Explore, Plan and claude-code-guide are gone from the skills and procedures', () => {
  for (const d of skills) for (const f of ['SKILL.md', 'procedures.md']) {
    const text = read(`skills/${d}/${f}`);
    assert.doesNotMatch(text, /`Explore`|`Plan` ?\(?agent|`Plan` agent|Skills by default:[^\n]*\b(?:Explore|Plan)\b|agent `claude-code-guide`|`claude-code-guide` agent/, `${d}/${f}`);
  }
  assert.doesNotMatch(read('skills/waymark/references/protocol/l3.md'), /`Plan` agent/);
});

test('the rule is written where the hooks read it: a Subagents line in Conventions or preferences, yes or no', () => {
  assert.equal(subagentsRule('## Conventions\n- Subagents: sí (el usuario, 2026-11-27)\n'), true);
  assert.equal(subagentsRule('- Subagents: yes'), true);
  assert.equal(subagentsRule('- Subagents: no'), false);
  assert.equal(subagentsRule('nothing here'), false, 'the default is the model alone');
});

const prompt = (t) => ({ type: 'user', uuid: 'p1', message: { role: 'user', content: t } });
const say = (t) => ({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } });
const call = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `u${Math.random()}`, name, input }] } });
const lines = [prompt('ajusta el servicio'), say('Waymark → L2 · dept-backend'), call('Edit', { file_path: '/work/proj/src/a.mjs' }), call('Agent', { subagent_type: 'Explore', prompt: 'busca usos' })];
const gaps = (extra = {}) => cierreGaps(currentTurn(lines), '## Cierre · 2026-11-27 · T1\nResultado: hecho\nEvidencia: inferida de la lectura (check: ver)\nAprendido: x ← y', undefined, undefined, { ids: { next: '2026-11-27 · T1', known: new Set() }, cwd: '/work/proj', decisions: [], ...extra });

test('a sub-agent launched with no Subagents rule is a finding of the record, never a block; with the rule it is not', () => {
  const off = gaps();
  assert.ok(off.findings.some((f) => /sub-agent/i.test(f) && /Subagents/.test(f)), JSON.stringify(off.findings));
  assert.ok(!off.missing.some((m) => /sub-agent/i.test(m)), 'not a missing proof');
  assert.ok(!gaps({ subagents: true }).findings.some((f) => /sub-agent/i.test(f)));
});

test('the card and the protocol say the model works alone and where to allow sub-agents', () => {
  assert.match(read('skills/waymark/references/protocol/tokens.md'), /Subagents: yes/);
  assert.match(read('skills/waymark/references/protocol/tokens.md'), /model works alone/);
});
