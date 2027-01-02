// Waymark 2.0.25 · points 10 and 17: a finished task is a recipe, a like task starts from it, and one that repeats is proposed as a skill (docs/adr/0107).
// Run: node --test tests/recipes.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-recipes-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
process.env.WAYMARK_NO_GH = '1';
const temps = [home];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
beforeEach(() => fs.rmSync(path.join(home, 'recipes'), { recursive: true, force: true }));
const R = await import(`file://${SCRIPTS}/recipes.mjs`);
const Prov = await import(`file://${SCRIPTS}/provenance.mjs`);

const day = new Date().toLocaleDateString('sv');
let n = 0;
const task = (id, prompt, files, over = {}) => ({ id: `${day} · ${id}`, at: new Date(Date.UTC(2026, 9, 1, 10, ++n)).toISOString(), session: `s-${id.replace(/[a-z]$/, '')}`, prompt, prompts: [prompt], files, level: 2, taskType: 'feature', skills: [],
  cierre: `## Cierre · x\nResultado: hecho\nEvidencia: observada y\nAprendido: ${over.learned || 'nada nuevo'} ← pedido`, outcome: { result: 'hecho' }, subtasks: [], commits: [], observed: { gates: [{ cmd: 'node --test tests/export.test.mjs' }], time: { minutes: 10 } }, evaluation: { tokens: 1000 }, ...over });
const csv = (over = {}) => task('T1', 'agrega el formato CSV al exportador de pedidos con su prueba', ['src/export/csv.mjs', 'src/export/index.mjs', 'tests/csv.test.mjs'], { learned: 'las comillas se duplican y el separador se escapa', subtasks: [{ id: 'T1.1', state: 'done', text: 'escribir el formato — 4 pruebas' }, { id: 'T1.2', state: 'done', text: 'registrarlo en el índice' }], ...over });
const HOME = { slug: 'tienda', root: '/p/tienda', dir: '/p/tienda/.waymark' };

test('17.1 recipesOf: a finished task keeps how it was left, its steps, what went wrong with how it was fixed, and its proofs', () => {
  const [r] = R.recipesOf([csv(), task('T1b', 'no funciona, falta escapar el salto de línea', ['src/export/csv.mjs'], { session: 's-T1', learned: 'el salto de línea también obliga a poner comillas' })], HOME);
  assert.equal(r.id, `${day} · T1`, 'the task and its follow-up are one recipe');
  assert.deepEqual(r.steps, ['escribir el formato', 'registrarlo en el índice'], 'the steps, without their proof');
  assert.deepEqual(r.files, ['src/export/csv.mjs', 'src/export/index.mjs', 'tests/csv.test.mjs']);
  assert.equal(r.faults.length, 1);
  assert.match(r.faults[0].said, /falta escapar el salto de línea/);
  assert.match(r.faults[0].fixed, /también obliga a poner comillas/);
  assert.deepEqual(r.proof, ['node --test tests/export.test.mjs']);
  assert.equal(r.minutes, 20, 'its time is the time of all its turns');
});

test('17.1: a correction inside the task is a fault too, fixed by what the task learned', () => {
  const [r] = R.recipesOf([csv({ prompts: ['agrega el formato CSV al exportador de pedidos con su prueba', 'así no, las comillas están mal'] })], HOME);
  assert.equal(r.faults.length, 1);
  assert.match(r.faults[0].fixed, /comillas se duplican/);
});

test('17.1 as a real session leaves it: a follow-up carries the messages before it, the correction begins with "está mal", its fix is in Qué cambió and the last turn only commits', () => {
  const ask = 'agrega el formato CSV a los informes, que salga en el menu de descargar, con su prueba', wrong = 'está mal, en Excel se ven rotos los acentos y si una celda empieza con = la ejecuta como formula. corrigelo', ok = 'listo ahora si quedo bien, haz el commit';
  const close = (changed, learned) => `## Cierre · x\nResultado: hecho\nQué cambió: ${changed}\nEvidencia: observada: las pruebas pasan\nAprendido: ${learned}`, s = { session: 's-T1', level: 1 };
  const recs = [csv({ prompt: ask, prompts: [ask], subtasks: [], ...s, cierre: close('sale el CSV', 'Decidí: el texto que empieza con = sale con apóstrofo ← no se ejecuta; Decidí: separador coma ← es el estándar') }),
    task('T1b', wrong, ['src/export/csv.mjs'], { prompts: [ask, wrong], ...s, cierre: close('el CSV ahora lleva BOM, para que Excel muestre bien los acentos.', 'nada nuevo') }),
    task('T1c', ok, [], { prompts: [ask, wrong, ok], ...s, commits: ['a'], observed: { gates: [], time: { minutes: 1 } }, cierre: close('hice el commit', 'Decidí: el commit va en la rama nueva ← estabas en master') })];
  const [r, ...rest] = R.recipesOf(recs, HOME);
  assert.equal(rest.length, 0);
  assert.equal(r.faults.length, 1, 'counted once');
  assert.match(r.faults[0].said, /^está mal, en Excel/);
  assert.match(r.faults[0].fixed, /ahora lleva BOM/);
  assert.deepEqual(r.learned, ['el texto que empieza con = sale con apóstrofo', 'separador coma'], 'each lesson, without its label, and none about the commit');
  assert.deepEqual(r.proof, ['node --test tests/export.test.mjs'], 'from the last turn that ran one');
  assert.match(R.formOnly(r.faults[0].fixed), /lleva BOM/);
  assert.equal(R.formOnly('va tras `;` o un salto, y `=` en `src/a.mjs`'), 'va tras `;` o un salto, y `=` en …', 'a sign is the way of doing it, code is not');
});

test('17.1: no recipe from a task that is not done, nor from one whose last word is a correction nobody closed', () => {
  assert.equal(R.recipesOf([csv({ outcome: { result: 'parcial' } })], HOME).length, 0, 'half done');
  assert.equal(R.recipesOf([csv(), task('T1b', 'no funciona, falta el salto', ['a.mjs'], { session: 's-T1', outcome: { result: 'bloqueado' } })], HOME).length, 0, 'its correction is open');
  assert.equal(R.recipesOf([csv(), task('T2', 'eso no funciona todavía', ['src/export/csv.mjs'], { session: 's-T1', outcome: { result: 'parcial' } })], HOME).length, 0, 'the next message of that session says it is wrong and nobody closed it');
  assert.equal(R.recipesOf([csv({ files: [] })], HOME).length, 0, 'nothing changed: nothing to repeat');
});

test('17.1: the user gave it as good when they committed it, confirmed it or went on with something else; with no word after it, the recipe says so', () => {
  assert.equal(R.recipesOf([csv()], HOME)[0].good, false);
  assert.equal(R.recipesOf([csv({ commits: ['abc1234'] })], HOME)[0].good, true);
  assert.equal(R.recipesOf([csv({ closedLater: { by: 'user' } })], HOME)[0].good, true);
  assert.equal(R.recipesOf([csv(), task('T2', 'ahora agrega el botón de imprimir', ['src/print.mjs'], { session: 's-T1' })], HOME).find((r) => /T1$/.test(r.id)).good, true);
});

const store = (records, h = HOME) => R.saveRecipes(h, records);

test('17.2 and 17.3: a like ask starts from the recipe: what is equal, different and new, the final files, the faults as points to check and the better idea offered, not added', () => {
  store([csv({ commits: ['a'] }), task('T1b', 'no funciona, falta escapar el salto de línea', ['src/export/csv.mjs'], { session: 's-T1', learned: 'el salto de línea también obliga a poner comillas' })]);
  const p = R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', HOME, { session: 'otra' });
  assert.ok(p, 'found');
  assert.equal(p.task, `${day} · T1`);
  assert.match(p.text, /Igual: .*Distinto: .*Nuevo: /);
  assert.match(p.text, /src\/export\/csv\.mjs/, 'the files as they are now are the model');
  assert.match(p.text, /falta escapar el salto de línea/);
  assert.match(p.text, /también obliga a poner comillas/);
  assert.match(p.text, /never add it without their yes/);
  assert.match(p.text, /The code of now rules/);
  assert.ok(p.text.length <= R.RECIPE_CHARS, `${p.text.length}`);
});

test('17.2: nothing for an ask of another kind, for a short yes, for the session that did it, or switched off', () => {
  store([csv({ commits: ['a'] })]);
  assert.equal(R.recipeFor('el login falla con el token vencido, corrígelo', HOME, { session: 'x' }), null);
  assert.equal(R.recipeFor('mira esta cosa de aquí que no me gusta como se ve, hay que hacer otra', HOME, { session: 'x' }), null, 'chat words are no resemblance');
  assert.equal(R.recipeFor('sí', HOME, { session: 'x' }), null);
  assert.equal(R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', HOME, { session: 's-T1' }), null, 'its own session has it in context');
  process.env.WAYMARK_PRECEDENT = '0';
  assert.equal(R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', HOME, { session: 'x' }), null);
  delete process.env.WAYMARK_PRECEDENT;
});

test('17.2: letters swapped by typing in a hurry are the same word', () => {
  store([csv({ commits: ['a'] })]);
  assert.ok(R.recipeFor('agrega el fromato XML al exprotador de peiddos con su preuba', HOME, { session: 'x' }));
});

test('17: from another project only the way of doing it travels: no ask, no file, no path, no name of a project, no address', () => {
  fs.writeFileSync(path.join(home, 'project-names.md'), '- Acmecorp\n');
  store([csv({ commits: ['a'], learned: 'las comillas se duplican como pide Acmecorp en https://acme.example/x y en src/export/csv.mjs para ana@acme.example' }), task('T1b', 'no funciona el separador de Acmecorp', ['src/export/csv.mjs'], { session: 's-T1', learned: 'el separador se escapa' })]);
  const p = R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', { slug: 'otra', root: '/p/otra', dir: '/p/otra/.waymark' }, { session: 'x' });
  assert.ok(p, 'the second project starts from the first');
  assert.match(p.text, /another of the user's projects/);
  assert.match(p.text, /comillas se duplican/);
  assert.match(p.text, /el separador se escapa/);
  for (const leak of [/acmecorp/i, /https?:/, /@/, /src\//, /csv\.mjs/, /tienda/, /agrega el formato CSV/]) assert.doesNotMatch(p.text, leak);
  fs.rmSync(path.join(home, 'project-names.md'));
});

test('17: the recipe of this project comes before a like one of another', () => {
  store([csv({ commits: ['a'] })], { slug: 'otra', root: '/p/otra', dir: '/p/otra/.waymark' });
  store([task('T7', 'agrega el formato YAML al exportador de clientes', ['src/yaml.mjs'], { commits: ['b'] })]);
  assert.match(R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', HOME, { session: 'x' }).task, /T7$/);
});

test('17: a recipe that did not help twice (no less time and the same corrections) is no longer handed', () => {
  const used = (id, minutes, over = {}) => task(id, 'agrega el formato TOML al exportador de pedidos con su prueba', [`src/export/${id}.mjs`], { precedent: { task: `${day} · T1`, recipe: true }, observed: { gates: [], time: { minutes } }, ...over });
  store([csv({ commits: ['a'] }), used('T5', 12), used('T6', 11)]);
  assert.notEqual(R.recipeFor('agrega el formato XML al exportador de pedidos con su prueba', HOME, { session: 'x' })?.task, `${day} · T1`);
  fs.rmSync(path.join(home, 'recipes'), { recursive: true, force: true });
  store([csv({ commits: ['a'] }), used('T5', 4), used('T6', 11)]);
  assert.equal(R.recipesOf([csv({ commits: ['a'] }), used('T5', 4), used('T6', 11)], HOME).find((r) => /T1$/.test(r.id)).tired, undefined, 'it helped once: it stays');
});

test('17.1 the order of a task given as good keeps its recipe, once; the copy for the project does not carry the words of the user', async () => {
  const O = await import(`file://${SCRIPTS}/lib/order.mjs`), root = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rec-ord-')); temps.push(root);
  const h = { slug: 'tienda', root, dir: path.join(root, '.waymark') }, recs = [csv({ prompts: ['agrega el formato CSV al exportador de pedidos con su prueba', 'así no, las comillas están mal'] })], file = O.orderFile(h.dir, recs[0].id);
  const kept = O.writeOrder(h.dir, { id: recs[0].id, prompts: recs[0].prompts, texts: ['## Plan · T1 · Exportar CSV\n**Objetivo:** que salga\n\n**Tareas**\n- [x] **T1.1 · escribir el formato** — 4 pruebas'], result: 'hecho' });
  R.saveRecipes(h, recs);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /\*\*Receta\*\*/, 'the user has not said it is good');
  recs[0].commits = ['abc1234']; R.saveRecipes(h, recs);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /\*\*Receta\*\*\n- Quedó así: src\/export\/csv\.mjs[^\n]*\n- Salió mal: «así no, las comillas están mal» → las comillas se duplican[^\n]*\n- Se demostró con: `node --test/);
  assert.match(text, /T1\.1 · escribir el formato/, 'the rest of the order stays');
  assert.equal(O.orderText(h.dir, recs[0].id).changed(kept.sha), false, 'the recipe the hook adds is no change of the order');
  const at = fs.statSync(file).mtimeMs; R.saveRecipes(h, recs);
  assert.equal(fs.statSync(file).mtimeMs, at, 'written once');
  assert.doesNotMatch(O.cleanCopy(h.dir, recs[0].id), /así no|Receta/);
});

// ---- point 10 ----
const xml = (over = {}) => task('T2', 'agrega el formato XML al exportador de pedidos con su prueba', ['src/export/xml.mjs', 'src/export/index.mjs', 'tests/xml.test.mjs'], { learned: 'el ampersand se escapa primero', commits: ['b'], ...over });

test('10 repeated: the same kind of ask in two sessions on other files is one family; the same files again is the same work going on', () => {
  const [f, ...rest] = R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml()], HOME));
  assert.equal(rest.length, 0);
  assert.deepEqual(f.ids, [`${day} · T1`, `${day} · T2`]);
  assert.equal(f.scope, 'project');
  const [g] = R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml({ learned: 'comparte el escape con el CSV' })], HOME));
  assert.doesNotMatch(g.name, /csv|xml/, 'named by what every ask says, not by one of them');
  assert.equal(R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml({ files: ['src/export/csv.mjs', 'src/export/index.mjs', 'tests/csv.test.mjs'] })], HOME)).length, 0, 'the same files: a continuation');
  const common = ['src/export/index.mjs', 'src/menu.mjs', 'README.md'], small = (r, own) => ({ ...r, files: [...own, ...common] });
  assert.equal(R.repeated(R.recipesOf([small(csv({ commits: ['a'] }), ['src/export/csv.mjs', 'tests/csv.test.mjs']), small(xml(), ['src/export/xml.mjs', 'tests/xml.test.mjs', 'src/export/csv.mjs'])], HOME)).length, 1, 'a small task is mostly the files every one of its kind registers in: each has one of its own');
  assert.equal(R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml({ session: 's-T1' })], HOME)).length, 0, 'the same session: one piece of work');
  assert.equal(R.repeated(R.recipesOf([task('T1', 'sigue con el punto 3 del plan', ['a.mjs']), task('T2', 'sigue con el punto 4 del plan', ['b.mjs'])], HOME)).length, 0, 'an ask that names no work');
});

test('10: repeated in two projects, the skill is the user\'s; a task recorded in two repositories is one task', () => {
  const other = { slug: 'otra', root: '/p/otra', dir: '/p/otra/.waymark' };
  assert.equal(R.repeated([...R.recipesOf([csv({ commits: ['a'] })], HOME), ...R.recipesOf([xml()], other)])[0].scope, 'user');
  assert.equal(R.repeated([...R.recipesOf([csv({ commits: ['a'] })], HOME), ...R.recipesOf([csv({ commits: ['a'] })], other)]).length, 0);
});

test('10 draft: the skill is written whole, with the phrases of the user, the steps, the pitfalls and the evidence; the user\'s names no project nor file', () => {
  const [f] = R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml()], HOME)), s = R.draft(f);
  assert.match(s.text, /^---\nname: [a-z0-9-]+\ndescription: ".*agrega el formato CSV/);
  assert.match(s.text, /## Procedure\n1\. escribir el formato/);
  assert.match(s.text, /## Pitfalls seen\n[\s\S]*comillas se duplican[\s\S]*ampersand/);
  assert.match(s.text, /src\/export\//);
  assert.match(s.text, new RegExp(`${day} · T1.*${day} · T2`));
  assert.ok(s.text.match(/description: (.*)/)[1].length <= 320);
  const [both] = R.repeated([...R.recipesOf([csv({ commits: ['a'] })], HOME), ...R.recipesOf([xml()], { slug: 'otra', root: '/p/otra', dir: '/p/otra/.waymark' })]), u = R.draft(both);
  assert.doesNotMatch(u.text, /src\/|tienda|csv\.mjs/);
});

test('10 create: written only by the command, never over a skill that exists; the family is then covered and proposed no more', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rec-')); temps.push(root);
  const h = { slug: 'tienda', root, dir: path.join(root, '.waymark') }, [f] = R.repeated(R.recipesOf([csv({ commits: ['a'] }), xml()], h));
  const file = R.create(f, h);
  assert.equal(path.relative(root, file).replace(/\\/g, '/').split('/').slice(0, 2).join('/'), '.agents/skills');
  assert.throws(() => R.create(f, h), /exists/);
  assert.ok(R.covered(f, R.skillTexts(h)), 'its phrases are in a skill');
  assert.equal(R.covered(f, []), false);
  R.saveRecipes(h, [csv({ commits: ['a'] }), xml()]);
  const p = R.recipeFor('agrega el formato YAML al exportador de pedidos con su prueba', h, { session: 'x' });
  assert.match(p.text, new RegExp(`skill "${f.name}"`), 'the skill is named, in place of the recipe it holds');
  assert.ok(p.text.length < 250 && p.skill === f.name);
  fs.rmSync(path.dirname(file), { recursive: true });
  assert.match(R.recipeFor('agrega el formato YAML al exportador de pedidos con su prueba', h, { session: 'x' }).text, /^Recipe/, 'the user deleted it: the recipe again');
});

test('10: what a skill gave is measured against the like tasks before it: minutes, tokens and corrections; one nobody used is proposed to go', () => {
  const before = [csv({ commits: ['a'], evaluation: { tokens: 4000 }, observed: { gates: [], time: { minutes: 20 } } }), xml({ evaluation: { tokens: 6000 }, observed: { gates: [], time: { minutes: 30 } } })];
  const m = R.measure({ name: 'tienda-formato', from: before.map((r) => r.id), at: before[1].at }, [...before, task('T8', 'agrega el formato INI', ['src/export/ini.mjs'], { skills: ['tienda-formato'], evaluation: { tokens: 2000 }, observed: { gates: [], time: { minutes: 8 } } })]);
  assert.deepEqual([m.before.minutes, m.after.minutes, m.before.tokens, m.after.tokens, m.after.tasks], [25, 8, 5000, 2000, 1]);
  const idle = R.measure({ name: 'x', from: before.map((r) => r.id), at: before[1].at }, [...before, ...Array.from({ length: R.IDLE_TASKS }, (_, i) => task(`T${20 + i}`, 'otra cosa', ['z.mjs']))]);
  assert.equal(idle.retire, true);
  assert.equal(m.retire, false);
  const fixed = R.measure({ name: 'x', from: [`${day} · T1`], at: '2026' }, [csv(), task('T1b', 'está mal, falta el BOM', ['a.mjs'], { prompts: ['agrega el formato CSV al exportador de pedidos con su prueba', 'está mal, falta el BOM'] })]);
  assert.deepEqual([fixed.before.tasks, fixed.before.minutes, fixed.before.tokens, fixed.before.corrections], [1, 20, 2000, 1], 'a task is counted with its follow-ups');
});

// ---- the hooks ----
function project() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rec-proj-')); temps.push(d);
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d, encoding: 'utf8' });
  git('init', '-q'); fs.mkdirSync(path.join(d, '.waymark'), { recursive: true });
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n\n## Identity\n- Stack: test\n');
  fs.appendFileSync(path.join(d, '.git', 'info', 'exclude'), '.waymark/\n');
  fs.writeFileSync(path.join(d, 'a.txt'), 'x'); git('add', 'a.txt'); git('commit', '-q', '-m', 'init');
  return d;
}
test('hooks: the first prompt of a like task gets the recipe in place of the precedent, and the state says it was one', async () => {
  const d = project(), h = Prov.projectHome(d);
  Prov.appendRecord(d, { ...csv({ commits: ['a'] }), schema: 'waymark.record/v2', agent: 'claude', cwd: d, decisions: [], inputs: {} });
  R.saveRecipes(h, Prov.readTaskRecords(h));
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'rule0-hook.mjs')], { input: JSON.stringify({ cwd: d, session_id: 'nueva', prompt: 'agrega el formato XML al exportador de pedidos con su prueba', hook_event_name: 'UserPromptSubmit' }), env: process.env, encoding: 'utf8' });
  const text = JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  assert.match(text, /Recipe \S+ · T1/);
  assert.doesNotMatch(text, /Precedent /);
  const P = await import(`file://${SCRIPTS}/precedent.mjs`);
  assert.equal(P.takePrecedent('nueva').recipe, true);
});
