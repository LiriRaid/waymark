// Waymark 2.0.25 · points 4, 5 and 16 (docs/adr/0099, 0100): one reading of the plan and the close, in the form that is read at a glance and in the older one; the work order
// that grows with the task; and what is added in the middle. Run: node --test tests/order.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-order-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { readPlan, canon, writeOrder, openOrders, adoptPlans, orderFile, orderText, cleanCopy } = await import(`file://${SCRIPTS}/lib/order.mjs`);
const { subtasksOf } = await import(`file://${SCRIPTS}/lib/flow.mjs`), { pointsOf } = await import(`file://${SCRIPTS}/lib/plan.mjs`);

const PLAN = `Voy con ello.

## Plan propuesto · T5 · Totales con descuento
**Lo que se pide:** «que el total aplique el 10 %»
**De qué va:** El carrito suma sin descuento. Se aplica al final.
**Objetivo:** el cliente ve el total con descuento
**No cambia:** el total sin cupón
**Se cumple cuando:** 90 con cupón y 100 sin él

- [ ] **T5.1 · Aplicar el descuento**
  - Qué se hace: el total resta el 10 %
  - Dónde: src/total.mjs, src/total.test.mjs
  - Listo cuando: la prueba del 10 % pasa
- [ ] **T5.2 · Mostrarlo en el carrito** (después de T5.1)
  - Dónde: src/cart.html

**Decisiones**
- Decidí: redondear a dos decimales ← así lo hace la factura
- Necesito que elijas: ¿se acumula con otros cupones? · recomiendo no

**Lo que revisó el juez**
- **J1** · el redondeo se hace una vez → afecta a T5.1
- **J2** · sin cupón no cambia → plan corregido
`;
const CLOSE = `Listo.

## Cierre · 2026-12-30 · T5 · Totales con descuento
**Resultado:** ✔ hecho
**Qué cambió:** el total ya aplica el 10 %.

**Tareas**
- [x] **T5.1 · Aplicar el descuento** — total.test.mjs en verde
- [x] **T5.2 · Mostrarlo en el carrito** — visto en el navegador

**Evidencia**
- Observado: 90 con cupón y 100 sin él
- Por comprobar: el correo de compra, con una compra de prueba

**Juicio**
- ✔ **J1** · el redondeo se hace una vez — src/total.mjs:12
- ✘ **J2** · sin cupón no cambia — src/total.mjs:20, falta un caso

**Decisiones**
- redondear al final ← la factura lo hace así

**Aprendido**
- el descuento va antes del impuesto ← factura.mjs:40

**Sigue**
- los cupones que caducan

Commits sugeridos:
- feat(cart): descuento del 10 % — src/total.mjs
`;

test('4: the plan that is read at a glance is read whole: the parent task, each subtask with its lines, the decisions and what the judge said', () => {
  const p = readPlan(PLAN, 5);
  assert.deepEqual([p.id, p.title, p.asked, p.goal, p.keeps, p.doneWhen], ['T5', 'Totales con descuento', '«que el total aplique el 10 %»', 'el cliente ve el total con descuento', 'el total sin cupón', '90 con cupón y 100 sin él']);
  assert.deepEqual(p.subtasks.map((s) => [s.id, s.title, s.state, s.after || '', s.where || '']), [['T5.1', 'Aplicar el descuento', 'open', '', 'src/total.mjs, src/total.test.mjs'], ['T5.2', 'Mostrarlo en el carrito', 'open', 'T5.1', 'src/cart.html']]);
  assert.equal(p.subtasks[0].done, 'la prueba del 10 % pasa');
  assert.deepEqual(p.decisions.map((d) => d.kind), ['decided', 'ask']); assert.match(p.decisions[0].text, /redondear a dos decimales ← así/);
  assert.deepEqual(p.points.map((j) => [j.id, j.text]), [['J1', 'el redondeo se hace una vez → afecta a T5.1'], ['J2', 'sin cupón no cambia → plan corregido']]);
});

test('4: the older plan in one line, a mix of both, a parent with no subtasks, and a text that only mentions one', () => {
  assert.deepEqual(readPlan('Subtareas: T5.1 total · ✔T5.2 carrito · T9.1 otra', 5).subtasks.map((s) => [s.id, s.state]), [['T5.1', 'open'], ['T5.2', 'done']]);
  assert.deepEqual(readPlan(`${PLAN}\n\nSubtareas: + T5.3 el correo`, 5).subtasks.map((s) => s.id), ['T5.1', 'T5.2', 'T5.3']);
  const alone = readPlan('## Plan · T6 · Corregir el título\n**Objetivo:** que diga Pedidos\n- Qué se hace: cambiar el texto\n- Dónde: src/a.html\n- Listo cuando: se lee Pedidos', 6);
  assert.deepEqual([alone.title, alone.subtasks.length, alone.where], ['Corregir el título', 0, 'src/a.html']);
  for (const t of ['Ya vimos T5.1 y T5.2 en el plan', 'el formato es `- [ ] **T5.1 · título**`', '- [ ] comprar pan', '']) assert.deepEqual(readPlan(t, 5).subtasks, [], t);
});

test('4: a subtask takes its last state: done with its proof, reopened, or waiting for the user', () => {
  const p = readPlan(`${PLAN}\n- [x] **T5.1 · Aplicar el descuento** — prueba en verde\n- [x] **T5.2 · Mostrarlo en el carrito** — visto\n- [ ] **T5.2 · Mostrarlo en el carrito** (reabierta: el color)\n- [ ] **T5.3 · Correo** (añadido, espera tu prueba)`, 5);
  assert.deepEqual(p.subtasks.map((s) => [s.id, s.state, !!s.added]), [['T5.1', 'done', false], ['T5.2', 'open', false], ['T5.3', 'waiting', true]]);
  assert.equal(p.subtasks[0].proof, 'prueba en verde'); assert.equal(p.subtasks[1].reopened, 'el color'); assert.equal(p.subtasks[0].where, 'src/total.mjs, src/total.test.mjs', 'the lines it was planned with stay');
});

test('4: subtasksOf and pointsOf read both forms, so the testigos, the card and the records do too', () => {
  assert.deepEqual(subtasksOf(CLOSE, 5).map((s) => [s.id, s.state]), [['T5.1', 'done'], ['T5.2', 'done']]);
  assert.deepEqual(subtasksOf('Subtareas: ✔T5.1 a · ▶ T5.2 b', 5).map((s) => [s.id, s.state]), [['T5.1', 'done'], ['T5.2', 'open']]);
  assert.deepEqual(pointsOf(CLOSE).map((p) => [p.id, p.state]), [['J1', 'done'], ['J2', 'failed']]);
});

test('4: commits suggested inside "Sigue" are commits, not something learned', async () => {
  const { commitsSuggested } = await import(`file://${SCRIPTS}/lib/flow.mjs`), c = canon('## Cierre · 2026-12-30 · T1 · x\n**Resultado:** ✔ hecho\n**Evidencia**\n- Observado: y\n**Aprendido**\n- a ← b\n**Sigue**\n- probar en Node 14\n- Commits sugeridos (dime si lo hago):\n  - `fix(total): cantidad` — `total.js`');
  assert.match(c, /^Aprendido: a ← b; siguiente: probar en Node 14$/m); assert.equal(commitsSuggested(c).length, 1, c);
});

test('4: the new close says to the hook, the record and engram the same the old one did; the old one passes as it is', () => {
  const c = canon(CLOSE), line = (k) => c.match(new RegExp(`^${k}: *(.+)$`, 'm'))?.[1];
  assert.equal(line('Resultado'), 'hecho'); assert.match(line('Evidencia'), /^observada 90 con cupón y 100 sin él \(check: el correo de compra/);
  assert.equal(line('Aprendido'), 'el descuento va antes del impuesto ← factura.mjs:40; siguiente: los cupones que caducan');
  assert.match(c, /^Decidí: redondear al final ← la factura lo hace así$/m); assert.match(c, /^Commits sugeridos:\n- feat\(cart\)/m); assert.match(c, /## Cierre · 2026-12-30 · T5/);
  const only = canon('## Cierre · 2026-12-30 · T1 · x\n**Resultado:** ✘ bloqueado (sin red)\n**Evidencia**\n- Por comprobar: el envío, con `npm run x`\n**Aprendido**\n- a ← b');
  assert.match(only, /^Resultado: bloqueado \(sin red\)$/m); assert.match(only, /^Evidencia: inferida [^\n]*\(check: el envío/m);
  const old = '## Cierre · 2026-12-30 · T1\nResultado: hecho\nEvidencia: observada x\nAprendido: a ← b'; assert.equal(canon(old), old);
});

// ---- the order ----
const dirOf = (name) => { const d = path.join(base, name, '.waymark'); fs.mkdirSync(d, { recursive: true }); return d; };
const ID = '2026-12-30 · T5';
test('5: the order grows with the task and says nothing of what has not happened yet', () => {
  const d = dirOf('grow'), at = Date.parse('2026-12-30T10:00:00');
  writeOrder(d, { id: ID, level: 2, prompts: ['que el total aplique el 10 %'], texts: [PLAN.split('**Decisiones**')[0]], at });
  const file = orderFile(d, ID); let t = fs.readFileSync(file, 'utf8');
  assert.match(file, /orders[\\/]2026-12-30-T5\.md$/); assert.match(t, /^# T5 · Totales con descuento/); assert.match(t, /- \[ \] \*\*T5\.1 · Aplicar el descuento\*\*\n {2}- Qué se hace: el total resta/);
  for (const no of [/Resultado/, /revisó el juez/, /Decisiones/, /Evidencia/]) assert.doesNotMatch(t, no);
  writeOrder(d, { id: ID, level: 2, prompts: ['que el total aplique el 10 %', 'y también en el correo'], texts: [PLAN, '- [x] **T5.1 · Aplicar el descuento** — en verde', '- [ ] **T5.3 · Correo** (añadido)'], at });
  t = fs.readFileSync(file, 'utf8');
  assert.match(t, /- \[x\] \*\*T5\.1[^\n]*— en verde/); assert.match(t, /revisó el juez[^]*\*\*J1\*\*/); assert.match(t, /Decidí: redondear/); assert.match(t, /T5\.3 · Correo\*\* \(añadido\)/); assert.match(t, /«y también en el correo»/);
  writeOrder(d, { id: ID, level: 2, prompts: [], texts: [], reply: CLOSE, result: 'hecho', at });
  assert.match(fs.readFileSync(file, 'utf8'), /▶ parcial \(faltan T5\.3\)/, 'a task with a step left is not finished, whatever its close says');
  const done = writeOrder(d, { id: ID, level: 2, prompts: ['que el total aplique el 10 %'], texts: [PLAN, '- [x] **T5.3 · Correo** — en verde'], reply: CLOSE, files: ['src/total.mjs'], commits: ['abc1234'], result: 'hecho', at });
  t = fs.readFileSync(file, 'utf8');
  assert.match(t, /\*\*Resultado:\*\* ✔ hecho/); assert.match(t, /Observado: 90 con cupón/); assert.match(t, /✔ \*\*J1\*\*/); assert.match(t, /abc1234/); assert.match(t, /T5\.3/, 'what an earlier turn wrote is not lost');
  assert.equal(done.sha.length, 64); assert.equal(orderText(d, ID).changed(done.sha), false); fs.appendFileSync(file, 'x'); assert.equal(orderText(d, ID).changed(done.sha), true);
});

test('5: an order with something left is always shown, with its date and its first open step; a finished one is not', () => {
  const d = dirOf('open');
  writeOrder(d, { id: '2026-10-01 · T2', level: 2, prompts: ['x'], texts: ['## Plan · T2 · Viejo\n- [x] **T2.1 · uno** — ok\n- [ ] **T2.2 · dos**'] });
  fs.utimesSync(orderFile(d, '2026-10-01 · T2'), new Date('2026-10-01'), new Date('2026-10-01'));
  writeOrder(d, { id: ID, level: 1, prompts: ['y'], texts: ['## Plan · T5 · Nuevo'], reply: CLOSE, result: 'hecho' });
  assert.deepEqual(openOrders(d).map((o) => [o.id, o.next, o.done, o.total]), [['2026-10-01 · T2', 'T2.2 · dos', 1, 2]]);
});

test('5: a plan of 2.0.24 left half way goes on: its text and marks stay as they are, and the original leaves only once the copy is the same', () => {
  const d = dirOf('adopt'), plans = path.join(d, 'plans'), text = '# Plan · 2026-12-29 · T4\n\n## Pedido\nmover los pedidos\n\n## Tareas\n- T4.1 esquema\n- T4.2 copia\n- T4.3 lectura\n\n## Avance\n✔ T4.1 · ✔ T4.2 · ▶ T4.3 · T4.4 · T4.5 · T4.6\n';
  fs.mkdirSync(plans); fs.writeFileSync(path.join(plans, '2026-12-29-T4.md'), text);
  assert.deepEqual(adoptPlans(d), ['2026-12-29-T4.md']);
  assert.equal(fs.readFileSync(path.join(d, 'orders', '2026-12-29-T4.md'), 'utf8'), text); assert.equal(fs.existsSync(path.join(plans, '2026-12-29-T4.md')), false);
  const [o] = openOrders(d); assert.deepEqual([o.id, o.done, o.total], ['2026-12-29 · T4', 2, 6]); assert.match(o.next, /^T4\.3/);
  writeOrder(d, { id: '2026-12-29 · T4', level: 3, prompts: ['sigue'], texts: ['- [x] **T4.3 · lectura** — en verde'] });
  const after = fs.readFileSync(path.join(d, 'orders', '2026-12-29-T4.md'), 'utf8');
  assert.match(after, /mover los pedidos/); assert.deepEqual(readPlan(after, 4).subtasks.map((s) => s.state), ['done', 'done', 'done', 'open', 'open', 'open']);
  fs.writeFileSync(path.join(plans, '2026-12-29-T4.md'), 'otro'); assert.deepEqual(adoptPlans(d), [], 'one with the same name and another text is left where it is'); assert.ok(fs.existsSync(path.join(plans, '2026-12-29-T4.md')));
});

test('5: the copy for the project says what was asked, done, decided and proven, with no literal message, path of the machine, cost or commit', () => {
  const d = dirOf('clean');
  writeOrder(d, { id: ID, level: 2, prompts: ['mi clave es hunter2, que el total aplique el 10 %'], texts: [PLAN, 'Decidí: leer C:\\Users\\ana\\secreto.txt ← ahí está'], reply: CLOSE, files: ['src/total.mjs'], commits: ['abc1234'], result: 'hecho', cost: '1,2 M tokens' });
  const t = cleanCopy(d, ID, { names: [{ name: 'Zorro', re: /zorro/i }] });
  assert.match(t, /Totales con descuento/); assert.match(t, /T5\.1/); assert.match(t, /redondear/);
  for (const no of [/hunter2/, /Users/, /tokens/, /abc1234/, /Tus mensajes/]) assert.doesNotMatch(t, no);
});

// ---------- through the hooks ----------
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm');
const { spawnSync } = await import('node:child_process');
const { readLog, readTaskRecords, projectHome } = await import(`file://${SCRIPTS}/provenance.mjs`), { closeNotice, quotaSaid } = await import(`file://${SCRIPTS}/lib/notice.mjs`), { addedLine } = await import(`file://${SCRIPTS}/rule0-hook.mjs`);
let n = 0, ids = 0, late = -60000;
const DAY = new Date().toLocaleDateString('sv'), now = () => new Date(Date.now() + late + ids++ * 10).toISOString();
const say = (text) => [{ type: 'assistant', timestamp: now(), message: { content: [{ type: 'text', text }] } }], user = (content) => [{ type: 'user', uuid: `p${++ids}`, timestamp: now(), message: { role: 'user', content } }];
const call = (name, input, content = 'ok') => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: now(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: now(), message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } }]; };
const repo = () => {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, 'src'), { recursive: true });
  for (const [f, t] of Object.entries({ '.gitignore': '.waymark/\n', 'package.json': '{"type":"module"}', 'src/total.mjs': 'export const t = 1;\n', 'src/total.test.mjs': "import './total.mjs';\n" })) fs.writeFileSync(path.join(d, f), t);
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d }); git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'x');
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n\n## Quality gates\n| Gate | Command | Verified |\n|---|---|---|\n| build | none (scripts) | x |\n'); fs.writeFileSync(path.join(d, '.waymark', 'README.md'), 'x');
  return d;
};
const hook = (script, d, session, lines, extra) => { const t = path.join(base, `${session}.jsonl`); fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n'); return JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, script)], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, ...extra }), encoding: 'utf8' }).stdout || '{}'); };
const P1 = PLAN.replaceAll('T5', 'T1').replace('src/cart.html', 'src/total.mjs').split('**Lo que revisó')[0] + '\nJuicio: omitido (una sola forma de hacerlo)', C1 = CLOSE.replaceAll('T5', 'T1').replace('2026-12-30', DAY).replace(/\*\*Juicio\*\*[^]*?\n\n/, '');
const edit = (d, f) => { fs.appendFileSync(path.join(d, f), '// c\n'); return call('Edit', { file_path: path.join(d, f), old_string: 'a', new_string: "test('x')" }); };

test('5: a real task leaves its order from the first change to the close, and another session takes it up at the first open box', () => {
  const d = repo(), s = 's-life', file = path.join(d, '.waymark', 'orders', `${DAY}-T1.md`);
  hook('rule0-hook.mjs', d, s, [user('que el total aplique el 10 %')], { hook_event_name: 'UserPromptSubmit', prompt: 'que el total aplique el 10 %' });
  late = 100; // what follows the prompt the hook saw
  const lines = [...user('que el total aplique el 10 %'), ...say(`Waymark → L2 · dept-backend · skills: ninguna\n\n${P1}`), ...call('Skill', { skill: 'dept-backend' })];
  hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, 'src/total.test.mjs'), old_string: 'a', new_string: 'b' } });
  assert.match(fs.readFileSync(file, 'utf8'), /- \[ \] \*\*T1\.1 · Aplicar el descuento[^]*\*\*Archivos\*\*\n- src\/total\.test\.mjs/, 'opened with the plan and the file it starts with');
  lines.push(...edit(d, 'src/total.test.mjs'), ...call('Bash', { command: 'node --test src/total.test.mjs' }, 'ℹ fail 1'), ...edit(d, 'src/total.mjs'), ...say('- [x] **T1.1 · Aplicar el descuento** — en verde'));
  hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'node --test src/total.test.mjs' } });
  assert.match(fs.readFileSync(file, 'utf8'), /- \[x\] \*\*T1\.1/); assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Resultado/);
  const there = hook('rule0-hook.mjs', d, 's-other', [user('¿por dónde voy?')], { hook_event_name: 'UserPromptSubmit', prompt: '¿por dónde voy?' }).hookSpecificOutput.additionalContext;
  assert.match(there, /Orden de trabajo abierta[^]*T1\.2 · Mostrarlo en el carrito/);
  lines.push(...call('Bash', { command: 'node --check src/total.mjs && node --test src/total.test.mjs' }), ...say(C1));
  const out = hook('stop-hook.mjs', d, s, lines, { hook_event_name: 'Stop', last_assistant_message: C1 }), rec = readTaskRecords(projectHome(d)).filter((r) => r.id).at(-1), text = fs.readFileSync(file, 'utf8');
  assert.equal(rec.outcome.result, 'hecho', JSON.stringify(rec.unresolved)); assert.match(text, /\*\*Resultado:\*\* ✔ hecho[^]*Observado: 90 con cupón/); assert.equal(orderText(path.join(d, '.waymark'), rec.id).changed(rec.order.sha), false);
  assert.match(rec.cierre, /^Evidencia: observada 90/m, 'the record reads as before'); assert.deepEqual(rec.subtasks.map((x) => x.state), ['done', 'done']);
  assert.match(out.systemMessage, /^Waymark · T1 · completa\n✔ Cierre {3}✔ Evidencia/); assert.match(out.systemMessage, /¿Quedó como lo pediste\? Responde «sí»$/);
  assert.deepEqual(openOrders(path.join(d, '.waymark')), []); late = -60000;
});

test('5: in a project with no memory yet the order still opens at the first change: the number is given there, and the close keeps it', () => {
  const d = repo(), s = 's-new', dir = path.join(d, '.waymark'), kept = fs.readFileSync(path.join(dir, 'memory.md'), 'utf8'), file = path.join(dir, 'orders', `${DAY}-T1.md`);
  fs.rmSync(dir, { recursive: true });
  hook('rule0-hook.mjs', d, s, [user('que el total aplique el 10 %')], { hook_event_name: 'UserPromptSubmit', prompt: 'que el total aplique el 10 %' });
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'memory.md'), kept); late = 100; // the agent writes the memory after its prompt
  const lines = [...user('que el total aplique el 10 %'), ...say(`Waymark → L2 · dept-backend\n\n${P1}`), ...call('Skill', { skill: 'dept-backend' })];
  hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, 'src/total.test.mjs'), old_string: 'a', new_string: 'b' } });
  assert.match(fs.readFileSync(file, 'utf8'), /- \[ \] \*\*T1\.1 · Aplicar el descuento/); assert.match(fs.readFileSync(path.join(dir, 'open.json'), 'utf8'), /T1/, 'and it is open for the next session');
  assert.match(hook('rule0-hook.mjs', d, 's-after', [user('¿por dónde voy?')], { hook_event_name: 'UserPromptSubmit', prompt: '¿por dónde voy?' }).hookSpecificOutput.additionalContext, /T1\.1 · Aplicar el descuento/); late = -60000;
});

test('4: the plan is written in the order before the work: its file and form are told when the department loads, and again at the first change if it is missing', () => {
  const ask = (lines, name, input, d, s) => hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: name, tool_input: input }).hookSpecificOutput?.additionalContext || '', d = repo(), edits = { file_path: path.join(d, 'src/total.mjs'), old_string: 'a', new_string: 'b' };
  const bare = (level) => [...user('que el total aplique el 10 %'), ...say(`Waymark → ${level} · dept-backend`)], done = call('Skill', { skill: 'dept-backend', args: 'L2' }), at = `/.waymark/orders/${DAY}-T1.md`;
  const two = ask(bare('L2'), 'Skill', { skill: 'dept-backend', args: 'L2' }, d, 's-p1'); assert.ok(two.includes(at), two); assert.match(two, /before the first change[^]*# T1 ·[^]*- \[ \] \*\*T1\.1/);
  const one = ask(bare('L1'), 'Skill', { skill: 'dept-backend', args: 'L1' }, d, 's-p2'); assert.ok(one.includes(at)); assert.match(one, /# T1 ·[^]*Objetivo/); assert.doesNotMatch(one, /T1\.1/); assert.doesNotMatch(ask(bare('Q'), 'Skill', { skill: 'dept-backend' }, d, 's-p3'), /before the first change/);
  assert.match(ask(user('que el total aplique el 10 %'), 'Skill', { skill: 'dept-backend', args: 'L2' }, d, 's-p7'), /T1\.1/, 'its message is not on disk yet: the call says the level');
  for (const l of ['L2', 'L1']) assert.match(ask([...bare(l), ...done], 'Edit', edits, d, `s-p-${l}`), /this task has no plan yet[^]*\/orders\/[^]*Objetivo/);
  const p = repo(); assert.doesNotMatch(ask([...user('x'), ...say(`Waymark → L2 · dept-backend\n${P1}`), ...done], 'Edit', { ...edits, file_path: path.join(p, 'src/total.mjs') }, p, 's-p6'), /no plan yet/, 'an agent whose words arrive said it in the chat');
});

test('4: the plan the agent writes in the order is shown to the user, and what the hook adds later keeps it', () => {
  const d = repo(), s = 's-own', file = path.join(d, '.waymark', 'orders', `${DAY}-T1.md`), content = `# T1 · Totales\n**Objetivo:** el cliente ve el total\n**No cambia:** el recibo\n\n**Tareas**\n- [ ] **T1.1 · Descuento**\n  - Dónde: src/total.mjs\n- [ ] **T1.2 · Recibo**\n`;
  const lines = [...user('que el total aplique el 10 %'), ...say('Waymark → L2 · dept-backend'), ...call('Skill', { skill: 'dept-backend', args: 'L2' })];
  const out = hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: file, content } });
  assert.match(out.systemMessage, /^Waymark · plan de T1\nTotales\nObjetivo: el cliente[^]*- \[ \] T1\.1 · Descuento/); assert.doesNotMatch(out.systemMessage, /\*\*/);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content);
  const next = hook('tool-hook.mjs', d, s, lines, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, 'src/total.mjs'), old_string: 'a', new_string: 'b' } });
  assert.doesNotMatch(next.hookSpecificOutput.additionalContext, /no plan yet/); const t = fs.readFileSync(file, 'utf8'); assert.match(t, /\*\*Objetivo:\*\* el cliente[^]*T1\.1 · Descuento[^]*Dónde: src\/total\.mjs[^]*T1\.2 · Recibo[^]*Tus mensajes[^]*10 %/);
  const close = `## Cierre · ${DAY} · T1 · Totales\n**Resultado:** ✔ hecho\n**Tareas**\n- [x] **T1.1 · Descuento** — en verde\n- [x] **T1.2 · Recibo** — en verde\n**Evidencia**\n- Observado: x\n**Aprendido**\n- a ← b`;
  hook('stop-hook.mjs', d, s, [...lines, ...edit(d, 'src/total.mjs'), ...say(close)], { hook_event_name: 'Stop', last_assistant_message: close });
  assert.match(fs.readFileSync(file, 'utf8'), /Objetivo:\*\* el cliente[^]*✔ hecho[^]*\[x\] \*\*T1\.1 · Descuento\*\* — en verde\n  - Dónde: src\/total\.mjs/);
});

test('16: a message sent while the agent works is one of the task\'s asks: the order and the record keep it', () => {
  const d = repo(), s = 's-queue', more = 'agrega que el cupón no pase del 50 %', queued = (prompt, commandMode = 'prompt') => ({ type: 'attachment', timestamp: now(), attachment: { type: 'queued_command', commandMode, prompt } });
  const lines = [user('que el total aplique el 10 %'), say(`Waymark → L2 · dept-backend\n${P1}`), call('Skill', { skill: 'dept-backend' }), edit(d, 'src/total.test.mjs'), queued([{ type: 'text', text: more }]), queued('<task-notification>fin</task-notification>', 'task-notification'), edit(d, 'src/total.mjs'), say(C1)];
  hook('stop-hook.mjs', d, s, lines, { hook_event_name: 'Stop', last_assistant_message: C1 });
  const t = fs.readFileSync(path.join(d, '.waymark', 'orders', `${DAY}-T1.md`), 'utf8'); assert.match(t, /Tus mensajes[^]*10 %»[^]*«agrega que el cupón no pase del 50 %»/); assert.doesNotMatch(t, /task-notification/);
  assert.deepEqual(readTaskRecords(projectHome(d)).filter((r) => r.id).at(-1).prompts, ['que el total aplique el 10 %', more]);
});

test('5: an order with no plan yet takes its title from the ask, whole', () => {
  const d = dirOf('title'), t = (p) => writeOrder(d, { id: `2026-10-0${++n2} · T1`, prompts: [p] }).text.split('\n')[0];
  let n2 = 0;
  assert.equal(t('Agrega a la tienda: 1. la cantidad 2. un cupón'), '# T1 · Agrega a la tienda'); assert.equal(t('sube node a 24.1 en el CI. Nada más'), '# T1 · sube node a 24.1 en el CI');
});

test('5: what the agent wrote in the order in another form is kept: nothing it wrote is lost when the hook adds its part, however many times', () => {
  const d = dirOf('keeps'), id = '2026-10-09 · T1', file = orderFile(d, id); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# T1 · Separar\n**Objetivo:** dos carpetas\nUna frase suelta del agente.\n\n**Lo que revisó el juez** (dos jueces)\n- **J1** · importa la ruta nueva → T1.2\n\n**Encontrado**\n- a.mjs:1 importa b\n\n**Decisiones**\n- Un solo índice, sin uno por carpeta\n\n**Tareas**\n- [ ] **T1.1 · Mover**\n  - Dónde: a.mjs\n  - Riesgo: rutas relativas\n- [x] **T1.2 · Recibo** (su prueba pasa)\n- [x] **T1.3 · Documentar:** README actualizado\n`);
  const close = '## Cierre · 2026-10-09 · T1 · Separar\n**Resultado:** ✔ hecho\n**Decisiones**\n- Decidí: Un solo índice, sin uno por carpeta ← lo pediste\n**Evidencia**\n- Observado: x\n**Aprendido**\n- a ← b';
  writeOrder(d, { id, prompts: ['separa la tienda'] }); const { text } = writeOrder(d, { id, reply: close, result: 'hecho' });
  for (const s of ['Una frase suelta del agente.', '**J1** · importa la ruta nueva → T1.2', 'a.mjs:1 importa b', '  - Riesgo: rutas relativas', '**T1.2 · Recibo** — su prueba pasa', '**T1.3 · Documentar** — README actualizado', 'Decidí: Un solo índice, sin uno por carpeta ← lo pediste']) assert.ok(text.includes(s), `${s}\n---\n${text}`);
  assert.equal(text.match(/Un solo índice/g).length, 1, 'a decision said again with its reason is one'); assert.equal(text.match(/frase suelta/g).length, 1);
});

test('5: the task that only was offered a follow-up writes nothing in that order; one that names it does', () => {
  const d = repo(), s = 's-offer', dir = path.join(d, '.waymark'), old = path.join(dir, 'orders', '2026-12-01-T5.md'), body = '# T5 · Viejo\n**Lo que se pide:** «lo viejo»\n\n**Resultado:** ✔ hecho\n';
  fs.mkdirSync(path.dirname(old), { recursive: true }); fs.writeFileSync(old, body);
  fs.writeFileSync(path.join(dir, 'open.json'), JSON.stringify({ [s]: { at: new Date().toISOString(), next: `${DAY} · T1`, followUp: '2026-12-01 · T5b' } }));
  const change = (text, ses = s) => hook('tool-hook.mjs', d, ses, [...user('cambia el color'), ...say(text), ...call('Skill', { skill: 'dept-backend' })], { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(d, 'src/total.mjs'), old_string: 'a', new_string: 'b' } });
  change('Waymark → L1 · dept-backend'); assert.equal(fs.readFileSync(old, 'utf8'), body);
  fs.writeFileSync(path.join(dir, 'open.json'), JSON.stringify({ 's-offer2': { at: new Date().toISOString(), next: `${DAY} · T1`, followUp: '2026-12-01 · T5b' } }));
  change('Waymark → L1 · dept-backend\nSigo la 2026-12-01 · T5b', 's-offer2'); assert.match(fs.readFileSync(old, 'utf8'), /cambia el color/);
});

test('5: "continúa" in a task of its own keeps that task, and what is added to one that goes on with an order takes its number', () => {
  const d = repo(), dir = path.join(d, '.waymark'); fs.mkdirSync(path.join(dir, 'orders'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'orders', '2026-12-01-T4.md'), '# T4 · Viejo\n\n**Tareas**\n- [x] **T4.1 · uno** — ok\n- [ ] **T4.2 · dos**\n');
  const ask = (s, prompt) => hook('rule0-hook.mjs', d, s, [user(prompt)], { hook_event_name: 'UserPromptSubmit', prompt }).hookSpecificOutput.additionalContext;
  ask('s-a', 'agrega un botón'); assert.doesNotMatch(ask('s-a', 'continúa'), /T4/); assert.doesNotMatch(fs.readFileSync(path.join(dir, 'open.json'), 'utf8'), /goesOn/);
  ask('s-b', 'continúa'); assert.match(ask('s-b', 'agrega también el correo'), /Done: T4\.1\. Left: T4\.2\.[^]*T4\.3 ·/);
});

test('5: an order the agent wrote with no task number, or with lines of another form inside a part, loses nothing; nor when the user confirms it', async () => {
  const { confirmOrder } = await import(`file://${SCRIPTS}/lib/order.mjs`), d = dirOf('own-form'), id = '2026-10-11 · T1', file = orderFile(d, id); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '# Cupón en la tienda\n**Objetivo:** que descuente\n\n**Decisiones**\n1. un solo índice\nPorque lo pediste.\n\n**Tareas**\n- [ ] **T1.1 · Uno**\n- Revisar el README\n');
  const all = ['# T1 · Cupón en la tienda', '**Objetivo:** que descuente', 'un solo índice', 'Porque lo pediste.', 'T1.1 · Uno', 'Revisar el README'];
  const a = writeOrder(d, { id, prompts: ['x'] }).text, b = writeOrder(d, { id, prompts: ['x'] }).text; assert.equal(a, b, 'the same however many times'); for (const s of all) assert.ok(a.includes(s), `${s}\n${a}`);
  fs.appendFileSync(file, '\nUna línea al final.\n'); confirmOrder(d, id); const c = fs.readFileSync(file, 'utf8'); assert.match(c, /Una línea al final/); assert.match(c, /confirmado por ti/);
});

test('5: only an order to Waymark changes the sharing: a project with orders of its own asks for its things in peace', async () => {
  const { shareSaid, shareAnswer } = await import(`file://${SCRIPTS}/lib/order.mjs`);
  for (const p of ['agrega un botón que comparte las órdenes por correo', 'el usuario no puede compartir las órdenes, arréglalo', 'comparte las órdenes por correo', '¿quién comparte las órdenes?']) assert.equal(shareSaid(p), null, p);
  for (const p of ['comparte las órdenes', 'Compartí las órdenes de trabajo.', 'comparte las ordenes con el proyecto', 'share the work orders']) assert.equal(shareSaid(p), 'yes', p);
  for (const p of ['deja de compartirlas', 'no compartas las órdenes', 'stop sharing work orders']) assert.equal(shareSaid(p), 'no', p);
  assert.equal(shareAnswer([{ question: '¿Dónde guardo las órdenes de trabajo del taller?', chosen: 'En una tabla' }]), null);
});

test('5: the copy for the project holds no path of a machine, wherever it is; a route of the app is not one', () => {
  const d = dirOf('paths'), id = '2026-10-12 · T1';
  writeOrder(d, { id, result: 'hecho', reply: '## Cierre · 2026-10-12 · T1 · x\n**Resultado:** ✔ hecho\n**Decisiones**\n- Decidí: leer E:/datos/cliente ← está ahí\n**Evidencia**\n- Observado: abrí D:\\trabajo\\cliente\\app, /srv/cliente/app y ~/cosas; GET /api/orders responde en http://localhost:3000/x y src/total.mjs:4\n**Aprendido**\n- a ← b' });
  const t = cleanCopy(d, id); for (const no of [/trabajo/, /\/srv/, /datos/, /cosas/]) assert.doesNotMatch(t, no, t); assert.match(t, /\/api\/orders responde en http:\/\/localhost:3000\/x y src\/total\.mjs:4/);
});

test('4: the close keeps what it does not know, and a judgement left out with its reason, wherever they stand', () => {
  const t = canon('## Cierre · 2026-12-30 · T1 · x\n**Resultado:** ✔ hecho\n**Decisiones**\n- Decidí: b ← c\n\nJuicio: omitido (una sola forma)\n\n**Pendiente**\n- falta validar el cupón\n**Aprendido**\n- d ← e');
  assert.match(t, /^Juicio: omitido \(una sola forma\)$/m); assert.match(t, /Pendiente:\n- falta validar el cupón/); assert.match(t, /^Aprendido: d ← e$/m); assert.equal(t.match(/d ← e/g).length, 1);
  const c = canon('## Cierre · 2026-12-30 · T1 · x\n**Resultado:** ✔ hecho\n**Aprendido**\n- d ← e\n\nBuild: no (no hay)\n**Commits sugeridos:**\n- `feat(a): b` — `a.mjs`'); assert.match(c, /Commits sugeridos:\n- `feat\(a\): b` — `a\.mjs`/);
});

test('4: the proof of a box may come after a colon', () => {
  const p = readPlan('## Plan · T5 · x\n- [x] **T5.1 · Uno**: 8 de 8 pruebas\n- [x] **T5.2 · Dos** (añadido): en verde — y a mano', 5);
  assert.deepEqual(p.subtasks.map((x) => x.proof), ['8 de 8 pruebas', 'en verde — y a mano']); assert.equal(p.subtasks[1].added, true);
});

test('5: a question leaves no order; a small task with no subtasks leaves its ask and its result', () => {
  const q = repo(); hook('stop-hook.mjs', q, 's-q', [user('¿qué hace el total?'), say('Waymark → Q · dept-backend\nSuma.')], { hook_event_name: 'Stop', last_assistant_message: 'Suma.' }); assert.equal(fs.existsSync(path.join(q, '.waymark', 'orders')), false);
  const d = repo(), last = `## Cierre · ${DAY} · T1 · El nombre\n**Resultado:** ✔ hecho\n**Evidencia**\n- Observado: la prueba\n**Aprendido**\n- a ← b`;
  hook('stop-hook.mjs', d, 's-small', [user('cambia el nombre'), say('Waymark → L1 · dept-backend\n## Plan · T1 · El nombre\n**Objetivo:** que se lea bien'), call('Skill', { skill: 'dept-backend' }), edit(d, 'src/total.test.mjs'), edit(d, 'src/total.mjs'), call('Bash', { command: 'node --test src/total.test.mjs' }), say(last)], { hook_event_name: 'Stop', last_assistant_message: last });
  const t = fs.readFileSync(path.join(d, '.waymark', 'orders', `${DAY}-T1.md`), 'utf8'); assert.match(t, /^# T1 · El nombre/); assert.match(t, /«cambia el nombre»/); assert.match(t, /✔ hecho/); assert.doesNotMatch(t, /\*\*Tareas\*\*/);
  assert.equal(readLog(d).filter((r) => r.id).length, 1);
});

test('4: the notice: first whether it is complete, what is missing in words, one line for the cost and one for the context, no model and no command', () => {
  const ev = { steps: { Decision: true, Verificar: true, Cierre: true, Evidencia: true, Tests: 'exception', Build: 'exception', Suite: 'omitted', Secretos: true, Cadena: true }, reasons: { Build: 'Build: no (tarda 12 minutos)' }, tokens: 1260000, quotaPct: 0.9, quotaBy: 'family:claude-otro-5', model: 'claude-nuevo-9' };
  const t = closeNotice({ id: '2026-12-30 · T14', outcome: { result: 'hecho' } }, ev, { context: 210000, extras: [' · copias limpias: 1 retirada'] }), l = t.split('\n');
  assert.equal(l[0], 'Waymark · T14 · terminada, con 1 cosa por completar'); assert.equal(l[1], '⚠ Falta: la prueba de lo que cambió, y verla pasar'); assert.match(l[2], /^✔ Cierre {3}✔ Evidencia {3}✔ Tipos y lint {3}✔ Decisión$/);
  assert.ok(l.includes('⚠ Build: tarda 12 minutos') && l.includes('Omitido por ti: Suite completa') && l.includes('Consumo    1,26 M tokens · cerca del 0,9 % de tu ventana de 5 h (estimado)') && l.includes('copias limpias: 1 retirada'), t);
  assert.match(t, /Contexto {3}210k · la próxima tarea, mejor en una sesión nueva/); assert.match(t, /la cuota marcó 3 %/); assert.doesNotMatch(t, /claude|node |Secretos|Cadena/);
  assert.doesNotMatch(closeNotice({ id: 'x · T1' }, ev), /la cuota marcó/, 'asked once per model');
  assert.equal(quotaSaid('la cuota marcó 3 %'), 3); assert.equal(quotaSaid('me marcó 2,5% de la cuota'), 2.5); assert.equal(quotaSaid('el descuento es del 10 %'), null);
});

test('16: what is added in the middle is told where it goes, with what is done, what is left and the next free number', () => {
  const order = readPlan(`${PLAN}\n- [x] **T5.1 · Aplicar el descuento** — ok`, 5), t = (p, o = order) => addedLine(p, 5, o);
  for (const p of ['agrega también el correo', 'y de paso cambia el título', 'esto no me gusta, el color']) { assert.match(t(p), /First finish the subtask[^]*Done: T5\.1\. Left: T5\.2\.[^]*dentro de T5\.2[^]*T5\.3 ·[^]*reabierta[^]*Numbers never change[^]*comprobado/, p); }
  for (const p of ['para', 'cancela', 'gracias', '¿por qué lo hiciste así?', 'continúa', '']) assert.equal(t(p), '', p);
  assert.match(t('agrega el correo', null), /T5\.1 ·/, 'an L1 with no subtasks starts them');
});

test('5: whether the orders are shared is asked once, at the first large task; the answer stays in the project and changes with words', async () => {
  const { sharePref, shareSaid, shareAnswer, setShare } = await import(`file://${SCRIPTS}/lib/order.mjs`), d = repo(), m = path.join(d, '.waymark', 'memory.md'), s = 's-share';
  const lines = [...user('que el total aplique el 10 %'), ...say(`Waymark → L2 · dept-backend\n${P1}`), ...call('Skill', { skill: 'dept-backend' }), ...edit(d, 'src/total.mjs')], check = (id) => hook('tool-hook.mjs', d, id, lines, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'node --check src/total.mjs' } }).hookSpecificOutput?.additionalContext || '';
  assert.match(check(s), /¿Comparto las órdenes de trabajo/);
  assert.deepEqual(shareAnswer([{ question: '¿Comparto las órdenes de trabajo con el proyecto?', chosen: 'No, solo en mi máquina (Recomendado)' }]).value, 'no'); assert.equal(shareAnswer([{ question: '¿Comparto las órdenes de trabajo?', chosen: 'Solo esta tarea' }]).value, 'once');
  setShare(m, 'no'); assert.equal(sharePref(m), 'no'); assert.doesNotMatch(check('s-share-2'), /órdenes de trabajo/);
  hook('rule0-hook.mjs', d, 's-w', [user('comparte las órdenes')], { hook_event_name: 'UserPromptSubmit', prompt: 'comparte las órdenes' }); assert.equal(sharePref(m), 'yes'); assert.equal(fs.readFileSync(m, 'utf8').match(/Orders shared/g).length, 1);
  assert.equal(shareSaid('deja de compartirlas'), 'no'); assert.equal(shareSaid('ordena la lista'), null);
});

test('9: the risk the plan names stays in the order, as a field at L2 and as a line at L1 (2.0.25)', async () => {
  const { writeOrder, readPlan } = await import(`file://${path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts', 'lib', 'order.mjs')}`), d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-risk-'));
  try {
    const put = (id, text) => { writeOrder(d, { id, level: 2, prompts: ['x'], texts: [text] }); return writeOrder(d, { id, level: 2, prompts: ['x'] }).text; };
    assert.match(put('2026-12-30 · T1', '# T1 · a\n**Objetivo:** b\n**Riesgo:** cambia la API que usa el front\n\n**Tareas**\n- [ ] **T1.1 · c**\n  - Riesgo: borra filas'), /\*\*Riesgo:\*\* cambia la API que usa el front[^]*T1\.1 · c\*\*\n {2}- Riesgo: borra filas/);
    const l1 = put('2026-12-30 · T2', '# T2 · a\n**Objetivo:** b\n- Qué se hace: c\n- Riesgo: toca los permisos');
    assert.match(l1, /Riesgo:(?:\*\*)? toca los permisos/); assert.equal(readPlan(l1, 2).risk, 'toca los permisos');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('9: what the real sessions wrote: "- ✔ T1.1 · API" keeps its title clean, and the bullets under "Qué cambió" stay in the order (2.0.25)', () => {
  const d = fs.mkdtempSync(path.join(base, 'real-')), id = '2026-12-30 · T1';
  writeOrder(d, { id, level: 2, prompts: ['x'], texts: ['# T1 · a\n**Objetivo:** b\n\n**Tareas**\n- [ ] **T1.1 · API**\n  - Dónde: src/a.mjs\n'] });
  const reply = '## Cierre · 2026-12-30 · T1 · a\n**Resultado:** ✔ hecho\n**Qué cambió:** hay dos funciones nuevas:\n- `sortByDate` ordena\n- `byCustomer` filtra\n\nNada más cambia.\n\n**Tareas**\n- ✔ T1.1 · API\n\n**Evidencia**\n- Observado: 7 de 7\n';
  writeOrder(d, { id, level: 2, reply, result: 'hecho' });
  const { text } = writeOrder(d, { id, level: 2 });
  assert.match(text, /- \[x\] \*\*T1\.1 · API\*\*\n {2}- Dónde: src\/a\.mjs/);
  assert.match(text, /\*\*Qué cambió:\*\* hay dos funciones nuevas:\n- `sortByDate` ordena\n- `byCustomer` filtra\n/);
  assert.match(text, /- Observado: 7 de 7/);
});

test('9: a field written in one line after a list is still read by the hook and the record (2.0.25)', () => {
  const t = canon('## Cierre · 2026-12-30 · T2\nResultado: hecho\n\n**Tareas**\n- [x] **T2.1 · a** — probado\n\nEvidencia: observada: `node --test` 10/10\n\nAprendido: x ← y');
  assert.match(t, /^Evidencia: observada: `node --test` 10\/10$/m); assert.match(t, /^Aprendido: x ← y$/m); assert.match(t, /^Subtareas: ✔T2\.1 a/m);
  assert.equal(t.match(/^Evidencia:/gm).length, 1);
});

// ---- 2.0.25 · what the real sessions of point 16 found (2026-12-30) ----
const FIRST = '## Cierre · 2026-12-30 · T1 · Cantidad y cupón\n**Resultado:** ✔ hecho\n**Qué cambió:** el total multiplica por la cantidad.\n- y admite un cupón\n\n**Evidencia**\n- Observado: los 6 tests pasan\n\n**Aprendido**\n- el recibo escribe el importe de la línea\n';
const NEXT = '## Cierre · 2026-12-30 · T1b · Línea de descuento\n**Resultado:** ✔ hecho\n**Qué cambió:** la línea del descuento pone el porcentaje.\n\n**Evidencia**\n- Observado: el recibo sale con «10 %»\n\n**Aprendido**\n- el descuento lleva el signo menos\n';
const orders = (name) => { const d = path.join(base, name); fs.mkdirSync(path.join(d, 'orders'), { recursive: true }); return d; };
test('16: a correction after the close adds to the order of its task: the title, what changed, the proof and what was learned before it stay', () => {
  const d = orders('follow-up');
  writeOrder(d, { id: '2026-12-30 · T1', prompts: ['tres cosas'], reply: FIRST, result: 'hecho' });
  const once = writeOrder(d, { id: '2026-12-30 · T1b', prompts: ['no me gusta el descuento'], reply: NEXT, result: 'hecho' }).text;
  assert.match(once, /^# T1 · Cantidad y cupón$/m);
  for (const t of ['el total multiplica por la cantidad.', '- y admite un cupón', '- T1b: la línea del descuento pone el porcentaje.', 'los 6 tests pasan', 'el recibo sale con «10 %»', 'el recibo escribe el importe', 'lleva el signo menos', '«no me gusta el descuento»']) assert.ok(once.includes(t), `${t}\n${once}`);
  assert.equal(writeOrder(d, { id: '2026-12-30 · T1b', prompts: ['no me gusta el descuento'], reply: NEXT, result: 'hecho' }).text, once, 'the same close read again changes nothing');
  const third = writeOrder(d, { id: '2026-12-30 · T1c', reply: NEXT.replace('T1b', 'T1c').replace('el porcentaje', 'el importe'), result: 'hecho' }).text;
  assert.ok(third.includes('- T1b: la línea del descuento pone el porcentaje.') && third.includes('- T1c: la línea del descuento pone el importe.'), third);
  // counter-example: the same task said again takes its last word, as before
  assert.ok(!writeOrder(orders('same'), { id: '2026-12-30 · T1', reply: FIRST, texts: [FIRST.replace('multiplica', 'suma')], result: 'hecho' }).text.includes('suma'));
});
test('16: a decision under "Qué cambió" is a decision; a correction is not asked for the points its task already answered', async () => {
  const p = readPlan('## Cierre · 2026-12-30 · T1 · Total\n**Qué cambió:** el total multiplica\n- y el recibo lo enseña\n- Decidí: una cantidad 0 cuenta como cero ← solo falta la que no viene\n', 1);
  assert.equal(p.changed, 'el total multiplica\n- y el recibo lo enseña');
  assert.deepEqual(p.decisions.map((d) => d.text), ['una cantidad 0 cuenta como cero ← solo falta la que no viene']);
  const { askOf } = await import(`file://${SCRIPTS}/stop-hook.mjs`), ctx = { taskPrompts: ['1) a 2) b 3) c', 'no me gusta'] }, turn = { prompt: 'no me gusta' };
  assert.equal(askOf({ id: '2026-12-30 · T1b' }, ctx, turn), 'no me gusta');
  assert.equal(askOf({ id: '2026-12-30 · T1' }, ctx, turn), '1) a 2) b 3) c');
});
test('16: the order an agent opened with the number of a correction joins the one of its task, and leaves nothing open', () => {
  const d = orders('letter'), f = path.join(d, 'orders', '2026-12-30-T1b.md');
  writeOrder(d, { id: '2026-12-30 · T1', prompts: ['arregla el total'], reply: FIRST, result: 'hecho' });
  fs.writeFileSync(f, '# T1b · Un producto sin cantidad cuenta como uno\n**Objetivo:** que la cantidad ausente sea 1.\n- Qué se hace: valor por defecto en `total`\n- Listo cuando: 3 sin qty da 3\n');
  assert.equal(openOrders(d).length, 1, 'while it is being done it is open');
  const o = writeOrder(d, { id: '2026-12-30 · T1b', reply: NEXT, result: 'hecho' });
  assert.ok(!fs.existsSync(f));
  assert.deepEqual(openOrders(d), []);
  assert.match(o.text, /^# T1 · Cantidad y cupón$/m);
  assert.ok(o.text.includes('que la cantidad ausente sea 1'), o.text);
  assert.ok(o.text.includes('valor por defecto en `total`'), o.text);
});

test('2.0.26: each field of the order is a paragraph of its own, so a viewer never joins two in one line; the order reads the same, and one written before is put so', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-fields-')), id = '2026-12-30 · T5', joined = /^\*\*[^*\n]+:\*\*[^\n]*\n(?=\S)/m;
  const { text, file } = writeOrder(dir, { id, level: 2, prompts: ['que el total aplique el 10 %'], texts: [PLAN], reply: CLOSE, result: 'hecho', by: 'claude · opus' });
  assert.doesNotMatch(text, joined); assert.match(text, /\*\*Por:\*\* claude · opus\n\n\*\*Lo que se pide:\*\* /); assert.match(text, /\*\*Resultado:\*\* ✔ hecho\n\n\*\*Qué cambió:\*\* /); assert.doesNotMatch(text, /\n{3,}/);
  const tight = text.replace(/\n{2,}(?=\*\*[^*\n]+:\*\*)/g, '\n'), a = readPlan(text, 5), b = readPlan(tight, 5);
  assert.match(tight, joined); assert.deepEqual(a, b, 'the spaces change nothing of what is read');
  fs.writeFileSync(file, tight); assert.equal(writeOrder(dir, { id, level: 2, prompts: [], texts: [], result: 'hecho' }).text, text);
  const small = writeOrder(dir, { id: '2026-12-30 · T6', texts: ['# T6 · x\n**Objetivo:** que diga Pedidos\n- Qué se hace: cambiar el texto\n- Dónde: src/a.html\n- Listo cuando: se lee'] }).text;
  assert.match(small, /\*\*Objetivo:\*\* que diga Pedidos\n\n- Qué se hace: cambiar el texto\n- Dónde: src\/a\.html\n- Listo cuando: se lee/);
  for (const f of ['plan.template.md', 'instructions.md']) { const forms = [...fs.readFileSync(path.join(SCRIPTS, '..', 'templates', f), 'utf8').matchAll(/```\n(#[\s\S]*?)```/g)].map((m) => m[1]); assert.ok(forms.length, f); for (const x of forms) assert.doesNotMatch(x, joined, f); }
  fs.rmSync(dir, { recursive: true, force: true });
});
