// Waymark 2.0.25 · point 15 (docs/adr/0102): what a task puts in the conversation. The output hook cuts a big output to what matters and keeps it whole in a
// local file, gives a map of a long file or diff, and does not repeat what the conversation holds; it never hides an error and never stops a call. The size
// advice counts what the task will add. What the hooks hand over fits in what the agent delivers. Run: node --test tests/context.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-context-'));
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true }));
const load = (f) => import(`file://${SCRIPTS}/${f}`);

const passed = (n) => Array.from({ length: n }, (_, i) => `✔ prueba ${i} suma los precios de la compra (0.${i}ms)`);
const code = (n) => Array.from({ length: n }, (_, i) => `export function pieza${i}(a, b) {\n  const total = a + b + ${i}; // una línea de relleno para que el fichero sea largo\n  const doble = total * 2; // otra línea de relleno, distinta de la de arriba\n  return doble;\n}\n`).join('\n');
const hook = (tool, input, response, extra = {}) => ({ session_id: 's1', cwd: home, hook_event_name: 'PostToolUse', tool_name: tool, tool_input: input, tool_response: response, ...extra });
const bash = (command, stdout, extra) => hook('Bash', { command }, { stdout, stderr: '', interrupted: false, isImage: false }, extra);
const readOf = (file, extra = {}, { offset, limit } = {}) => {
  const all = fs.readFileSync(file, 'utf8').split('\n'), start = offset || 1, part = all.slice(start - 1, limit ? start - 1 + limit : undefined);
  return hook('Read', { file_path: file, ...(offset ? { offset } : {}), ...(limit ? { limit } : {}) }, { type: 'text', file: { filePath: file, content: part.join('\n'), numLines: part.length, startLine: start, totalLines: all.length } }, extra);
};
const out0 = (o) => o?.hookSpecificOutput?.updatedToolOutput?.stdout || '';
const updated = (o) => o?.hookSpecificOutput?.updatedToolOutput, said = (o) => o?.hookSpecificOutput?.additionalContext || '';

test('15: a long passing run enters as its summary, with the whole output in a local file', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const text = [...passed(400), 'ℹ tests 400', 'ℹ pass 400', 'ℹ fail 0'].join('\n');
  const o = trimOutput(bash('npm test', text, { session_id: 'gate' })), out = updated(o).stdout;
  assert.ok(out.length < text.length / 4, `${out.length} of ${text.length}`);
  assert.match(out, /ℹ pass 400\nℹ fail 0/);
  assert.match(out, /^Waymark: /, 'it says who cut it');
  assert.match(out, /only passed tests were left out/, 'and what it left out, so nobody goes to look for it');
  const odd = [...passed(200), 'una línea que no es una prueba superada', ...passed(200)].join('\n');
  assert.match(updated(trimOutput(bash('npm test', odd, { session_id: 'gate' }))).stdout, /una línea que no es una prueba superada/, 'a line that is no passed test stays when there are few');
  const file = out.match(/(\S+\.txt)/)[1];
  assert.equal(fs.readFileSync(file, 'utf8'), text, 'nothing is lost');
});

test('15: an error is never hidden: every line that names one stays, wherever it is, with its neighbours', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const bad = ['Warning: la versión de la base es vieja', '(node:12) DeprecationWarning: Buffer() is deprecated', 'TypeError: total is not a function', '    at cobrar (src/pago.mjs:12:3)', '1 test skipped', 'could not load the source map of recibo.mjs', 'Se produjo una excepción al guardar', 'falló la conexión'];
  const lines = passed(500);
  bad.forEach((b, i) => lines.splice(60 + i * 50, 0, b));
  const out = updated(trimOutput(bash('npm run build', lines.join('\n'), { session_id: 'err' }))).stdout;
  for (const b of bad) assert.ok(out.includes(b), b);
  // a pipe swallows the exit code: the run failed all the same, and what it compared may be in lines that name nothing
  for (const sign of ['✖ cobra dos veces', 'not ok 212 - cobra dos veces', 'FAIL src/recibo.spec.ts', 'src/pago.ts:41:7 - error TS2345: Argument of type string', 'Tests: 3 failed, 200 passed', 'ℹ fail 2', 'npm ERR! code 1'])
    assert.equal(trimOutput(bash('npm test | tail -600', [...passed(300), sign, ...passed(200)].join('\n'), { session_id: 'err' })), null, sign);
});

test('15: a run cut by the agent itself at 30,000 characters is read from its saved file, so an error in what was cut is seen', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const lines = passed(1500); lines.splice(1400, 0, 'Error: el último módulo no compila');
  const saved = path.join(home, 'saved.txt'), whole = lines.join('\n');
  fs.writeFileSync(saved, whole);
  const h = bash('npm test', whole.slice(0, 30000), { session_id: 'cut' });
  h.tool_response.persistedOutputPath = saved; h.tool_response.persistedOutputSize = whole.length;
  const r = updated(trimOutput(h));
  assert.match(r.stdout, /Error: el último módulo no compila/);
  assert.ok(r.stdout.includes(saved.replace(/\\/g, '/')) || r.stdout.includes(saved), 'the file that already has it whole is the one named');
  assert.equal(r.persistedOutputPath, undefined, 'else the agent shows only its first 2 KB');
  // over that size a second call would show 2 KB, not the whole: it is cut each time, and only the file is offered
  const diff = Array.from({ length: 6 }, (_, f) => `diff --git a/f${f}.mjs b/f${f}.mjs\n@@ -1 +1,300 @@\n${Array.from({ length: 300 }, (_, i) => `+const linea${i} = 'contenido nuevo';`).join('\n')}`).join('\n');
  fs.writeFileSync(saved, diff);
  const g = bash('git diff', diff.slice(0, 30000), { session_id: 'cut' }); g.tool_response.persistedOutputPath = saved;
  for (const time of [1, 2]) { const out = updated(trimOutput(g))?.stdout || ''; assert.match(out, /f5\.mjs · \+300 -0/, `time ${time}`); assert.doesNotMatch(out, /again/); assert.ok(out.includes(saved.replace(/\\/g, '/'))); }
  fs.writeFileSync(saved, code(200));
  const c = bash('cat otro.mjs', code(200).slice(0, 30000), { session_id: 'cut' }); c.tool_response.persistedOutputPath = saved;
  for (const time of [1, 2]) { const out = updated(trimOutput(c))?.stdout || ''; assert.match(out, /pieza198[^\n]* … and 1 more/, `time ${time}: a map of too many pieces says what each row holds`); assert.doesNotMatch(out, /comes whole/); }
});

test('15: only what is safe to cut is cut: a short run, a command that does more than the check, a subagent, an image', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const long = passed(400).join('\n');
  assert.equal(trimOutput(bash('npm test', passed(20).join('\n'))), null, 'short');
  assert.equal(trimOutput(bash('cat datos.txt && npm test', long)), null, 'it also prints a file');
  assert.equal(trimOutput(bash('node informe.mjs', long)), null, 'an unknown command is not touched');
  assert.equal(trimOutput(bash('npm test', long, { agent_id: 'a1' })), null, 'a subagent keeps its own reading');
  const img = bash('npm test', long); img.tool_response.isImage = true;
  assert.equal(trimOutput(img), null);
  process.env.WAYMARK_TRIM = '0';
  try { assert.equal(trimOutput(bash('npm test', long)), null, 'the user can turn it off'); } finally { delete process.env.WAYMARK_TRIM; }
});

test('15: a long file opened whole enters as its first lines and its map; asked again, it enters whole', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const f = path.join(home, 'largo.mjs'); fs.writeFileSync(f, code(120));
  const at = { session_id: 'map' }, one = trimOutput(readOf(f, at)), r = updated(one).file;
  assert.ok(r.content.length < 4000);
  assert.ok(fs.readFileSync(f, 'utf8').startsWith(r.content), 'what enters is the file\'s own text');
  assert.equal(r.numLines, r.content.split('\n').length);
  assert.match(said(one), /pieza0[\s\S]*pieza119/);
  assert.match(said(one), /offset/, 'it says how to read a part');
  assert.doesNotMatch(said(one) + out0(one), /again/, 'offering the whole made real sessions ask for it: the parts are offered');
  const l = Number(said(one).match(/(\d+)-\d+ [^\n]*pieza50\b/)[1]);
  assert.match(fs.readFileSync(f, 'utf8').split('\n')[l - 1], /function pieza50\(/, 'the map\'s lines are the file\'s');
  assert.equal(trimOutput(readOf(f, at)), null, 'the same call again: whole');
  assert.equal(trimOutput(readOf(f, { session_id: 'map2' }, { offset: 10, limit: 40 })), null, 'a range is never replaced by a map');
  const small = path.join(home, 'corto.mjs'); fs.writeFileSync(small, code(5));
  assert.equal(trimOutput(readOf(small, at)), null, 'a short file enters whole');
  const flat = path.join(home, 'datos.csv'); fs.writeFileSync(flat, Array.from({ length: 2000 }, (_, i) => `${i},valor,otro valor`).join('\n'));
  assert.equal(trimOutput(readOf(flat, at)), null, 'a file with no pieces to name has no map: whole');
});

test('15: the same file printed whole by the terminal gets the map too; a part of it does not', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const text = code(120); fs.writeFileSync(path.join(home, 'otro.mjs'), text);
  const out = updated(trimOutput(bash('cat otro.mjs', text, { session_id: 'sh' }))).stdout;
  assert.match(out, /pieza119/); assert.ok(out.length < text.length / 2);
  assert.equal(trimOutput(bash('cat otro.mjs', text, { session_id: 'sh' })), null, 'asked again: whole');
  assert.equal(trimOutput(bash('sed -n 1,400p otro.mjs', text, { session_id: 'sh3' })), null, 'a range was asked for: it enters');
});

test('15: lines already read of a file that has not changed are not repeated; changed, summarized or asked again, they are', async () => {
  const { trimOutput, forgetOutputs } = await load('output-hook.mjs');
  const f = path.join(home, 'leido.mjs'); fs.writeFileSync(f, code(60));
  const at = { session_id: 'again' }, part = { offset: 1, limit: 200 }, inside = { offset: 40, limit: 100 };
  assert.equal(trimOutput(readOf(f, at, part)), null, 'the first time it enters');
  const o = trimOutput(readOf(f, at, inside));
  assert.match(said(o), /already/); assert.ok(updated(o).file.content.length < 400);
  assert.equal(updated(o).file.startLine, 40);
  assert.equal(trimOutput(readOf(f, at, inside)), null, 'asked again: whole');
  assert.equal(trimOutput(readOf(f, at, { offset: 190, limit: 100 })), null, 'lines not read yet enter');
  fs.appendFileSync(f, '// cambio\n');
  assert.equal(trimOutput(readOf(f, at, { offset: 60, limit: 100 })), null, 'the file changed: it enters');
  assert.ok(trimOutput(readOf(f, at, { offset: 70, limit: 60 })));
  forgetOutputs('again');
  assert.equal(trimOutput(readOf(f, at, { offset: 71, limit: 60 })), null, 'after a summary the conversation no longer holds it');
});

test('15: a map is not a reading: the lines it did not show enter when they are asked for', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const f = path.join(home, 'mapa.mjs'); fs.writeFileSync(f, code(120));
  assert.ok(trimOutput(readOf(f, { session_id: 'mr' })));
  assert.equal(trimOutput(readOf(f, { session_id: 'mr' }, { offset: 300, limit: 100 })), null);
});

test('15: a big diff enters as the files that fit and the place of the rest in a local file; a lockfile never enters', async () => {
  const { trimOutput } = await load('output-hook.mjs');
  const part = (f, n) => `diff --git a/${f} b/${f}\nindex 111..222 100644\n--- a/${f}\n+++ b/${f}\n@@ -1,3 +1,${n} @@ function x()\n${Array.from({ length: n }, (_, i) => `+const linea${i} = 'contenido nuevo de ${f}';`).join('\n')}\n`;
  const text = part('package-lock.json', 300) + part('src/a.mjs', 20) + part('src/b.mjs', 400);
  const o = trimOutput(bash('git diff', text, { session_id: 'diff' })), out = updated(o).stdout;
  assert.ok(out.length < text.length / 3);
  assert.match(out, /const linea19 = 'contenido nuevo de src\/a\.mjs'/, 'a small file is whole');
  const m = out.match(/src\/b\.mjs · \+400 -0 · lines (\d+)-(\d+)/), file = out.match(/(\S+\.txt)/)[1], kept = fs.readFileSync(file, 'utf8').split('\n');
  assert.match(kept[Number(m[1]) - 1], /^diff --git a\/src\/b\.mjs/);
  assert.match(kept[Number(m[2]) - 1], /linea399/);
  assert.match(out, /package-lock\.json · \+300 -0/); assert.doesNotMatch(out, /again/);
  assert.equal(trimOutput(bash('git diff', text, { session_id: 'diff' })), null, 'asked again: whole');
  assert.match(updated(trimOutput(bash('git status --short; git diff', ` M src/a.mjs\n${text}`, { session_id: 'diff2' }))).stdout, / M src\/a\.mjs\n[^]*Not shown here:/, 'a status before it stays');
  assert.match(updated(trimOutput(bash('git diff; git status --short', `${text} M src/a.mjs\n?? nuevo.mjs\n`, { session_id: 'diff3' }))).stdout, /The output ends:\n[^]*\?\? nuevo\.mjs/, 'and one after it is not lost in the last file');
});

test('15: the hook answers what Claude Code reads, and says nothing when there is nothing to cut or it cannot read the call', () => {
  const run = (input) => spawnSync(process.execPath, [path.join(SCRIPTS, 'hook-run.cjs'), path.join(SCRIPTS, 'output-hook.mjs')], { input, encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: home } });
  const o = JSON.parse(run(JSON.stringify(bash('npm test', passed(400).join('\n'), { session_id: 'spawn' }))).stdout);
  assert.equal(o.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.deepEqual([o.decision, o.continue], [undefined, undefined], 'it never stops anything');
  for (const input of [JSON.stringify(bash('ls', 'a')), '{"tool_name":"Bash"}', 'roto', JSON.stringify(hook('Read', { file_path: 'x' }, 'texto'))]) { const r = run(input); assert.deepEqual([r.status, r.stdout], [0, '']); }
});

test('15: Claude Code gets the output hook; an agent whose hooks cannot change an output does not', async () => {
  const { planHooks } = await load('install-hooks.mjs');
  const c = planHooks({}, { scripts: '/s/waymark/scripts' }).settings.hooks.PostToolUse;
  assert.deepEqual([c.length, c[0].matcher], [1, 'Bash|PowerShell|Read']); assert.match(c[0].hooks[0].command, /output-hook\.mjs"$/);
  assert.deepEqual(planHooks(planHooks({}, { scripts: '/s/waymark/scripts' }).settings, { scripts: '/s/waymark/scripts' }).steps, [], 'a second install changes nothing');
  for (const agent of ['codex', 'gemini', 'cursor', 'copilot', 'kiro', 'antigravity']) assert.doesNotMatch(JSON.stringify(planHooks({}, { scripts: '/s/waymark/scripts', agent }).settings), /output-hook/, agent);
});

test('15: the advice before a task counts what a task of that level adds, asks once in a window and never holds the message', async () => {
  const { brake } = await load('rule0-hook.mjs'), G = await load('lib/growth.mjs'), claude = await load('agents/claude.mjs');
  const d = fs.mkdtempSync(path.join(home, 'repo-')); spawnSync('git', ['init', '-q'], { cwd: d }); fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n');
  const three = 'agrega: 1. el total 2. el cupón 3. el recibo', state = path.join(home, 'brake.json'), at = (prompt, context, s) => brake({ cwd: d, session_id: s, prompt }, claude, { context }, state);
  assert.equal(at(three, 150000, 'g1'), null, '150k and a task that usually adds 60k: there is room');
  for (let i = 0; i < 5; i++) G.noteGrowth(2, 100000, 260000);
  assert.deepEqual(G.growthOf(2), { tokens: 160000, tasks: 5 }, 'measured on this machine');
  const o = at(three, 150000, 'g2');
  assert.equal(o.block, undefined);
  assert.match(o.line, /~150k[\s\S]*L2[\s\S]*~160k[\s\S]*5 tasks/);
  assert.match(o.line, /choice window[\s\S]*seguir en esta sesión[\s\S]*guardar y abrir una nueva/);
  assert.doesNotMatch(o.line, /compact/i);
  assert.equal(at(three, 152000, 'g2'), null, 'once');
  assert.match(at('agrega el total al recibo', 296000, 'g3').line, /seguir en esta sesión \(recommended/, 'a small one ends here');
  G.noteGrowth(1, 500000, 100000);
  assert.equal(G.growthOf(1).tasks, 0, 'a task that ended with less (a summary in between) says nothing of its size');
});

test('15: the limit can be set by the user, for all models or for one', async () => {
  const { contextLimit } = await load('lib/growth.mjs');
  assert.equal(contextLimit('claude-opus-5-6'), 300000);
  fs.writeFileSync(path.join(home, 'preferences.md'), '- Context limit: 250k\n- Context limit (opus): 400k\n');
  try { assert.deepEqual([contextLimit('claude-opus-5-6'), contextLimit('claude-sonnet-5-6'), contextLimit()], [400000, 250000, 250000]); } finally { fs.rmSync(path.join(home, 'preferences.md')); }
});

test('15: what the tool hook hands over fits in what the agent delivers, with each section it left out by its lines', async () => {
  const { fitted, CONTEXT_CAP } = await load('tool-hook.mjs');
  const procs = `# dept-x\n\n${Array.from({ length: 12 }, (_, i) => `### Tarea ${i}\n${'paso de la tarea. '.repeat(60)}`).join('\n\n')}\n`;
  const out = fitted(['antes', { dept: 'dept-x', text: procs, file: '/s/dept-x/procedures.md' }, 'después '.repeat(200)], 'hazme la tarea 9');
  assert.ok(CONTEXT_CAP < 10000 && out.length <= CONTEXT_CAP, String(out.length));
  assert.match(out, /^antes/); assert.match(out, /después\s*$/);
  const left = [...out.matchAll(/^- (Tarea \d+) · lines (\d+)-(\d+)$/gm)];
  assert.ok(left.length > 0);
  for (const [, name, from] of left) assert.equal(procs.split('\n')[from - 1], `### ${name}`);
  for (let i = 0; i < 12; i++) assert.ok(out.includes(`Tarea ${i}`), 'every section is there or named');
  const small = fitted(['a', { dept: 'dept-x', text: 'todo cabe', file: 'f' }], '');
  assert.match(small, /todo cabe/); assert.match(small, /counts as read/);
});

test('15: what the close asks for is handed whole once in a session; the next task of that level gets a line', async () => {
  const { packContext } = await load('tool-hook.mjs'), claude = await load('agents/claude.mjs'), P = await load('provenance.mjs'), K = await load('lib/packed.mjs');
  const d = fs.mkdtempSync(path.join(home, 'owed-')); spawnSync('git', ['init', '-q'], { cwd: d }); fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n');
  const t = path.join(home, 'owed.jsonl'), stamp = new Date().toISOString();
  fs.writeFileSync(t, [{ type: 'user', timestamp: stamp, message: { content: 'agrega el cupón, el envío y el recibo' } }, { type: 'assistant', timestamp: stamp, message: { id: 'm1', content: [{ type: 'text', text: 'Waymark → L2 · dept-backend · skills: ninguna' }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const edit = (f) => packContext({ session_id: 'ow', cwd: d, transcript_path: t, tool_name: 'Edit', tool_input: { file_path: path.join(d, f) } }, claude);
  const first = await edit('a.mjs');
  assert.match(first, /Way of working at L2/);
  P.appendRecord(d, { id: '2026-12-30 · T1', session: 'ow', at: new Date().toISOString(), cierre: 'Resultado: hecho', files: ['a.mjs'], commits: [], prompt: 'x' });
  const second = await edit('b.mjs');
  assert.doesNotMatch(second, /Way of working at L2/); assert.match(second, /same as the earlier L2 of this session/);
  assert.ok(second.length < first.length / 2);
  K.forgetKept('ow');
  P.appendRecord(d, { id: '2026-12-30 · T2', session: 'ow', at: new Date(Date.now() + 5).toISOString(), cierre: 'Resultado: hecho', files: ['b.mjs'], commits: [], prompt: 'x' });
  assert.match(await edit('c.mjs'), /Way of working at L2/, 'after a summary it is handed again');
});
