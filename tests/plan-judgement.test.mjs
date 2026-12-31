// Waymark 2.0.24 · part 2 (docs/adr/0086): the level from the risk, the plan by level, the judgement before the code and answered at the end, one pass of the eyes
// and fewer responses. Run: node --test tests/plan-judgement.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills'), SCRIPTS = path.join(SKILLS, 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-pj-')), temps = [home];
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = home; process.env.WAYMARK_AGENTS_HOME = home;
delete process.env.WAYMARK_REVIEW_MODE;
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const load = (f) => import(`file://${SCRIPTS}/${f}`);
const S = await load('stop-hook.mjs'), T = await load('transcript.mjs'), R0 = await load('rule0-hook.mjs'), H = await load('tool-hook.mjs'), Plan = await load('lib/plan.mjs'), P = await load('provenance.mjs');
const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), 'utf8');

let n = 0;
const ID = '2026-12-29 · T1', DIR = '/work/web';
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input, out = 'ok', failed = false) => { const id = `t${++n}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: failed }] } }]; };
const skill = (s) => call('Skill', { skill: s }), lines = (k) => Array.from({ length: k }, (_, i) => `const v${i} = ${i};`).join('\n');
const edit = (f = 'src/orders.ts', k = 1) => call('Edit', { file_path: `${DIR}/${f}`, old_string: 'x', new_string: lines(k) });
const route = (l) => say(`Waymark → ${l} · dept-backend · skills: judgement`), judge = () => call('Agent', { prompt: 'juez' });
const cierre = (extra = '') => `## Cierre · ${ID}\nResultado: hecho\n${extra}Evidencia: inferida de x (check: y)\nAprendido: x ← y`;
function close(steps, reply = cierre(), ctx = {}) {
  const turn = T.currentTurn([{ type: 'user', uuid: `p${++n}`, message: { role: 'user', content: 'mejora los pedidos' } }, ...steps.flat()]);
  return S.cierreGaps(turn, reply, turn.tools, [turn.prompt], { cwd: DIR, root: DIR, repoOf: () => DIR, gitChanged: [], ids: { next: ID, known: new Set() }, decisions: [], agent: 'claude', ...ctx });
}
const step = (g, id) => g.steps.find((s) => s.id === id);
const PLAN = 'Subtareas: T1.1 índice · T1.2 consulta\nJuicio: J1 la consulta usa el índice · J2 la respuesta tiene la misma forma';

test('level: an L1 of several files with a small diff stays L1; a critical path is written down with why, a size never, and the level stays the one it said (2.0.25)', () => {
  const l1 = (...x) => close([route('L1'), skill('dept-backend'), ...x]);
  const small = l1(...['a', 'b', 'c', 'd'].map((f) => edit(`src/${f}.ts`, 5)));
  assert.equal(small.level, 1); assert.equal(small.observed.raised, undefined);
  const hot = l1(edit('db/migrate/001_orders.ts'));
  assert.equal(hot.level, 1); assert.match(hot.observed.raised, /critical path 001_orders\.ts/); assert.ok(hot.findings.some((f) => /risk of an L2/.test(f)));
  assert.equal(l1(edit('src/a.ts', 140)).observed.raised, undefined, 'lines are no risk');
  assert.equal(l1(...'abcde'.split('').map((f) => edit(`src/${f}.ts`))).observed.raised, undefined, 'files are no risk');
});

test('level: tests and docs are no risk, a refused edit changed nothing, and a declared L2 or L3 is never lowered', () => {
  const l1 = (...x) => close([route('L1'), skill('dept-backend'), ...x]).level;
  assert.equal(l1(edit('src/a.ts', 5), edit('src/a.spec.ts', 200), edit('README.md', 300)), 1);
  assert.equal(l1(edit(), call('Edit', { file_path: `${DIR}/src/b.ts`, old_string: 'x', new_string: lines(200) }, 'denied', true)), 1);
  assert.equal(close([route('L2'), edit()]).level, 2); assert.equal(close([route('L3'), edit()]).level, 3);
  assert.equal(close([say('Waymark → Q · dept-backend'), edit()]).level, 1, 'a question that changed files is the smallest task');
  assert.equal(close([route('L1'), edit()], cierre(), { taskLevel: 2 }).level, 2, 'the level the task reached before');
});

test('the prompt line names the level by what is asked: files do not raise it, several numbered steps do, a refactor is L3', () => {
  assert.match(R0.changeLine('agrega el campo en src/a.ts, src/b.ts y src/c.ts'), /route it as L1/);
  assert.match(R0.changeLine('agrega lo siguiente:\n1. un filtro\n2. la paginación\n3. el total'), /route it as L2/);
  assert.match(R0.changeLine('Agrega a la tienda: 1. la cantidad 2. un cupón 3. el descuento en el recibo'), /route it as L2/, 'numbered in one line');
  assert.match(R0.changeLine('cambia el margen a 1.5 y usa la versión 2. Nada más'), /route it as L1/);
  assert.match(R0.changeLine('refactoriza el módulo de pagos'), /route it as L3/);
});

test('pointsOf reads each point with its state and evidence, and no other J', () => {
  assert.deepEqual(Plan.pointsOf('Juicio: J1 ✔ a.spec:12 · J2 ✘ src/x.ts:40\n- ✔ J3: corrido · con dos partes\n| J4 sin responder').map((p) => [p.id, p.state, p.text]),
    [['J1', 'done', 'a.spec:12'], ['J2', 'failed', 'src/x.ts:40'], ['J3', 'done', 'corrido · con dos partes'], ['J4', 'open', 'sin responder']]);
  assert.deepEqual(Plan.pointsOf('Juicio: J1 ✔ a.ts:1, b.ts:2, J2 ✔ c.ts:3; ✘ J3 d.ts:4').map((p) => [p.id, p.text]), [['J1', 'a.ts:1, b.ts:2'], ['J2', 'c.ts:3'], ['J3', 'd.ts:4']], 'a comma before another point ends one');
  assert.deepEqual(Plan.pointsOf('el J1 de ayer; JSON, J2EE'), []);
});

test('testigo Juicio: ✔ when a judge ran before the first code change and every point is answered; the record keeps the points', () => {
  const g = close([route('L2'), say(PLAN), skill('judgement'), judge(), edit()], cierre('Juicio: J1 ✔ EXPLAIN en orders.spec:12 · J2 ✘ src/orders.ts:40\n'));
  assert.equal(step(g, 'judgement').pass, true);
  assert.equal(g.observed.judgement.judges, 1);
  assert.deepEqual(g.observed.judgement.points.map((p) => [p.id, p.state, p.text]), [['J1', 'done', 'la consulta usa el índice'], ['J2', 'failed', 'la respuesta tiene la misma forma']]);
  assert.match(g.observed.judgement.points[0].evidence, /orders\.spec:12/);
  assert.ok(g.findings.some((f) => /J2 .*✘/.test(f)), 'a point left ✘ is said');
});

test('testigo Juicio: ⚠, never a failure, when it did not run, ran late, launched no judge, left no point or a point is unanswered', () => {
  const ok = cierre('Juicio: J1 ✔ visto en a:1 · J2 ✔ visto en b:1\n'), why = (steps, r = ok, ctx) => { const s = step(close([route('L2'), ...steps], r, ctx), 'judgement'); assert.equal(s.pass, false); assert.equal(s.unfinished, true); return s.why.join(' '); };
  assert.match(why([say(PLAN), edit()]), /no judgement/);
  assert.match(why([say(PLAN), edit(), skill('judgement'), judge()]), /after the first code change/);
  assert.match(why([say(PLAN), skill('judgement'), edit()]), /launched no judge/);
  assert.match(why([say('Subtareas: T1.1 a · T1.2 b\nRiesgo: cambia la respuesta que usa el front'), skill('judgement'), judge(), edit()], cierre()), /no checkable point/);
  assert.match(why([say(PLAN), skill('judgement'), judge(), edit()], cierre('Juicio: J1 ✔ visto en a:1 · J2 ✔\n')), /J2/, 'a mark with no evidence answers nothing');
});

test('testigo Juicio: a stated skip is a decision and leaves no mark (2.0.25); an agent without sub-agents passes with the skill; no plan, an L1 or a task left open owes none', () => {
  const skipped = step(close([route('L2'), say('Subtareas: T1.1 a · T1.2 b\nJuicio: omitido (un solo camino)'), edit()]), 'judgement');
  assert.equal(skipped.applies, false);
  assert.equal(step(close([route('L2'), say(PLAN), skill('judgement'), edit()], cierre('Juicio: J1 ✔ visto en a:1 · J2 ✔ visto en b:1\n'), { agent: 'codex' }), 'judgement').pass, true);
  assert.match(step(close([route('L2'), say(`${PLAN}\nJuicio: no hace falta otro índice`), edit()]), 'judgement').why.join(' '), /no judgement/, 'a sentence that starts with no is no skip');
  assert.equal(step(close([route('L2'), edit()]), 'judgement').applies, false);
  assert.equal(step(close([route('L1'), say(PLAN), edit()]), 'judgement').applies, false);
  assert.equal(step(close([route('L2'), say(PLAN), edit()], cierre().replace('hecho', 'bloqueado (x)')), 'judgement').applies, false);
});

test('the points of a plan file count too, and the ones of an earlier turn of the task', () => {
  const file = `${DIR}/.waymark/plans/2026-12-29-T1.md`, all = cierre('Juicio: J1 ✔ visto en a:1\n');
  const g = close([route('L3'), call('Write', { file_path: file, content: '## Juicio\n- J1 el índice existe\n' }), skill('judgement'), judge(), judge(), edit()], all);
  assert.equal(step(g, 'judgement').pass, true); assert.equal(g.observed.judgement.plan, 'file'); assert.equal(g.observed.judgement.judges, 2);
  assert.ok(!g.findings.some((f) => /one judge/.test(f)));
  const l3 = (plan) => close([route('L3'), say(plan), skill('judgement'), judge(), edit()], all).findings.some((f) => /one judge/.test(f));
  assert.equal(l3(`${PLAN}\nRiesgo: borra las filas viejas sin copia`), true, 'an L3 with a risk asks for two'); assert.equal(l3(PLAN), false, 'with only a decision, one is enough');
  assert.match(step(close([route('L2'), skill('judgement'), judge(), edit()], cierre(), { taskTexts: [PLAN] }), 'judgement').why.join(' '), /J1, J2/);
});

test('review: a command that writes no code before the judgement does not make it late, and an L1 on a critical path owes none', () => {
  const ok = cierre('Juicio: J1 ✔ visto en a:1 · J2 ✔ visto en b:1\n'), sh = (command) => call('Bash', { command });
  assert.equal(step(close([route('L2'), say(PLAN), sh('mkdir -p src/orders'), sh('pnpm install'), skill('judgement'), judge(), edit()], ok), 'judgement').pass, true);
  assert.match(step(close([route('L2'), say(PLAN), sh('echo "x" > src/orders.ts'), skill('judgement'), judge(), edit()], ok), 'judgement').why.join(' '), /after the first code change/, 'counter-example');
  assert.equal(step(close([route('L1'), say(PLAN), edit('db/migrate/001.ts')], ok), 'judgement').applies, false);
});

test('a session that takes up a plan file reads its points from it and needs no second judgement; one that never read it does', () => {
  const { d, home: h } = project(), f = path.join(h.dir, 'plans', '2026-12-29-T1.md'), ctx = { root: d };
  fs.writeFileSync(f, '# Plan\n\n## Juicio\n- J1 el índice existe\n');
  const done = cierre('Juicio: J1 ✔ visto en a:1\n'), taken = close([route('L3'), call('Read', { file_path: f }), edit()], done, ctx);
  assert.equal(step(taken, 'judgement').pass, true); assert.equal(taken.observed.judgement.earlier, true);
  assert.equal(step(close([route('L3'), call('Bash', { command: `cat "${f}"` }), edit()], done, { ...ctx, agent: 'codex' }), 'judgement').pass, true, 'an agent that reads through the shell');
  assert.match(step(close([route('L3'), call('Read', { file_path: f }), edit()], cierre(), ctx), 'judgement').why.join(' '), /J1/);
  assert.match(step(close([route('L3'), edit(), call('Read', { file_path: f })], done, ctx), 'judgement').why.join(' '), /no judgement/);
});

function project() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-pj-')); temps.push(d);
  spawnSync('git', ['init', '-q'], { cwd: d });
  fs.mkdirSync(path.join(d, '.waymark', 'plans'), { recursive: true });
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# Project: p\n\n## Work in progress\n');
  const plan = (id, next = '▶ T1.2 la consulta') => { const f = path.join(d, '.waymark', 'plans', `${id}.md`); fs.writeFileSync(f, `# Plan · ${id}\n\n## Avance\n✔ T1.1 el índice\n${next}\n`); return f; };
  return { d, plan, home: P.projectHome(d) };
}

test('an open plan is named by tasks.md, W tasks and the session card with its next step, whatever its age (2.0.25)', async () => {
  const { d, plan, home: h } = project(), W = await load('waymark.mjs');
  assert.doesNotMatch(P.tasksMarkdown(h) + W.tasks(d), /orders\//, 'counter-example: no plan, nothing said');
  const f = plan('2026-12-29-T1');
  assert.deepEqual(Plan.openPlans(h.dir).map((p) => [p.id, p.next]), [['2026-12-29 · T1', 'T1.2 · la consulta']]);
  for (const text of [P.tasksMarkdown(h), W.tasks(d)]) assert.match(text, /\.waymark\/orders\/2026-12-29-T1\.md.*T1\.2 · la consulta/);
  const card = spawnSync(process.execPath, [path.join(SCRIPTS, 'session-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: d, session_id: 's' }), encoding: 'utf8', env: { ...process.env } }).stdout;
  assert.match(card, /orders\/2026-12-29-T1\.md/);
  assert.ok(!fs.existsSync(f), 'taken in by the orders'); const o = path.join(h.dir, 'orders', '2026-12-29-T1.md');
  fs.utimesSync(o, new Date(Date.now() - 40 * 86400000), new Date(Date.now() - 40 * 86400000));
  assert.equal(Plan.openPlans(h.dir).length, 1, 'forty days later it is still there, with its date');
});

test('a task the user confirms as done closes its order, which stays; the order of another task stays open (2.0.25)', () => {
  const { home: h, plan } = project(); plan('2026-12-29-T1'); plan('2026-12-29-T2'); Plan.openPlans(h.dir);
  P.confirmTasks(h, ['2026-12-29 · T1b'], { always: true });
  assert.deepEqual(Plan.openPlans(h.dir).map((p) => p.id), ['2026-12-29 · T2']); assert.match(fs.readFileSync(path.join(h.dir, 'orders', '2026-12-29-T1.md'), 'utf8'), /confirmado por ti/);
});

test('the close of the real hook records the judgement and keeps the order, closed', () => {
  const { d, plan } = project(), day = new Date().toLocaleDateString('sv'), f = plan(`${day}-T1`), t = path.join(home, 'close.jsonl');
  const real = [{ type: 'user', uuid: 'p', message: { role: 'user', content: 'mejora los pedidos' } }, route('L2'), say(PLAN), ...call('Edit', { file_path: f, old_string: 'a', new_string: 'b' }), ...skill('dept-backend'), ...skill('judgement'), ...judge(), ...call('Edit', { file_path: path.join(d, 'src', 'a.ts'), old_string: 'a', new_string: 'b' })];
  fs.writeFileSync(t, real.map((l) => JSON.stringify(l)).join('\n') + '\n');
  spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: 'pj', last_assistant_message: cierre('Subtareas: ✔T1.1 índice · ✔T1.2 consulta\nJuicio: J1 ✔ visto en a:1 · J2 ✔ visto en b:1\n').replace(ID, `${day} · T1`) }), encoding: 'utf8', env: { ...process.env } });
  const rec = P.readLog(d).find((r) => r.id);
  assert.equal(rec.evaluation.steps.Juicio, true); assert.equal(rec.observed.judgement.points.length, 2);
  assert.ok(!fs.existsSync(f)); assert.match(fs.readFileSync(path.join(d, '.waymark', 'orders', `${day}-T1.md`), 'utf8'), /✔ hecho[^]*✔ \*\*J1\*\*/);
});

test('a large session is told before an L2 or L3 plan starts, with the plan saved first; a small ask at the same size is not', () => {
  const { d } = project(), claude = { out: {} }, told = (prompt, context, s) => R0.brake({ cwd: d, session_id: s, prompt }, claude, { context }, path.join(home, `b-${s}.json`));
  assert.match(told('refactoriza el módulo de pagos', 220000, 'a').line, /\.waymark\/orders\//);
  assert.equal(told('refactoriza el módulo de pagos', 220000, 'a'), null, 'once');
  assert.equal(told('corrige el typo en README.md', 220000, 'b'), null);
  assert.doesNotMatch(told('corrige el typo en README.md', 320000, 'c').line, /orders/);
  assert.equal(told('refactoriza el módulo de pagos', 130000, 'd'), null, 'there is room for what an L3 adds');
});

test('the way of working handed at the first change asks for few and full responses and one pass of the eyes', () => {
  for (const l of [1, 2, 3]) assert.match(H.owedAtClose(['src/a.ts'], l), /in one response/);
  const l2 = H.owedAtClose(['src/a.component.ts'], 2);
  assert.match(l2, /Encontrado/); assert.match(l2, /J1/); assert.match(l2, /one pass/); assert.doesNotMatch(l2, /every big step/);
  assert.doesNotMatch(H.owedAtClose(['src/a.ts'], 1), /J1|Encontrado/, 'an L1 has no plan to answer');
});

test('several specs of a task written together are proven red by one run', () => {
  const spec = (f) => call('Write', { file_path: `${DIR}/src/${f}.spec.ts`, content: "it('a', () => {})" }), run = (out, bad) => call('Bash', { command: 'npx vitest run src/a.spec.ts src/b.spec.ts' }, out, bad);
  const red = (...x) => close([route('L2'), ...x]).observed.tests;
  assert.equal(red(spec('a'), spec('b'), run('2 failed', true), edit('src/a.ts'), edit('src/b.ts'), run('2 passed')).red, true);
  assert.equal(red(spec('a'), spec('b'), edit('src/a.ts'), run('2 passed')).red, false, 'counter-example: only seen green');
});

test('the texts say it once each: levels, plan template, judges by level, the review that answers, tests in three steps, one pass', () => {
  const block = read('waymark', 'templates', 'instructions.md'), l2 = read('waymark', 'references', 'protocol', 'l2.md'), l3 = read('waymark', 'references', 'protocol', 'l3.md'), tpl = read('waymark', 'templates', 'plan.template.md');
  for (const text of [block, read('waymark', 'SKILL.md')]) assert.doesNotMatch(text, />\s?2 files|1–2 (?:known )?files/);
  assert.match(block, /orders\/<YYYY-MM-DD>-T<n>\.md[^]*in the form the hook hands[^]*plan\.template\.md/); assert.match(tpl, /An L1: `# T<n> · <title>`, `\*\*Objetivo:\*\*[^\n]*Listo cuando:/);
  const parts = ['Lo que se pide:', 'Objetivo:', 'No cambia:', 'Se cumple cuando:', 'T<n>.1 ·', 'Encontrado', 'Documentación', 'Decisiones', 'Lo que revisó el juez'].map((x) => tpl.indexOf(`**${x}`));
  assert.ok(parts.every((x, i) => x > (parts[i - 1] ?? 0)), 'its parts, in order');
  assert.match(l2, /plan\.template\.md/); assert.match(l3, /\.waymark\/orders\//);
  assert.match(read('judgement', 'SKILL.md'), /third only when/i); assert.match(read('dept-review', 'procedures.md'), /J1 ✔/);
  assert.match(read('dept-qa', 'procedures.md'), /RED[^]*GREEN[^]*REFACTOR/);
  assert.match(read('browser-verify', 'modes', 'eyes.md'), /one script/);
  const claim = JSON.parse(read('waymark', 'routine.json')).testigos.find((t) => t.id === 'judgement');
  assert.equal(claim.enforce, 'record');
});

// ---------- 2.0.25 · point 9 (docs/adr/0101): a judge and a review come out for a risk that can be named, never for a size or a level ----------
const SUBS = 'Subtareas: T1.1 a · T1.2 b', RISK = 'Riesgo: cambia la respuesta de la API que usa el front';

test('9: a plan with no named risk owes no judge and no review, at L2 and at L3, whatever its size', () => {
  for (const l of ['L2', 'L3']) for (const plan of [SUBS, `${SUBS}\n**Riesgo:** ninguno ← lo cubren las pruebas`, `${SUBS}\n- Riesgo: bajo`, `${SUBS}\nRiesgo: alto`, `${SUBS}\nRiesgo: <cuál, para quién>`]) {
    const g = close([route(l), say(plan), ...'abcdef'.split('').map((f) => edit(`src/${f}.ts`, 60))]);
    assert.equal(step(g, 'judgement').applies, false, `${l} ${plan}`); assert.equal(step(g, 'review').applies, false, `${l} ${plan}`);
  }
});

test('9: a named risk owes its judge at every level and the review at L2 and L3; it is ⚠ when missing, never a failure', () => {
  for (const [l, review] of [['L1', false], ['L2', true], ['L3', true]]) {
    const g = close([route(l), say(`${SUBS}\n${RISK}`), edit()]), s = step(g, 'judgement');
    assert.equal(s.applies, true, l); assert.equal(s.pass, false); assert.equal(s.unfinished, true); assert.match(s.why.join(' '), /cambia la respuesta de la API/);
    assert.equal(step(g, 'review').applies, review, l);
  }
  const ok = close([route('L1'), say(`${SUBS}\n- ${RISK}\nJuicio: J1 conserva los campos`), skill('judgement'), judge(), edit()], cierre('Juicio: J1 ✔ visto en a:1\n'));
  assert.equal(step(ok, 'judgement').pass, true); assert.match(ok.observed.judgement.risk, /cambia la respuesta/);
  assert.equal(step(close([route('L2'), say(`${SUBS}\n${RISK}`), say('**Riesgo:** ninguno ← el campo no lo lee nadie'), edit()]), 'judgement').applies, false, 'the last word counts');
  assert.match(Plan.riskOf('Riesgo: alto, borra las filas sin copia'), /borra las filas/); assert.equal(Plan.riskOf('Riesgo: bajo, lo cubren las pruebas'), ''); assert.equal(Plan.riskOf('**Riesgo:** ninguno grave ← el texto del recibo cambia, es lo pedido'), '');
  const late = close([route('L2'), call('Write', { file_path: `${DIR}/.waymark/orders/2026-12-29-T1.md`, content: '# T1 · x\n**Riesgo:** ninguno ← solo texto\n' }), say('Riesgo: cierra las sesiones abiertas'), edit()]);
  assert.match(late.observed.judgement.risk, /cierra las sesiones/, 'named in the chat after the plan was written');
  const file = `${DIR}/.waymark/orders/2026-12-29-T1.md`, write = (r) => call('Write', { file_path: file, content: `# T1 · x\n**Riesgo:** ${r}\n` }), after = (r) => step(close([route('L2'), write(r), edit('src/auth/a.ts'), say('Riesgo: cierra las sesiones abiertas\nJuicio: J1 conserva la sesión'), skill('judgement'), judge()], cierre('Juicio: J1 ✔ visto en a:1\n')), 'judgement');
  assert.equal(after('ninguno ← solo texto').pass, true, 'a risk found while building is judged when it is found'); assert.match(after('cierra las sesiones abiertas').why.join(' '), /after the first code change/, 'one the plan knew is not');
  assert.match(Plan.riskOf('Riesgo: no se puede deshacer el borrado'), /no se puede deshacer/, 'a risk that starts with no');
  assert.equal(step(close([route('L2'), say(SUBS), edit('db/migrate/001.ts')]), 'review').applies, true, 'a critical path is a risk with its name');
});

test('9: the risk of the plan file counts, and what the hook says at the first change asks for no judge by level', () => {
  const file = `${DIR}/.waymark/orders/2026-12-29-T1.md`;
  const g = close([route('L2'), call('Write', { file_path: file, content: `# T1 · x\n**${RISK.replace(':', ':**')}\n\n**Tareas**\n- [ ] **T1.1 · a**\n` }), edit()]);
  assert.match(g.observed.judgement.risk, /cambia la respuesta/); assert.equal(step(g, 'judgement').applies, true);
  for (const l of [2, 3]) assert.match(H.owedAtClose(['src/a.ts'], l), /only for a risk you can name/);
  assert.match(H.owedAtClose(['src/a.ts'], 1), /with its tests and its documentation/);
  for (const l of [2, 3]) assert.match(H.owedAtClose(['src/a.ts'], l), /its tests and its documentation in that same commit/);
});

test('9: no text asks for a judge or a review by level or size, nor contradicts another', () => {
  const dir = path.join(SKILLS, '..'), files = ['README.md', 'docs/permissions-and-decisions.md', ...fs.readdirSync(SKILLS, { recursive: true }).map((f) => `skills/${String(f).replace(/\\/g, '/')}`).filter((f) => /\.(?:md|mjs|json)$/.test(f))];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /one judge at L2|two (?:judges )?at L3|L2 \(one judge\)|L3 \(two\)|\(two in an L3 or on|two-strike|2nd failed|second failed attempt|over the `?risk`? limits/i, f);
  const block = read('waymark', 'templates', 'instructions.md'), stuck = read('waymark', 'references', 'protocol', 'stuck.md');
  assert.match(block, /3rd failed fix of one cause/); assert.match(stuck, /third failed fix/i);
  assert.match(block, /short "sí"/); assert.match(block, /Never end a turn announcing/);
  assert.match(read('dept-review', 'procedures.md'), /only what the fixes changed and what uses it/);
  assert.match(read('dept-devops', 'procedures.md'), /tests and (?:its )?documentation in the same commit/);
  assert.match(read('waymark', 'templates', 'plan.template.md'), /\*\*Riesgo:\*\*/);
});

test('9: a short yes after a proposal is told as the yes to all its necessary steps; after a plain report, or in a longer message, it is not', () => {
  const said = (prompt, reply) => R0.yesLine(prompt, reply);
  for (const p of ['sí', 'Si.', 'dale', 'ok, hazlo', 'sí, adelante!', 'go ahead']) assert.match(said(p, 'Puedo mover el filtro y su prueba. ¿Lo hago?'), /necessary steps/, p);
  assert.match(said('sí', 'Hecho. ¿Funciona como esperabas?'), /starts nothing new/);
  assert.equal(said('sí', 'Listo, el filtro quedó movido.'), '');
  assert.equal(said('sí, pero sin tocar la API', '¿Lo hago?'), '', 'its own words say more');
  assert.equal(said('', '¿Lo hago?'), '');
});
