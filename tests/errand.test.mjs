// Waymark 2.0.25 · point 18 (docs/adr/0110): the errand. The user leaves and asks the work to go on: it goes on with no question, what cannot be undone is left prepared,
// and on their return the delivery is whole. Every phrase here is invented. Run: node --test tests/errand.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-errand-')), home = path.join(base, 'wm');
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { errandIn, irreversible, readErrand, startErrand, deliveryFile, deliveryGaps, finishDelivery } = await import(`file://${SCRIPTS}/lib/errand.mjs`);
const { openOrders } = await import(`file://${SCRIPTS}/lib/order.mjs`), { projectHome, readTaskRecords } = await import(`file://${SCRIPTS}/provenance.mjs`);

const DAY = new Date().toLocaleDateString('sv');
let n = 0, ids = 0;
const repo = () => {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, '.waymark', 'orders'), { recursive: true }); fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src/a.mjs'), 'export const a = 1;\n'); fs.writeFileSync(path.join(d, 'src/a.test.mjs'), "import './a.mjs';\n"); fs.writeFileSync(path.join(d, '.gitignore'), '.waymark/\n.env\n'); fs.writeFileSync(path.join(d, '.env'), 'X=1\n');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d }); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n'); fs.writeFileSync(path.join(d, '.waymark', 'README.md'), 'x');
  return d;
};
const now = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => [{ type: 'assistant', timestamp: now(), message: { content: [{ type: 'text', text }] } }], user = (content) => [{ type: 'user', uuid: `p${++ids}`, timestamp: now(), message: { role: 'user', content } }];
const run = (script, d, session, lines, extra, agent) => { const t = path.join(base, `${session}.jsonl`); fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n'); return JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, script), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, ...extra }), encoding: 'utf8' }).stdout || '{}'); };
const ask = (d, s, prompt, agent, before = []) => run('rule0-hook.mjs', d, s, [...before, ...user(prompt)], { hook_event_name: 'UserPromptSubmit', prompt }, agent);
const text = (o) => o.hookSpecificOutput?.additionalContext || '';
const bash = (d, s, command, said = 'voy a salir, termina todo') => run('tool-hook.mjs', d, s, [...user(said), ...say('Waymark → L2 · dept-backend\nDecidí: a ← b')], { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: `u${++ids}` }).hookSpecificOutput || {};

test('18: it is an errand when both are said, that they will not be there and that the work goes on, in any words', () => {
  for (const p of ['voy a salir 2 horas, trabaja en todo lo que te pedí', 'voy a bañarme, continúa y termina todo', 'me voy a dormir, mañana lo reviso', 'entro a una reunión, sigue con eso', 'salgo a comer, ve haciendo lo del filtro', 'te dejo trabajando', 'vuelvo a las 5, déjalo listo', 'agrega el filtro por marca y su prueba. me voy a cenar', "I'm going to bed, keep working on it", 'hazlo mientras duermo', 'no voy a estar, encárgate', 'me voy y haz push al terminar', 'termina todo, regreso en 1 hora']) assert.equal(errandIn(p), 'on', p);
  for (const p of ['me voy a dormir', 'voy a comer', 'vuelvo en 10 minutos']) assert.equal(errandIn(p), 'maybe', p);
  for (const p of ['me voy a dormir, no empieces todavía', 'me voy a dormir, mañana seguimos', 'voy a salir, déjalo así', 'me voy a comer, no hagas nada']) assert.equal(errandIn(p), 'hold', p);
});

test('18: the words of an app, a quote, what is pasted or said about the phrase itself start none', () => {
  for (const p of ['agrega un botón de salir', 'voy a salir de la sesión y no me redirige al login, arréglalo', 'me voy a la pestaña de turnos y no carga, arregla eso', 'cuando el usuario sale a comer el turno debe pausarse', 'si no estoy en ninguna conversación no debe mostrarlo', 'cuando te diga voy a salir entonces trabaja solo', 'mañana sale la versión, arregla el pie de página', 'el estado dice "me voy a comer" y no cambia, corrígelo', `arregla el aviso ${'del turno que cambia de estado '.repeat(15)} me voy a comer ${'y luego avanza el contador del turno '.repeat(15)}`]) assert.equal(errandIn(p), '', p.slice(0, 60));
});

test('18: the agent is told how to go on alone: one first reply, no question, no window, how it decides, what it leaves prepared and where the delivery goes; until the user writes', () => {
  const d = repo(), s = 'e-start', t = text(ask(d, s, 'agrega el filtro por marca con su prueba. voy a salir 2 horas, termina todo'));
  for (const re of [/errand/i, /[Rr]eply once/, /without waiting/, /never end the turn/, /por confirmar/, /Te espera/, /push/, new RegExp(`\\.waymark/orders/${DAY}-T1-entrega\\.md`), /delivery\.template\.md/, /2 horas/]) assert.match(t, re);
  assert.ok(readErrand(s)); assert.ok(t.length < 6500, `${t.length}`);
  const back = text(ask(d, s, 'ya volví, ¿qué hiciste?')); assert.match(back, /back[^]*what is finished[^]*what is not[^]*waits/i); assert.equal(readErrand(s), null);
  assert.doesNotMatch(text(ask(d, s, 'agrega otro filtro')), /errand/i);
  assert.match(text(ask(repo(), 'e-codex', 'voy a salir, termina todo', 'codex')), /errand/i, 'the same in every agent');
});

test('18: "me voy a dormir" alone is left to its sense, and "no empieces" starts nothing', () => {
  const d = repo();
  assert.match(text(ask(d, 'e-maybe', 'me voy a dormir')), /errand on/); assert.equal(readErrand('e-maybe'), null);
  const hold = text(ask(d, 'e-hold', 'me voy a dormir, no empieces todavía')); assert.match(hold, /change nothing/i); assert.doesNotMatch(hold, /making this list/, 'it is no list being made either'); assert.equal(readErrand('e-hold'), null);
  const W = (...a) => spawnSync(process.execPath, [path.join(SCRIPTS, 'waymark.mjs'), 'errand', ...a], { cwd: d, encoding: 'utf8', env: process.env }).stdout;
  ask(d, 'e-word', 'el turno del robot empieza ahora, hasta la vuelta'); assert.match(W('on'), /never end the turn/); assert.ok(readErrand('e-word'), 'the session with the newest open turn'); W('off'); assert.equal(readErrand('e-word'), null);
});

test('18: what cannot be undone or leaves the machine is set aside, and only that; the user\'s words in the errand allow it', () => {
  for (const c of ['git push', 'cd api && git push -u origin HEAD', 'gh pr create --fill', 'gh pr merge 3', 'npm publish', 'docker push x/y', 'vercel deploy --prod', 'kubectl apply -f k.yml', 'terraform apply -auto-approve', 'npx prisma migrate deploy', 'bundle exec rails db:migrate', 'psql "$DB" -c "DELETE FROM orders"', 'mysql -e "drop table x"', 'git reset --hard HEAD~1', 'git clean -fd', 'git branch -D vieja', 'rm -rf data', 'curl -X POST https://hooks.example.com/x -d "{}"', 'cd api && npx prisma migrate reset']) assert.ok(irreversible(c, 'voy a salir, termina todo'), c);
  for (const c of ['npm test', 'npm run build', 'git status', 'gh pr view 3', 'git commit -m "npm publish"', 'echo "rm -rf data"', 'rm -rf dist node_modules', 'psql -c "select 1"', 'curl http://localhost:3000/x -d "{}"', 'curl https://example.com/a.json', 'terraform plan', 'kubectl get pods', 'grep -rn "DROP TABLE" db', 'npx prisma generate', 'git reset HEAD a.mjs']) assert.equal(irreversible(c, 'voy a salir, termina todo'), '', c);
  assert.equal(irreversible('npx prisma migrate deploy', 'me voy; corre las migraciones y termina'), ''); assert.ok(irreversible('npx prisma migrate deploy', 'me voy; no corras las migraciones, termina lo demás'));
  assert.equal(irreversible('vercel deploy', 'despliega cuando acabes, me voy a dormir'), '');
  const d = repo(), s = 'e-hard'; ask(d, s, 'voy a salir, termina todo');
  for (const c of ['git push origin main', 'npm publish', 'cat .env']) { const r = bash(d, s, c); assert.equal(r.permissionDecision, 'deny', c); assert.match(r.permissionDecisionReason, /set aside[^]*go on with everything/, c); }
  assert.equal(bash(d, s, 'node --test src/a.test.mjs').permissionDecision, undefined);
  assert.equal(bash(d, 'e-here', 'npm publish', 'publica').permissionDecision, undefined, 'with the user in front nothing changes');
  const s2 = 'e-push', w = 'voy a salir, termina todo y haz push al terminar'; ask(d, s2, w); assert.equal(bash(d, s2, 'git push origin HEAD', w).permissionDecision, undefined);
});

test('18: a choice window with nobody in front does not hold the errand: it is answered to decide and go on; with the user there it opens', () => {
  const d = repo(), w = (s) => run('tool-hook.mjs', d, s, user('x'), { hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: '¿a o b?', options: [] }] } }).hookSpecificOutput || {};
  ask(d, 'e-win', 'me voy a comer, sigue');
  const r = w('e-win'); assert.equal(r.permissionDecision, 'deny'); assert.match(r.permissionDecisionReason, /recommend[^]*por confirmar/); assert.equal(readErrand('e-win').windows, 1);
  assert.equal(w('e-nobody').permissionDecision, undefined);
  const agents = JSON.parse(fs.readFileSync(path.join(SCRIPTS, 'agents', 'agents.json'), 'utf8')); assert.match(JSON.stringify(agents), /AskUserQuestion/, 'the hook hears of the window');
});

const DELIVERY = (t) => `# Entrega · ${t} · Filtro\nPedido: filtro\n\n## Lo que pediste, punto por punto\n- [x] filtro — hecho, src/a.mjs\n\n## Todo lo que cambió\n- antes a, ahora b\n\n## Decisiones que tomé por ti\n- url ← se comparte · por confirmar\n\n## Pruebas\n- a.test.mjs en verde\n\n## Cómo verificarlo tú\n- abre la lista\n\n## Te espera\n- push\n\n## Riesgos y lo que no pude comprobar\n- nada\n`;
test('18: the delivery has every part, the hook adds the time and the use, and it is no order of its own', () => {
  const dir = path.join(base, 'del'), id = `${DAY} · T3`, f = deliveryFile(dir, id); fs.mkdirSync(path.dirname(f), { recursive: true });
  assert.match(f, /-T3-entrega\.md$/); assert.equal(deliveryFile(dir, `${DAY} · T3b`), f);
  assert.ok(deliveryGaps(f).length >= 7, 'missing: every part');
  fs.writeFileSync(f, DELIVERY('T3').replace(/## Te espera\n- push\n\n/, '')); assert.deepEqual(deliveryGaps(f), ['Te espera']);
  fs.writeFileSync(f, DELIVERY('T3')); assert.deepEqual(deliveryGaps(f), []);
  const e = { at: Date.parse('2026-12-30T22:00:00'), said: 'x' };
  finishDelivery(dir, id, e, { tokens: 1234567, by: 'claude · sonnet' }, Date.parse('2026-12-30T23:30:00')); finishDelivery(dir, id, e, { tokens: 1234567, by: 'claude · sonnet' }, Date.parse('2026-12-30T23:40:00'));
  const t = fs.readFileSync(f, 'utf8'); assert.equal(t.match(/## Tiempo y consumo/g).length, 1); assert.match(t, /22:00[^]*23:40[^]*1 h 40 min[^]*1,23 M tokens[^]*claude · sonnet/);
  assert.deepEqual(openOrders(dir), []);
});

test('18: through the hooks: the close of an errand is recorded with its time and its windows, tells where the delivery is, or that it is missing', () => {
  const later = (o) => o.map((l) => ({ ...l, timestamp: new Date(Date.now() + 200 + ids++).toISOString() }));
  for (const has of [true, false]) {
    const d = repo(), s = `e-close-${has}`, w = 'agrega b. Es una L3. voy a salir, termina todo', C = `## Cierre · ${DAY} · T1 · B\n**Resultado:** ✔ hecho\n**Qué cambió:** b\n\n**Evidencia**\n- Observado: en verde\n\n**Aprendido**\n- b ← a`;
    ask(d, s, w); if (has) fs.writeFileSync(deliveryFile(path.join(d, '.waymark'), `${DAY} · T1`), DELIVERY('T1'));
    fs.appendFileSync(path.join(d, 'src/a.mjs'), 'export const b = 2;\n');
    const L = later([...user(w), ...say('Waymark → L3 · dept-backend · skills: ninguna'), { type: 'assistant', message: { content: [{ type: 'tool_use', id: `c${ids}`, name: 'Edit', input: { file_path: path.join(d, 'src/a.mjs'), old_string: 'a', new_string: 'b' } }] } }, ...say(C)]);
    const out = run('stop-hook.mjs', d, s, L, { hook_event_name: 'Stop', last_assistant_message: C }), r = readTaskRecords(projectHome(d)).at(-1);
    assert.equal(r.id, `${DAY} · T1`); assert.equal(typeof r.errand.minutes, 'number'); assert.equal(r.errand.windows, 0);
    assert.match(out.systemMessage, has ? /Entrega: \.waymark\/orders\/[^\n]*-entrega\.md/ : /Falta la entrega/); assert.ok(readErrand(s), 'it lasts until the user writes');
  }
});
