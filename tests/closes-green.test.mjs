// Waymark 2.0.25 · point 8 (docs/adr/0095): a task closes in ✔ because its proofs were asked in time and read as they happened, never because a mark was painted.
// Synthetic copies of patterns of the real use (ADR 0042, 0093). Run: node --test tests/closes-green.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-green-')), home = path.join(base, 'wm');
fs.mkdirSync(home);
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { shellRuns, changesProject } = await import(`file://${SCRIPTS}/runs.mjs`);
const { runsWholeSuite } = await import(`file://${SCRIPTS}/stop-hook.mjs`);

let n = 0, ids = 0;
const git = (d, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: d, encoding: 'utf8' });
const FILES = { 'src/orders.mjs': 'export const total = () => 1;\n', 'src/orders.test.mjs': "import { total } from './orders.mjs';\n", 'package.json': '{"type":"module"}\n', '.gitignore': '.waymark/\n' };
const repo = (files = {}) => {
  const d = path.join(base, `r${++n}`);
  for (const [f, t] of Object.entries({ ...FILES, ...files })) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'x');
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# Project\n\n## Quality gates\n| Gate | Command | Verified |\n|---|---|---|\n| build | none | x |\n');
  return d;
};
const at = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const prompt = (text) => ({ type: 'user', uuid: `p${ids}`, timestamp: at(), message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', timestamp: at(), message: { content: [{ type: 'text', text }] } });
const call = (name, input = {}, content = 'ok', error = false) => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: error }] } }]; };
const sh = (command, out = 'ok', error = false) => call('Bash', { command }, out, error);
const edit = (d, f, extra = {}) => { fs.appendFileSync(path.join(d, f), '// changed\n'); return call('Edit', { file_path: path.join(d, f), old_string: 'a', new_string: 'b', ...extra }); };
const open = (level, { dept = 'dept-backend', text = 'arregla el total de los pedidos' } = {}) => [prompt(text), say(`Waymark → L${level} · ${dept} · skills: ninguna`), ...call('Skill', { skill: dept })];
const day = new Date().toLocaleDateString('sv');
const CIERRE = `## Cierre · ${day} · T1\nResultado: hecho\nEvidencia: observada la prueba en verde\nAprendido: x ← y`;
const run = (script, d, lines, extra, session) => {
  const t = path.join(base, `t${++n}.jsonl`);
  fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, script)], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, ...extra }), encoding: 'utf8', env: { ...process.env } });
  return JSON.parse(r.stdout || '{}');
};
const stop = (d, lines, last = CIERRE, session = `s${++n}`) => { const out = run('stop-hook.mjs', d, [...lines, say(last)], { hook_event_name: 'Stop', last_assistant_message: last }, session); return { out, rec: readLog(d).filter((r) => r.id).at(-1), steps: readLog(d).filter((r) => r.id).at(-1)?.evaluation?.steps }; };
const tool = (d, lines, name, input, session = `s${++n}`) => run('tool-hook.mjs', d, lines, { hook_event_name: 'PreToolUse', tool_name: name, tool_input: input }, session).hookSpecificOutput || {};
const GREEN = sh('node --check src/orders.mjs && node --test src/orders.test.mjs');

// ---- what the hook reads ----
test('8: the reason written for what could not be done is read with no block before it, and stays with the mark', () => {
  const d = repo();
  const { steps, rec } = stop(d, [...open(1), edit(d, 'src/orders.mjs'), sh('node --check src/orders.mjs')], `${CIERRE}\nTests: no (solo cambia un comentario del registro)`);
  assert.equal(steps.Tests, 'exception');
  assert.match(rec.evaluation.reasons.Tests, /solo cambia un comentario/);
  assert.ok(!(rec.unresolved || []).some((u) => /spec/.test(u)), 'said, so nothing is left open');
});

test('8: what the user left out in their words is "omitted", neither ✔ nor ⚠', () => {
  const d = repo();
  const { steps } = stop(d, [...open(1, { text: 'arregla el total y no hagas pruebas para esto' }), edit(d, 'src/orders.mjs'), sh('node --check src/orders.mjs')], `${CIERRE}\nTests: omitido (usuario: "no hagas pruebas para esto")`);
  assert.equal(steps.Tests, 'omitted');
});

test('8: an L1 with nothing to decide has no Decisión; an L2 that says none still does', () => {
  const d = repo();
  assert.ok(!('Decision' in stop(d, [...open(1), edit(d, 'src/orders.mjs'), edit(d, 'src/orders.test.mjs'), GREEN]).steps));
  const e = repo();
  assert.equal(stop(e, [...open(2), edit(e, 'src/orders.mjs'), edit(e, 'src/orders.test.mjs'), GREEN]).steps.Decision, 'exception');
});

test('8: a memory the hook could not hand is the hook\'s, not the task\'s: no mark, and it is written down', () => {
  const d = repo();
  const { steps, rec } = stop(d, [...open(1), edit(d, 'src/orders.mjs'), edit(d, 'src/orders.test.mjs'), GREEN]);
  assert.ok(!('Recordar' in steps), JSON.stringify(steps));
  assert.ok(rec.findings.some((f) => /memory/.test(f)));
});

test('8: the whole suite counts when it ran in the background and its notice says it passed, and when it is the project\'s own script', () => {
  for (const c of ['node scripts/gate-tests.mjs', 'node scripts/gate-tests.mjs --once', 'bash scripts/run-tests.sh', 'node --test tests/*.test.mjs']) assert.ok(runsWholeSuite(c), c);
  assert.ok(shellRuns('node total.test.js && node --check a.js')[0].test, 'a test file run by itself is a test');
  for (const c of ['node scripts/build.mjs', 'node tests/orders.test.mjs', 'cat scripts/gate-tests.mjs', 'node --test tests/a.test.mjs']) assert.ok(!runsWholeSuite(c), c);
  const d = repo(), log = path.join(base, `o${++n}.txt`);
  const suite = (text, exit) => {
    fs.writeFileSync(log, text);
    const launch = call('Bash', { command: 'node scripts/gate-tests.mjs', run_in_background: true }, `Command running in background with ID: b1. Output is being written to: ${log}`);
    return [...launch, { type: 'user', timestamp: at(), message: { role: 'user', content: `<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>${launch[0].message.content[0].id}</tool-use-id>\n<output-file>${log}</output-file>\n<status>completed</status>\n<summary>Background command completed (exit code ${exit})</summary>\n</task-notification>` } }];
  };
  const l3 = () => [...open(3), say('Decidí: a ← b'), edit(d, 'src/orders.test.mjs'), edit(d, 'src/orders.mjs'), GREEN];
  assert.equal(stop(d, [...l3(), suite('ℹ fail 0\n', 0)]).steps.Suite, true);
  assert.notEqual(stop(d, [...l3(), suite('ℹ fail 2\n', 0)]).steps.Suite, true, 'counter-example: its output shows a failure');
});

test('8: a command that names the temp folder and also writes in the project changes the project', () => {
  assert.equal(changesProject('git diff > "$TEMP/a.txt"; sed -i s/a/b/ src/orders.mjs'), true);
  assert.equal(changesProject("sed -i 's#/tmp/x#/var/x#' src/orders.mjs"), true, 'the text it replaces is not where it writes');
  assert.equal(changesProject('cp src/a.mjs /tmp/a.mjs'), false);
  assert.equal(changesProject('cd /tmp/x && sed -i s/a/b/ a.mjs'), false);
});

// ---- the level ----
test('8: a task is judged with the level it said: a delicate file in an L1 asks nothing new at the end, and is written down', () => {
  const d = repo({ 'src/auth/session.mjs': 'export const s = 1;\n', 'src/auth/session.test.mjs': 'x\n' });
  const { steps, rec } = stop(d, [...open(1), edit(d, 'src/auth/session.mjs'), edit(d, 'src/auth/session.test.mjs'), sh('node --check src/auth/session.mjs && node --test src/auth/session.test.mjs')]);
  assert.equal(rec.level, 1);
  for (const k of ['Review', 'Build', 'Juicio']) assert.ok(!(k in steps), `${k} was never announced`);
  assert.ok(rec.findings.some((f) => /critical path|delicate/.test(f)));
});

test('8, 9: before the first change of a delicate file the agent is told, once and at every level, to name its risk, unless its plan already does', () => {
  const d = repo({ 'src/auth/session.mjs': 'export const s = 1;\n' }), s = `s${++n}`, lines = open(1).flat();
  assert.match(tool(d, lines, 'Edit', { file_path: path.join(d, 'src/auth/session.mjs'), old_string: 'a', new_string: 'b' }, s).additionalContext || '', /session\.mjs[^]*Riesgo: </);
  assert.doesNotMatch(tool(d, lines, 'Edit', { file_path: path.join(d, 'src/auth/session.mjs'), old_string: 'a', new_string: 'b' }, s).additionalContext || '', /delicate file/);
  for (const l of [2, 3]) assert.match(tool(d, open(l).flat(), 'Edit', { file_path: path.join(d, 'src/auth/session.mjs'), old_string: 'a', new_string: 'b' }).additionalContext || '', /delicate file/, `L${l} has no judge by its level`);
  const named = repo({ 'src/auth/session.mjs': 'export const s = 1;\n' }); fs.mkdirSync(path.join(named, '.waymark', 'orders'), { recursive: true });
  fs.writeFileSync(path.join(named, '.waymark', 'orders', `${day}-T1.md`), '# T1 · a\n**Objetivo:** b\n**Riesgo:** cierra la sesión de quien ya entró\n');
  assert.doesNotMatch(tool(named, open(2).flat(), 'Edit', { file_path: path.join(named, 'src/auth/session.mjs'), old_string: 'a', new_string: 'b' }).additionalContext || '', /delicate file/, 'the plan names it');
});

test('8: the level goes up or down in the middle when it is said with its reason, and the task is judged with the last one', () => {
  const d = repo();
  assert.equal(stop(d, [...open(1), say('Sube a L2: hay que migrar los datos'), say('Decidí: a ← b'), edit(d, 'src/orders.test.mjs'), edit(d, 'src/orders.mjs'), GREEN]).rec.level, 2);
  const e = repo();
  assert.equal(stop(e, [...open(3), say('Baja a L1: solo era un texto'), edit(e, 'src/orders.test.mjs'), edit(e, 'src/orders.mjs'), GREEN]).rec.level, 1);
});

test('8: a question that changed files is judged as the smallest task, not as an L2 nobody announced', () => {
  const d = repo();
  const { rec } = stop(d, [prompt('¿por qué falla el total?'), say('Waymark → Q · dept-backend'), ...call('Skill', { skill: 'dept-backend' }), edit(d, 'src/orders.mjs'), edit(d, 'src/orders.test.mjs'), GREEN]);
  assert.equal(rec.level, 1);
});

// ---- in time ----
test('8: with code changed, the first check the agent runs brings the short list of what the task still owes, before it closes', () => {
  const d = repo({ 'scripts/gate-tests.mjs': '' }), s = `s${++n}`, lines = [...open(3), say('Decidí: a ← b'), say('Riesgo: cambia el total que lee la factura'), edit(d, 'src/orders.mjs')].flat();
  const text = tool(d, lines, 'Bash', { command: 'node --check src/orders.mjs' }, s).additionalContext || '';
  assert.match(text, /still owes/); assert.match(text, /suite/i); assert.match(text, /code-review/); assert.match(text, /orders\.test\.mjs/);
  assert.ok(text.match(/still owes[^]*/)[0].length < 1200, `short: ${text.length}`);
  assert.doesNotMatch(tool(d, lines, 'Bash', { command: 'node --check src/orders.mjs' }, s).additionalContext || '', /still owes/, 'the same list is not said twice');
  const less = [...lines, ...call('Skill', { skill: 'code-review' })];
  const again = tool(d, less, 'Bash', { command: 'node --check src/orders.mjs' }, s).additionalContext || '';
  assert.match(again, /still owes/); assert.doesNotMatch(again, /code-review/, 'what is done leaves the list');
});

test('8: nothing owed, no code changed, a question or a command that checks nothing: nothing is said', () => {
  const d = repo(), done = [...open(1), edit(d, 'src/orders.test.mjs'), edit(d, 'src/orders.mjs')].flat();
  for (const [lines, command] of [[done, 'node --check src/orders.mjs && node --test src/orders.test.mjs'], [open(2).flat(), 'node --test src/orders.test.mjs'], [done, 'ls']]) assert.doesNotMatch(tool(d, lines, 'Bash', { command }).additionalContext || '', /still owes/, command);
});

test('8: the first change of a task with no department says which one to load, while it still guides the change', () => {
  const d = repo(), lines = [prompt('arregla el total'), say('Waymark → L1 · skills: ninguna')];
  assert.match(tool(d, lines, 'Edit', { file_path: path.join(d, 'src/orders.mjs'), old_string: 'a', new_string: 'b' }).additionalContext || '', /dept-\*/);
});

test('8: the procedures handed earlier in the session are still in it: not handed again, and they count', () => {
  const d = repo(), s = `s${++n}`, one = open(1).flat(), e = { file_path: path.join(d, 'src/orders.mjs'), old_string: 'a', new_string: 'b' };
  assert.match(tool(d, one, 'Edit', e, s).additionalContext || '', /procedures of dept-backend/);
  const first = [...one, edit(d, 'src/orders.test.mjs'), edit(d, 'src/orders.mjs'), GREEN].flat();
  assert.equal(stop(d, first, CIERRE, s).steps.Enrutar, true);
  const second = [...first, say(CIERRE), prompt('ahora el descuento'), say('Waymark → L1 · dept-backend · skills: ninguna')];
  second.at(-1).timestamp = second.at(-2).timestamp = new Date(Date.now() + 5000).toISOString();
  assert.doesNotMatch(tool(d, second, 'Edit', e, s).additionalContext || '', /procedures of dept-backend/);
});

test('25: a project whose manifest declares no build owes none, with no line in memory.md; one that builds, or a workspace, does', async () => {
  const { buildNone } = await import(`file://${SCRIPTS}/testigos.mjs`), d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-nobuild-')), m = path.join(d, 'memory.md');
  try {
    const pkg = (p) => { fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p)); return buildNone(m, d); };
    fs.writeFileSync(m, '# P\n\n## Quality gates\n| Gate | Command | Verified |\n|---|---|---|\n| test | npm test | |\n');
    assert.match(pkg({ scripts: { test: 'node --test' } }), /declares no build/); assert.equal(pkg({ scripts: { build: 'tsc' } }), null); assert.equal(pkg({ scripts: { 'compile:web': 'x' } }), null); assert.equal(pkg({ workspaces: ['a'], scripts: {} }), null);
    fs.writeFileSync(path.join(d, 'vite.config.ts'), ''); assert.equal(pkg({ scripts: {} }), null, 'a build tool with no script');
    assert.equal(buildNone(m, path.join(d, 'no')), null, 'no manifest: nothing is known');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('8: the procedures of a department are handed again to the first task after the conversation was summarized', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-kept-')), file = path.join(home, '.packed.json'), run = (source) => spawnSync(process.execPath, [path.join(SCRIPTS, 'session-hook.mjs')], { input: JSON.stringify({ session_id: 's', cwd: home, source, hook_event_name: 'SessionStart' }), encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home, WAYMARK_AGENTS_HOME: home, WAYMARK_ENGRAM: '' } });
  try {
    const put = () => fs.writeFileSync(file, JSON.stringify({ s: { since: 1, at: Date.now(), files: [], procs: ['dept-qa'], kept: ['dept-qa'] } })), kept = () => JSON.parse(fs.readFileSync(file, 'utf8')).s;
    put(); run('startup'); assert.deepEqual(kept().kept, ['dept-qa']); run('compact'); assert.deepEqual([kept().kept, kept().procs], [[], ['dept-qa']], 'the task in progress did have them'); put(); run('clear'); assert.deepEqual(kept().kept, []);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// ---- 2.0.26 · points 4 and 5 (docs/adr/0118): no close is lost, and a mark is only for what the task did not do ----
const { routedLevel, sessionState } = await import(`file://${SCRIPTS}/transcript.mjs`);
const { closeNotice } = await import(`file://${SCRIPTS}/lib/notice.mjs`);
const TITLED = `## Cierre · ${day} · T1 · Reinstalación limpia\n**Resultado:** ✔ hecho\n**Qué cambió:** x.\n**Evidencia**\n- Observado: la salida del comando.\n- Tests: no (sin cambios de código)\n\n**Aprendido**\n- a ← b`;

test('2.0.26 · 4: a routing line that opens the reply dressed in backticks, bold or a quote routes the task as the bare one', () => {
  const line = 'Waymark → L1 · dept-devex · skills: ninguna';
  for (const dressed of [`\`${line}\``, `**${line}**`, `> ${line}`, `_${line}_`, `**\`${line}\`**`]) {
    assert.equal(routedLevel([`${dressed}\n\nPrimero compruebo cómo está.`], []), 1, dressed);
    const d = repo(), { rec } = stop(d, [prompt('reinstala la versión nueva'), say(`${dressed}\n\nPrimero compruebo cómo está.`), sh('waymark reinstall --yes')], TITLED);
    assert.equal(rec?.level, 1, `recorded: ${dressed}`);
  }
  assert.equal(routedLevel(['`Waymark → Q · dept-devex · skills: ninguna`\n\nSí.'], []), 'Q');
  const said = { type: 'assistant', message: { content: [{ type: 'text', text: `\`${line}\`\n\nHola` }] } };
  assert.equal(sessionState([prompt('x'), said]).openedWithWaymark, true, 'the reminder of the next prompt is the short one');
});
test('2.0.26 · 4: counter-example — a dressed line quoted inside the text, as an example, routes nothing', () => {
  assert.equal(routedLevel(['El hook no leyó esto:\n\n`Waymark → L2 · dept-backend · skills: ninguna`'], []), 0);
  assert.equal(routedLevel(['Waymark → Q · dept-devex · skills: ninguna\n\nFallaba con:\n> Waymark → L3 · dept-data'], []), 'Q');
});
test('2.0.26 · 4: a close with its number and no routing line is recorded; in a question it is not, and it is said', () => {
  const d = repo();
  assert.equal(stop(d, [prompt('reinstala la versión nueva'), sh('waymark reinstall --yes')], TITLED).rec?.level, 1);
  const q = repo(), asked = stop(q, [prompt('¿está instalada?'), say('Waymark → Q · dept-devex · skills: ninguna'), sh('waymark --version')], TITLED);
  assert.equal(asked.rec, undefined); assert.match(asked.out.systemMessage || '', /pregunta \(Q\)/);
  const none = repo();
  assert.equal(stop(none, [prompt('¿está instalada?'), sh('waymark --version')], 'Sí, la 2.0.25.').rec, undefined, 'counter-example: a reply with no close is no task');
});

test('2.0.26 · 5: a change is seen on any line of the command, and beside a write in Waymark\'s own memory', () => {
  for (const c of ['node x.mjs\nsed -i "s/a/b/" src/orders.mjs', 'echo 1\r\nmv a.md b.md', "cat > .waymark/orders/T1.md <<'E'\n# T1\nE\ncat > docs/plan.md <<'E'\nb\nE", 'cp src/a.mjs src/b.mjs && cat .waymark/memory.md', 'grep -c x ~/.claude/projects/p/s.jsonl; sed -i s/a/b/ src/orders.mjs', "node - <<'E'\nconst fs = require('fs'); let s = fs.readFileSync('src/orders.mjs', 'utf8'); s = s.replace('a', '.waymark'); fs.writeFileSync('src/orders.mjs', s);\nE"]) assert.equal(changesProject(c), true, c);
  for (const c of ["cat > .waymark/orders/T1.md <<'E'\nrm src/a.mjs\nE", 'cd .waymark && sed -i s/a/b/ memory.md', 'sed -i s/a/b/ ~/.claude/projects/p/memory/MEMORY.md', "python - <<'E'\nopen('.waymark/memory.md','w').write('x')\nE", "git commit -m 'uno\nrm dos'", 'git add a.md \\\n  rm.md', 'node x.mjs\ngrep -n rm src/orders.mjs', 'for d in "$TEMP"/wm-*; do\nrm -rf "$d"\ndone', 'S="C:/Users/u/AppData/Local/Temp/s"; R=$S/bt\nrm -rf "$R/x"', "cd .waymark && node - <<'E'\nrequire('fs').writeFileSync('memory.md', 'x');\nE"]) assert.equal(changesProject(c), false, `counter-example: ${c}`);
});
test('2.0.26 · 5: the order and the project written in one command hand the procedures over before it runs', () => {
  const d = repo(), out = tool(d, open(1, { dept: 'dept-devex' }).flat(), 'Bash', { command: `cat > .waymark/orders/${day}-T1.md <<'E'\n# T1 · x\nE\ncat > notas.md <<'E'\nb\nE` });
  assert.match(out.additionalContext || '', /procedures of dept-devex/);
});
// a script nobody can read from the command changes the file while it runs: only the snapshot of the prompt shows it
const byScript = (lines) => {
  const d = repo(), s = `s${++n}`;
  run('rule0-hook.mjs', d, lines.slice(0, 1), { hook_event_name: 'UserPromptSubmit', prompt: 'actualiza las notas' }, s);
  fs.writeFileSync(path.join(d, 'notas.md'), 'b\n');
  return stop(d, lines, TITLED, s);
};
test('2.0.26 · 5: what a script changed out of the hook\'s sight is not the task\'s fault: no mark, and it is written down', () => {
  const { rec, steps } = byScript([...open(1, { dept: 'dept-devex', text: 'actualiza las notas' }), sh('node /opt/tools/edit.mjs')]);
  assert.ok(rec.files.some((f) => /notas\.md$/.test(f)), 'the change is the task\'s');
  assert.notEqual(steps.Enrutar, 'exception'); assert.notEqual(steps.Enrutar, false);
  assert.ok(!(rec.unresolved || []).some((u) => /procedures\.md/.test(u)), JSON.stringify(rec.unresolved));
  assert.ok(rec.findings.some((f) => /procedures\.md/.test(f)), JSON.stringify(rec.findings));
});
test('2.0.26 · 5: counter-example — a task that loaded no department still says so, and each mark names what is missing', () => {
  const { steps, out } = byScript([prompt('actualiza las notas'), say('Waymark → L1 · dept-devex · skills: ninguna'), sh('node /opt/tools/edit.mjs')]);
  assert.ok(steps.Enrutar === 'exception' || steps.Enrutar === false, JSON.stringify(steps));
  assert.match(out.systemMessage, /no se cargó el departamento/);
  const notice = (cause) => closeNotice({ id: `${day} · T1`, outcome: { result: 'hecho' }, causes: { Enrutar: cause } }, { steps: { Enrutar: 'exception' } }, { ask: false });
  assert.match(notice('dept-qa/procedures.md never read (a search with no match does not count)'), /no se leyeron los procedimientos/);
  assert.match(notice('no owner department was invoked: invoke the owner dept-* skill (its SKILL.md) first'), /no se cargó el departamento/);
});
