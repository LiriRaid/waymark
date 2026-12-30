// Waymark 2.0.24 · "where was I?" (docs/adr/0088): a new session answers with the ask, the plan, its tasks, the decisions and the next step, from the records alone.
// And nothing of Waymark proposes another context window for the user's model. Run: node --test tests/resume.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-rs-')), temps = [home];
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = home; process.env.WAYMARK_AGENTS_HOME = home;
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const { asksWhere, resumeText } = await import(`file://${SCRIPTS}/lib/resume.mjs`), P = await import(`file://${SCRIPTS}/provenance.mjs`);

const day = '2026-12-29', at = (h) => `${day}T${String(h).padStart(2, '0')}:00:00Z`;
const task = (n, x = {}) => ({ schema: 'waymark.record/v2', id: `${day} · T${n}`, agent: 'claude', at: at(8 + parseInt(n, 10)), session: 's1', prompt: `pedido ${n}`, files: [`/p/src/f${n}.ts`], cierre: `## Cierre · ${day} · T${n}\nResultado: hecho\nEvidencia: observada specs en verde\nAprendido: causa ${n} ← medida; sigue: desplegar`, outcome: { result: 'hecho' }, ...x });
const FULL = task('2', { prompts: ['agrega el filtro por marca', 'y que se guarde'], subtasks: [{ id: 'T2.1', state: 'done', text: 'filtro' }, { id: 'T2.2', state: 'open', text: 'guardar' }], decisions: [{ question: '¿Dónde se guarda?', chosen: 'En la URL' }], observed: { decided: ['paginar por cursor ← la tabla crece'], judgement: { points: [{ id: 'J1', state: 'done', text: 'usa el índice', evidence: 'orders.spec:12' }] } }, plan: '## Encontrado\nsrc/f2.ts:40 no filtra' });

test('asksWhere: the ways the user asks for it, or to go on from there; an ask of its own is not one', () => {
  for (const p of ['¿por donde voy?', 'en que quedamos', '¿En qué nos quedamos?', 'cual fue lo ultimo trabajado', 'qué fue lo último que hicimos', 'segui por donde nos quedamos porfavor', '¿qué falta?', 'que queda pendiente', 'where were we?', "what's left?"]) assert.ok(asksWhere(p), p);
  for (const p of ['agrega un filtro', 'el botón queda mal', 'falta el icono en la tabla', '¿dónde está el servicio de pedidos?', 'que sigue siendo lento el listado', '', `por donde voy ${'x'.repeat(500)}`]) assert.ok(!asksWhere(p), p.slice(0, 40));
});

test('resumeText gives the last task whole: ask, plan, subtasks, decisions of both, judgement, files, evidence and next step; the earlier ones in a line', () => {
  const text = resumeText({ dir: null }, [task('1'), FULL]);
  for (const part of [/agrega el filtro por marca/, /y que se guarde/, /src\/f2\.ts:40 no filtra/, /✔ T2\.1 filtro/, /▶ T2\.2 guardar/, /En la URL \(tuya\)/, /paginar por cursor/, /✔ J1 .*orders\.spec:12/, /f2\.ts/, /specs en verde/, /sigue: desplegar/, /Antes:\n- 2026-12-29 · T1 · hecho · pedido 1/]) assert.match(text, part);
  assert.equal(resumeText({ dir: null }, []), '', 'nothing worked yet');
});

test('a follow-up is the same task; what was left with no close comes first; this session\'s own turn is not told', () => {
  const cut = { kind: 'unevaluated', at: at(20), session: 's2', agent: 'claude', prompt: 'migra los turnos', files: ['/p/src/turnos.ts'], plan: 'Subtareas: T3.1 esquema · T3.2 copia' };
  const text = resumeText({ dir: null }, [FULL, task('2b', { prompt: 'el filtro no se ve' }), cut]);
  assert.match(text, /^Quedó a medias, sin cerrar:/); assert.match(text, /migra los turnos/); assert.match(text, /T3\.1 esquema/); assert.ok(text.indexOf('migra los turnos') < text.indexOf('Lo último cerrado'));
  assert.match(text, /T2b[^]*agrega el filtro por marca[^]*el filtro no se ve/);
  assert.doesNotMatch(resumeText({ dir: null }, [FULL, cut], { mine: 's2' }), /migra los turnos/);
});

function project() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rs-')); temps.push(d);
  spawnSync('git', ['init', '-q'], { cwd: d }); fs.mkdirSync(path.join(d, '.waymark', 'plans'), { recursive: true });
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# Project: p\n\n## Work in progress\n');
  return d;
}
const ask = (d, prompt) => JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, 'rule0-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt, cwd: d, session_id: 'new' }), encoding: 'utf8', env: { ...process.env, WAYMARK_NO_REFRESH: '1' } }).stdout || '{}').hookSpecificOutput?.additionalContext || '';

test('the hook hands it with the question, the open plan first, within its size; another ask gets none of it; W resume prints it too', () => {
  const d = project(); P.appendRecord(d, FULL);
  fs.writeFileSync(path.join(d, '.waymark', 'plans', `${day}-T3.md`), `# Plan\n\n## Tareas\n- T3.1 esquema\n${'relleno '.repeat(2000)}\n`);
  const text = ask(d, '¿en que quedamos?');
  assert.match(text, /Orden de trabajo abierta \(\.waymark\/orders\/2026-12-29-T3\.md[^]*T3\.1 esquema/); assert.match(text, /agrega el filtro por marca/); assert.match(text, /Answer from this/);
  assert.ok(text.length < 6500, `${text.length}`);
  assert.doesNotMatch(ask(d, 'agrega un botón'), /Lo último cerrado/);
  const w = spawnSync(process.execPath, [path.join(SCRIPTS, 'waymark.mjs'), 'resume'], { cwd: d, encoding: 'utf8', env: process.env }).stdout;
  assert.match(w, /Lo último cerrado/);
});

test('the plan of a task is kept in its record, from the chat or its file, and also when the turn ended with no Cierre', () => {
  const d = project(), t = path.join(home, 'x.jsonl'), today = new Date().toLocaleDateString('sv');
  const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } }), use = (id, name, input) => [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } }];
  const run = (session, reply) => { fs.writeFileSync(t, [{ type: 'user', uuid: 'p', message: { role: 'user', content: 'migra los turnos' } }, say('Waymark → L2 · dept-backend\n## Encontrado\nsrc/turnos.ts:40\nSubtareas: T1.1 esquema · T1.2 copia'), ...use('a', 'Edit', { file_path: path.join(d, 'src', 'turnos.ts'), old_string: 'a', new_string: 'b' })].map((l) => JSON.stringify(l)).join('\n') + '\n');
    spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, last_assistant_message: reply }), encoding: 'utf8', env: process.env }); return P.readLog(d).at(-1); };
  const open = run('one', 'Sigo con la copia.');
  assert.equal(open.kind, 'unevaluated'); assert.match(open.plan, /src\/turnos\.ts:40[^]*T1\.2 copia/);
  assert.match(run('two', `## Cierre · ${today} · T1\nResultado: hecho\nSubtareas: ✔T1.1 esquema · ✔T1.2 copia\nEvidencia: inferida de x (check: y)\nAprendido: x ← y`).plan, /src\/turnos\.ts:40/);
});

test('Waymark leaves the model and its context window as the user has them: no script writes them, the guide forbids to propose it, and the advice says it is about cost', () => {
  const files = ['skills/waymark/scripts', 'skills/waymark/scripts/agents', 'skills/waymark/scripts/lib', 'cli'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.mjs')).map((f) => path.join(ROOT, d, f)));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /autoCompact(?:Window|Enabled)|AUTO_COMPACT_WINDOW|DISABLE_1M_CONTEXT|MAX_CONTEXT_TOKENS/, path.basename(f));
  assert.match(fs.readFileSync(path.join(ROOT, 'INSTALL.md'), 'utf8'), /never propose or change the user's model, its context window/);
  assert.match(fs.readFileSync(path.join(SCRIPTS, 'rule0-hook.mjs'), 'utf8'), /never suggest another model or context window/);
});
