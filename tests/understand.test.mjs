// Waymark 2.0.25 · point 11 (docs/adr/0106): the ask, whole and point by point; a list that is still being made is not a start; what the user decides rules over a guide
// written before; what they say causes a failure is a guess and what they see is the evidence; and the corrections of each task are counted.
// Run: node --test tests/understand.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-understand-'));
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const load = (f) => import(`file://${SCRIPTS}/${f}`);
const A = await load('lib/ask.mjs');

const SIX = 'Mejora el carrito:\n1. aplica el cupón al total\n2. muestra el envío\n3. el recibo lista los productos\n4. avisa si no hay existencias\n5. guarda el carrito al salir\n\nTodo en español, y de paso quita el console.log del total.';

test('11: the ask is read point by point, also what hides after the list', () => {
  const p = A.pointsOf(SIX);
  assert.equal(p.items.length, 5); assert.equal(p.items[3], 'avisa si no hay existencias');
  assert.deepEqual(p.loose, ['y de paso quita el console.log del total']);
  assert.equal(A.pointsOf('Agrega: 1. el total 2. el cupón 3. el recibo').items.length, 3, 'numbered in one line');
  assert.deepEqual(A.pointsOf('corrige el total del recibo'), { items: [], loose: [] });
  assert.equal(A.pointsOf('Mira este error:\n```\n- uno\n- dos\n- tres\n```\n¿qué pasa?').items.length, 0, 'what is pasted as code is no ask');
});

test('11: from three points on the agent is told to number them all and answer each one at the close', () => {
  const l = A.askLine(SIX);
  assert.match(l, /5 points/); assert.match(l, /y de paso quita el console\.log/); assert.match(l, /Lo que pediste/); assert.match(l, /✔ 1 ·/);
  assert.equal(A.askLine('Agrega el total y el cupón'), '', 'a small ask pays nothing');
  assert.ok(A.askLine(Array.from({ length: 30 }, (_, i) => `${i + 1}. ${'algo largo '.repeat(30)}`).join('\n')).length < 1200, 'and a long one a little');
});

test('11: an ask written as prose, the way people talk, is numbered by the agent; a long story with one ask is not', () => {
  const prose = 'mira necesito que el recibo muestre el descuento y tambien que el total salga en negro, otra cosa el boton de pagar debe ser mas ancho, y aparte quiero que avise cuando no hay existencias porque el cliente se queja';
  const l = A.askLine(prose);
  assert.match(l, /prose/); assert.match(l, /Lo que pediste/); assert.match(l, /number/i);
  assert.equal(A.askLine('mira ayer estuve viendo la pantalla del recibo con el cliente y me decia que le gusta mucho como quedo todo, que la usa cada dia, y la verdad se ve bien; solo cambia el color del titulo cuando puedas'), '');
});

test('11: the close answers under "Lo que pediste", a line each; the one left out is named', async () => {
  const { pedidoAnswers, unanswered } = await load('provenance/derive.mjs');
  const close = (n) => `## Cierre · 2026-12-30 · T1 · x\n**Resultado:** ✔ hecho\n**Lo que pediste**\n${Array.from({ length: n }, (_, i) => `- ${i === 1 ? '✘' : '✔'} ${i + 1} · punto ${i + 1} — la prueba ${i + 1}`).join('\n')}\n\n**Aprendido**\n- ✔ 9 cosas\n`;
  assert.deepEqual(pedidoAnswers(close(3)).map((a) => [a.n, a.ok]), [[1, true], [2, false], [3, true]]);
  assert.match(pedidoAnswers(close(3))[0].note, /la prueba 1/);
  assert.deepEqual(pedidoAnswers('## Cierre · x\nPedido: ✔1 bien · ✘2 no se pudo').map((a) => a.n), [1, 2], 'the older form is still read');
  assert.deepEqual(unanswered(A.pointsOf(SIX).items, pedidoAnswers(close(4))), ['5) guarda el carrito al salir']);
  assert.deepEqual(unanswered([], []), []);
});

test('11: while the user gathers ideas the list is not closed; it ends when they say it is whole', () => {
  const s = 'g1', at = (p) => A.gatherLine(p, s);
  assert.match(at('vamos a ir juntando ideas para la próxima versión, primero: exportar a PDF'), /qué más agregamos/i);
  const more = at('agrega también que se pueda imprimir');
  assert.match(more, /qué más agregamos/i); assert.match(more, /never say it can start/i);
  assert.match(at('sí'), /only for that point/);
  assert.equal(at('eso es todo, ya puedes empezar'), ''); assert.equal(at('agrega un botón al menú'), '', 'and it is over');
  assert.equal(A.gatherLine('agrega un buscador al catálogo', 'g2'), '', 'a clear task is just done');
  for (const [i, t] of ['otro punto es que avise por correo', 'esperate, faltan agregar mas puntos', 'agreguemos eso al plan'].entries()) assert.match(A.gatherLine(t, `g9${i}`), /qué más agregamos/i, t);
  A.gatherLine('no empieces todavía, primero armemos la lista', 'g3'); assert.match(A.gatherLine('y que avise por correo', 'g3'), /qué más agregamos/i);
  assert.match(A.gatherLine('no, todavía no empieces', 'g3'), /qué más agregamos/i, 'a no is no start');
});

test('11: what the user decides rules over what was written before; what they blame is a guess', () => {
  assert.match(A.decidesLine('no quiero llevar la firma a develop'), /rules over/); assert.match(A.decidesLine('mejor usa pnpm en vez de npm'), /correct (?:it|that document)/i);
  assert.equal(A.decidesLine('agrega un botón'), '');
  assert.match(A.guessLine('el total sale mal, creo que es por la caché'), /guess/); assert.match(A.guessLine('no carga la lista, seguro que es el websocket'), /reproduce/);
  assert.equal(A.guessLine('creo que el botón debería ser verde'), '', 'a taste is no cause'); assert.equal(A.guessLine('la fila sale mal, debe ser mas ancha'), '', 'nor what it should be');
});

test('11: corrections are counted by task, with the ones that came as a follow-up; an addition and a thanks are not one', () => {
  for (const t of ['no es eso', 'te faltó el envío', 'sigue sin funcionar', 'eso está mal, era el neto', 'así no me gusta', 'otra vez el mismo error', 'te dije que solo una', 'arreglaste solo la primera', 'no funciona', 'está mal, se ven rotos los acentos', 'no, están mal los totales', "that's not what I asked"]) assert.ok(A.isCorrection(t), t);
  for (const t of ['gracias, quedó bien', 'agrega también el IVA', '¿qué falta?', 'sigue con el siguiente', 'no hace falta, así está bien', 'corrige el total del recibo', 'termina lo que falto']) assert.ok(!A.isCorrection(t), t);
  const r = (id, ...prompts) => ({ id, prompt: prompts[0], prompts, level: 2 });
  const c = A.correctionsBy([r('2026-12-30 · T1', 'haz x', 'no es eso', 'agrega y'), r('2026-12-30 · T1b', 'te faltó el envío'), r('2026-12-30 · T2', 'haz z')]);
  assert.deepEqual([c.tasks, c.corrections, c.clean], [2, 2, 1]);
  assert.equal(A.correctionsBy([r('2026-12-30 · T1', 'haz x'), r('2026-12-30 · T1b', 'haz x', 'no es eso'), r('2026-12-30 · T1c', 'haz x', 'no es eso', 'listo')]).corrections, 1, 'a follow-up carries the messages before it: each is counted once');
});

test('11: the hooks: the ask is kept whole, the order too, and the notice names the point nobody answered', () => {
  const d = fs.mkdtempSync(path.join(home, 'repo-')), g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d });
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n'); fs.writeFileSync(path.join(d, 'a.mjs'), 'a\n'); fs.writeFileSync(path.join(d, '.gitignore'), '.waymark/\n'); g('init', '-q'); g('add', '.'); g('commit', '-qm', 'uno');
  const ask = `${SIX}\n${'Contexto largo del pedido. '.repeat(60)}FIN-DEL-PEDIDO`, tr = path.join(home, 'u.jsonl');
  const hook = (f, extra) => JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, f)], { input: JSON.stringify({ session_id: 'u1', cwd: d, transcript_path: tr, ...extra }), encoding: 'utf8', env: { ...process.env, WAYMARK_ENGRAM: '', WAYMARK_NO_REFRESH: '1' } }).stdout || '{}');
  fs.writeFileSync(tr, '');
  assert.match(hook('rule0-hook.mjs', { hook_event_name: 'UserPromptSubmit', prompt: ask }).hookSpecificOutput.additionalContext, /5 points[^]*Lo que pediste/);
  const at = new Date().toISOString(); // after the prompt hook marked the task's start: a slow machine must not leave the ask out of it
  const reply = `## Cierre · ${new Date().toLocaleDateString('sv')} · T1` + ' · Carrito\n**Resultado:** ✔ hecho\n**Qué cambió:** el carrito\n**Lo que pediste**\n- ✔ 1 · cupón — prueba\n- ✔ 2 · envío — prueba\n- ✔ 3 · recibo — prueba\n- ✔ 4 · existencias — prueba\n**Evidencia**\n- Observado: a.mjs\n**Aprendido**\n- x ← y';
  fs.appendFileSync(path.join(d, 'a.mjs'), 'b\n');
  const lines = [{ type: 'user', uuid: 'p', timestamp: at, message: { role: 'user', content: ask } }, { type: 'assistant', timestamp: at, message: { id: 'm', content: [{ type: 'text', text: 'Waymark → L1 · dept-backend · skills: ninguna' }, { type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: path.join(d, 'a.mjs'), old_string: 'a', new_string: 'b' } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e', content: 'ok' }] } }, { type: 'assistant', timestamp: at, message: { id: 'm2', content: [{ type: 'text', text: reply }] } }];
  fs.writeFileSync(tr, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const out = hook('stop-hook.mjs', { hook_event_name: 'Stop', last_assistant_message: reply });
  assert.match(out.systemMessage, /sin responder[^\n]*5\) guarda el carrito al salir/i); assert.equal(out.decision, undefined);
  const rec = JSON.parse(fs.readFileSync(path.join(d, '.waymark', 'provenance.jsonl'), 'utf8').trim().split('\n').pop());
  assert.match(rec.prompt, /FIN-DEL-PEDIDO$/);
  const order = fs.readdirSync(path.join(d, '.waymark', 'orders'))[0]; assert.match(fs.readFileSync(path.join(d, '.waymark', 'orders', order), 'utf8'), /FIN-DEL-PEDIDO/);
});
