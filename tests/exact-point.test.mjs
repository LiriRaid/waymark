// Waymark 2.0.25 · point 19 (docs/adr/0109): a cut task goes on at the exact point, in another session, account or agent. The last real step is on disk as it happens;
// "where was I?" answers with it, "continúa" goes on from it, and a correction leaves one order, not two. Run: node --test tests/exact-point.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-exact-'));
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm');
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { noteStep, readStep, exactPoint } = await import(`file://${SCRIPTS}/lib/step.mjs`);
const { openOrders, joinOrder, orderFile, readPlan, writeOrder } = await import(`file://${SCRIPTS}/lib/order.mjs`);
const { projectHome, readTaskRecords } = await import(`file://${SCRIPTS}/provenance.mjs`);

const DAY = new Date().toLocaleDateString('sv');
const ORDER = (n, title, done = 1) => `# T${n} · ${title}\n**Objetivo:** cobrar bien\n**No cambia:** el total sin cupón\n\n**Tareas**\n- [${done ? 'x' : ' '}] **T${n}.1 · Descuento** — en verde\n- [ ] **T${n}.2 · Carrito**\n  - Dónde: src/cart.mjs\n  - Listo cuando: el carrito enseña 90\n- [ ] **T${n}.3 · Correo**\n  - Dónde: src/mail.mjs\n\n**Decisiones**\n- Decidí: redondear al final ← la factura lo hace\n`;
let n = 0, ids = 0;
const repo = (orders = {}) => {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, '.waymark', 'orders'), { recursive: true }); fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src/cart.mjs'), 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n'); fs.writeFileSync(path.join(d, 'src/mail.mjs'), 'export const m = 1;\n');
  fs.writeFileSync(path.join(d, '.gitignore'), '.waymark/\n');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d }); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n'); fs.writeFileSync(path.join(d, '.waymark', 'README.md'), 'x');
  for (const [k, t] of Object.entries(orders)) fs.writeFileSync(path.join(d, '.waymark', 'orders', `${k}.md`), t);
  return d;
};
const now = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => [{ type: 'assistant', timestamp: now(), message: { content: [{ type: 'text', text }] } }], user = (content) => [{ type: 'user', uuid: `p${++ids}`, timestamp: now(), message: { role: 'user', content } }];
const call = (name, input, content = 'ok') => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: now(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: now(), message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } }]; };
const hook = (script, d, session, lines, extra, agent) => { const t = path.join(base, `${session}.jsonl`); fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n'); return JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, script), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, ...extra }), encoding: 'utf8' }).stdout || '{}'); };
const ask = (d, s, prompt, before = [], agent) => hook('rule0-hook.mjs', d, s, [...before, ...user(prompt)], { hook_event_name: 'UserPromptSubmit', prompt }, agent).hookSpecificOutput?.additionalContext || '';
const editing = (d, s, f, old, lines = []) => hook('tool-hook.mjs', d, s, [...user('x'), ...say('Waymark → L2 · dept-backend'), ...lines], { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, f), old_string: old, new_string: 'z' } });
const running = (d, s, command) => hook('tool-hook.mjs', d, s, [...user('x'), ...say('Waymark → L2 · dept-backend')], { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const ago = (f, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(f, t, t); };

test('19: each change and each check leave the last step on disk with its line, with no close and no word of the agent; a read leaves none', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') }), s = 's-cut', dir = path.join(d, '.waymark');
  ask(d, s, 'continúa');
  hook('tool-hook.mjs', d, s, [...user('x')], { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: path.join(d, 'src/cart.mjs') } });
  assert.equal(readStep(dir, `${DAY} · T1`), null, 'a read is no step');
  editing(d, s, 'src/cart.mjs', 'export const c = 3;');
  let st = readStep(dir, `${DAY} · T1`);
  assert.deepEqual([st.last.file, st.last.line, st.agent, st.session], ['src/cart.mjs', 3, 'claude', s]);
  running(d, s, 'node --test src/cart.test.mjs'); st = readStep(dir, `${DAY} · T1`);
  assert.match(st.checked.command, /node --test/); assert.equal(st.last.file, 'src/cart.mjs', 'the last change stays beside the check');
  running(d, s, 'ls src'); assert.equal(readStep(dir, `${DAY} · T1`).at, st.at);
});

test('19: "where was I?" gives the exact point: what is done, where it stopped, what is half done, what that subtask lacked, what comes after and what is decided', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') }), dir = path.join(d, '.waymark'), id = `${DAY} · T1`;
  ago(path.join(d, 'src/cart.mjs'), 0);
  noteStep(dir, id, { agent: 'claude', session: 'a', files: [{ file: 'src/cart.mjs', line: 2 }] });
  const text = ask(d, 's-new', '¿por dónde voy?');
  for (const re of [/\*\*T1 · Cupón\*\* — sin cerrar desde el \d{4}-\d\d-\d\d \d\d:\d\d, en claude/, /Objetivo: cobrar bien/, /Hechas: T1\.1/, /\*\*Aquí quedó:\*\* T1\.2 · Carrito — lo último: cambio en src\/cart\.mjs:2/, /A medias: src\/cart\.mjs \(sin probar\)/, /Faltaba en esta subtarea: el carrito enseña 90/, /Después: T1\.3/, /No cambia: el total sin cupón/, /Decidido y no se vuelve a preguntar: redondear al final/, /Espera al usuario: nada/]) assert.match(text, re);
  assert.ok(text.indexOf('Aquí quedó') < text.indexOf('Orden de trabajo abierta'), 'the point comes first');
});

test('19: the point is the subtask of the file that was being changed, not the first open one; a checked file is not half done; one changed by another meanwhile, or gone, is said', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón', 0) }), home = projectHome(d), id = `${DAY} · T1`, point = (at) => exactPoint(home, openOrders(home.dir)[0], [], at);
  const t = Date.now();
  noteStep(home.dir, id, { agent: 'claude', session: 'a', files: [{ file: 'src/cart.mjs', line: 1 }] }, t - 100000); ago(path.join(d, 'src/cart.mjs'), 100000);
  noteStep(home.dir, id, { agent: 'claude', session: 'a', check: 'node --test' }, t - 90000);
  noteStep(home.dir, id, { agent: 'claude', session: 'a', files: [{ file: 'src/mail.mjs', line: 1 }] }, t - 80000); ago(path.join(d, 'src/mail.mjs'), 80000);
  assert.match(point(), /Aquí quedó:\*\* T1\.3 · Correo/); assert.match(point(), /A medias: src\/mail\.mjs \(sin probar\)$/m); assert.doesNotMatch(point(), /cambi[oó] después/);
  ago(path.join(d, 'src/cart.mjs'), 1000); assert.match(point(), /src\/cart\.mjs cambió después del corte/);
  fs.rmSync(path.join(d, 'src/mail.mjs')); assert.match(point(), /src\/mail\.mjs ya no está/);
});

test('19: an order with no step (another version, no hook) still gives its point, from its boxes; a cut by the limit says so', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') }), home = projectHome(d), o = openOrders(home.dir)[0];
  assert.match(exactPoint(home, o, []), /Aquí quedó:\*\* T1\.2 · Carrito$/m);
  assert.match(exactPoint(home, o, [{ id: `${DAY} · T1`, agent: 'claude', at: new Date().toISOString(), cierre: 'Resultado: parcial (usage limit)', outcome: { result: 'parcial', cause: 'external' } }]), /cortada por: usage limit/);
});

test('19: "continúa" goes on from there: the same number, what was half done first, nothing decided is asked again, one close at the end', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') });
  noteStep(path.join(d, '.waymark'), `${DAY} · T1`, { agent: 'claude', session: 'a', files: [{ file: 'src/cart.mjs', line: 2 }] });
  for (const [s, agent] of [['s-2', undefined], ['s-3', 'codex']]) { const text = ask(d, s, 'continúa', [], agent); assert.match(text, new RegExp(`ID: ${DAY} · T1`)); assert.match(text, /half done first[^]*same goal[^]*[Dd]o not ask again[^]*only when every/); assert.match(text, /Aquí quedó/); }
});

test('19: with more than one cut, it shows them and asks which, the last one marked; the answer, in the window or in words, takes that number', () => {
  const two = () => { const d = repo({ '2026-12-01-T4': ORDER(4, 'Viejo'), [`${DAY}-T1`]: ORDER(1, 'Cupón') }); ago(path.join(d, '.waymark/orders/2026-12-01-T4.md'), 864e5); return d; };
  let d = two(); const text = ask(d, 's-w', 'continúa');
  assert.match(text, /More than one[^]*T1 · Cupón[^]*\(the last one\)[^]*T4 · Viejo/); assert.doesNotMatch(text, new RegExp(`ID: ${DAY} · T1\\.`));
  const chosen = call('AskUserQuestion', { questions: [{ question: '¿Cuál sigo?', options: [{ label: 'T1 · Cupón' }, { label: 'T4 · Viejo' }] }] }, 'User has answered your questions: "¿Cuál sigo?"="T4 · Viejo".');
  chosen[1].toolUseResult = { questions: [{ question: '¿Cuál sigo?', options: [{ label: 'T1 · Cupón' }, { label: 'T4 · Viejo' }] }], answers: { '¿Cuál sigo?': 'T4 · Viejo' } };
  const told = editing(d, 's-w', 'src/cart.mjs', 'export const a = 1;', chosen).hookSpecificOutput?.additionalContext || '';
  assert.match(told, /T4 · Viejo[^]*Aquí quedó/); assert.ok(readStep(path.join(d, '.waymark'), '2026-12-01 · T4')); assert.equal(readStep(path.join(d, '.waymark'), `${DAY} · T2`), null);
  for (const [i, [say_, want]] of [['T4', '2026-12-01 · T4'], ['la T4', '2026-12-01 · T4'], ['la última', `${DAY} · T1`]].entries()) { d = two(); assert.match(ask(d, `s-x${i}`, say_, say('Hay dos tareas cortadas: T1 y T4. ¿Cuál sigo?')), new RegExp(`ID: ${want}`), say_); }
  d = two(); assert.match(ask(d, 's-z', '2', say('¿Cuál continúo?\n1. T1 · Cupón (recomendada)\n2. T4 · Viejo\n\nResponde con T1 o T4.')), /ID: 2026-12-01 · T4/, 'its place in the list that was shown');
  d = two(); assert.doesNotMatch(ask(d, 's-v', '2', say('¿Cuántas columnas quieres?')), /ID: 2026-12-01 · T4/, 'a number that answers another question');
  d = two(); assert.doesNotMatch(ask(d, 's-y', 'la última columna sale mal', say('¿Cuál sigo?')), /goes on with the work order/);
});

test('19: "continúa" with nothing left says so and invents no work; in a conversation already going it is left alone', () => {
  const d = repo();
  assert.match(ask(d, 's-n', 'continúa'), /[Nn]othing is left half done/);
  assert.doesNotMatch(ask(repo(), 's-m', 'continúa', [...user('explica el cobro'), ...say('Primera parte de la explicación.')]), /[Nn]othing is left half done/);
  assert.doesNotMatch(ask(repo(), 's-o', 'agrega un botón'), /[Nn]othing is left half done/);
});

test('19: near the limit it closes the subtask in hand instead of opening another, said once', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') }), q = path.join(process.env.WAYMARK_HOME, '.quota.json');
  fs.mkdirSync(path.dirname(q), { recursive: true });
  const put = (pct) => fs.writeFileSync(q, JSON.stringify({ latest: { at: Date.now(), five: { pct, resetsAt: Math.floor(Date.now() / 1000) + 3600 } }, sessions: {} }));
  const told = () => editing(d, 's-q', 'src/cart.mjs', 'export const a = 1;').hookSpecificOutput?.additionalContext || '';
  ask(d, 's-q', 'continúa'); put(60); assert.doesNotMatch(told(), /do not open another/);
  put(93); assert.match(told(), /93 %[^]*do not open another/); assert.doesNotMatch(told(), /do not open another/, 'once');
  fs.rmSync(q);
});

test('19: a correction that opened its own order and closed as the follow-up leaves one order: its subtasks, decisions and files join the task\'s', () => {
  const d = path.join(base, 'join'); fs.mkdirSync(path.join(d, 'orders'), { recursive: true });
  fs.writeFileSync(orderFile(d, `${DAY} · T1`), ORDER(1, 'Cupón').replaceAll('- [ ]', '- [x]').replace('\n\n**Tareas**', '\n\n**Resultado:** ✔ hecho\n\n**Tareas**'));
  fs.writeFileSync(orderFile(d, `${DAY} · T2`), '# T2 · El carrito no redondea\n**Lo que se pide:** «el carrito no redondea»\n\n**Tareas**\n- [x] **T2.1 · Redondear en el carrito** — en verde\n\n**Decisiones**\n- Decidí: usar la misma función ← una sola regla\n\n**Archivos**\n- src/cart.mjs\n');
  noteStep(d, `${DAY} · T2`, { agent: 'claude', session: 'a', files: [{ file: 'src/cart.mjs', line: 1 }] });
  assert.equal(joinOrder(d, `${DAY} · T2`, `${DAY} · T1b`), true);
  const t = fs.readFileSync(orderFile(d, `${DAY} · T1`), 'utf8'), p = readPlan(t, 1, true);
  assert.deepEqual(p.subtasks.map((x) => [x.id, x.state]), [['T1.1', 'done'], ['T1.2', 'done'], ['T1.3', 'done'], ['T1.4', 'done']]);
  assert.match(t, /T1\.4 · Redondear en el carrito\*\* \(añadido\)/); assert.match(t, /una sola regla/); assert.match(t, /src\/cart\.mjs/); assert.match(t, /«el carrito no redondea»/);
  assert.equal(fs.existsSync(orderFile(d, `${DAY} · T2`)), false); assert.equal(readStep(d, `${DAY} · T2`), null); assert.deepEqual(openOrders(d), []);
  assert.equal(joinOrder(d, `${DAY} · T2`, `${DAY} · T1b`), false, 'nothing to join');
});

test('19: through the hooks, the correction closes as T1b and no order is left open; another session\'s order is not touched', () => {
  const d = repo(), s = 's-fix', dir = path.join(d, '.waymark'), F = (t) => path.join(dir, 'orders', `${DAY}-${t}.md`);
  const close = (id, title) => `## Cierre · ${DAY} · ${id} · ${title}\n**Resultado:** ✔ hecho\n**Qué cambió:** el total\n\n**Evidencia**\n- Observado: 90 con cupón\n\n**Aprendido**\n- redondear al final ← la factura`;
  let L = [...user('que el total redondee'), ...say('Waymark → L1 · dept-backend · skills: ninguna'), ...call('Skill', { skill: 'dept-backend' })];
  ask(d, s, 'que el total redondee');
  L.push(...call('Write', { file_path: F('T1'), content: '# T1 · Redondeo\n**Objetivo:** redondear\n' })); fs.writeFileSync(F('T1'), '# T1 · Redondeo\n**Objetivo:** redondear\n');
  fs.appendFileSync(path.join(d, 'src/cart.mjs'), '// r\n'); L.push(...call('Edit', { file_path: path.join(d, 'src/cart.mjs'), old_string: 'a', new_string: 'b' }), ...say(close('T1', 'Redondeo')));
  hook('stop-hook.mjs', d, s, L, { hook_event_name: 'Stop', last_assistant_message: close('T1', 'Redondeo') });
  assert.equal(readTaskRecords(projectHome(d)).at(-1).id, `${DAY} · T1`);
  const fix = 'no, eso no era: sigue sin redondear en el carrito', later = (o) => o.map((l) => ({ ...l, timestamp: new Date(Date.now() + 200 + ids++).toISOString() }));
  hook('rule0-hook.mjs', d, s, [...L, ...later(user(fix))], { hook_event_name: 'UserPromptSubmit', prompt: fix });
  fs.writeFileSync(F('T2'), '# T2 · Carrito\n**Objetivo:** redondear en el carrito\n'); fs.writeFileSync(F('T9'), ORDER(9, 'De otra sesión'));
  fs.appendFileSync(path.join(d, 'src/cart.mjs'), '// r2\n');
  L = [...L, ...later([...user(fix), ...say('Waymark → L1 · dept-backend · skills: ninguna'), ...call('Edit', { file_path: path.join(d, 'src/cart.mjs'), old_string: 'b', new_string: 'c' }), ...say(close('T1b', 'Carrito'))])];
  hook('stop-hook.mjs', d, s, L, { hook_event_name: 'Stop', last_assistant_message: close('T1b', 'Carrito') });
  assert.equal(readTaskRecords(projectHome(d)).at(-1).id, `${DAY} · T1b`);
  assert.equal(fs.existsSync(F('T2')), false); assert.deepEqual(openOrders(dir).map((o) => o.id), [`${DAY} · T9`]);
});

test('19: "no era así" after a close is about that task: its follow-up is offered; an ask that only says no to something is new', async () => {
  const { REDO } = await import(`file://${SCRIPTS}/rule0-hook.mjs`);
  for (const t of ['el html no era así: el importe va con dos decimales', 'no es así, va arriba', 'eso no era lo que pedí']) assert.ok(REDO.test(t), t);
  for (const t of ['no quiero que salga el logo en el correo', 'agrega el filtro así como está', 'como te dije, falta el informe']) assert.ok(!REDO.test(t), t);
});

test('19: the session that was cut is not told as another one at work to whoever takes its task up; one that is still writing is', () => {
  const d = repo({ [`${DAY}-T1`]: ORDER(1, 'Cupón') }), tr = path.join(base, 'cut.jsonl'), at = new Date(Date.now() - 600000).toISOString();
  fs.writeFileSync(tr, '{}\n'); const open = () => fs.writeFileSync(path.join(d, '.waymark', 'open.json'), JSON.stringify({ gone: { at, next: `${DAY} · T1`, agent: 'claude', transcript: tr, prompt: 'el cupón' } }));
  open(); ago(tr, 180000); assert.doesNotMatch(ask(d, 's-r1', 'continúa'), /Another session/);
  open(); ago(tr, 180000); assert.match(ask(d, 's-r2', 'agrega un botón'), /Another session/, 'a task of its own in the same project still hears of it');
  open(); ago(tr, 1000); assert.match(ask(d, 's-r3', 'continúa'), /Another session/, 'still at work');
});

test('19: the order says who did each part, and a finished task leaves no step behind', () => {
  const d = path.join(base, 'by'), id = `${DAY} · T5`; fs.mkdirSync(d);
  const put = (by, x = {}) => writeOrder(d, { id, level: 2, prompts: ['cobra'], texts: ['## Plan · T5 · Cobro\n- [ ] **T5.1 · uno**'], by, ...x });
  put('claude · sonnet'); put('claude · sonnet'); put('codex · gpt'); put('claude · sonnet');
  assert.match(fs.readFileSync(orderFile(d, id), 'utf8'), /^\*\*Por:\*\* claude · sonnet → codex · gpt → claude · sonnet$/m);
  noteStep(d, id, { agent: 'claude', session: 'a', files: [{ file: 'a.mjs', line: 1 }] });
  put('claude · sonnet', { reply: `## Cierre · ${id} · Cobro\n**Resultado:** ✔ hecho\n\n**Tareas**\n- [x] **T5.1 · uno** — ok`, result: 'hecho' });
  assert.equal(readStep(d, id), null);
});
