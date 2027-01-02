// Waymark 2.0.26 · points 6, 7 and 8 (docs/adr/0119): what is read when a session starts and a task closes says only what is true now: no commit asked for what stays out of git,
// no published task shown as pending, and each task named by what it did. Run: node --test tests/start-and-close.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-start-')), home = path.join(base, 'wm');
fs.mkdirSync(home);
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const P = await import(`file://${SCRIPTS}/provenance.mjs`), { leftLine } = await import(`file://${SCRIPTS}/rule0-hook.mjs`), { questionRecord } = await import(`file://${SCRIPTS}/stop-hook.mjs`);
const { tasks } = await import(`file://${SCRIPTS}/waymark.mjs`), { handover } = await import(`file://${SCRIPTS}/precedent.mjs`), { resumeText } = await import(`file://${SCRIPTS}/lib/resume.mjs`);

let n = 0, ids = 0;
const day = new Date().toLocaleDateString('sv');
const git = (d, a, env = {}) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.autocrlf=false', ...a], { cwd: d, encoding: 'utf8', env: { ...process.env, ...env } });
const repo = (wip = '') => {
  const d = path.join(base, `r${++n}`); fs.mkdirSync(path.join(d, '.waymark'), { recursive: true });
  fs.writeFileSync(path.join(d, 'a.mjs'), 'export const a = 1;\n'); fs.writeFileSync(path.join(d, '.gitignore'), '.waymark/\n');
  git(d, ['init', '-q']); git(d, ['add', '-A']); git(d, ['commit', '-q', '-m', 'x']);
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), `# Project\n\n## Work in progress\n${wip}\n## Identity\n- x\n`);
  return d;
};
const hook = (script, d, session, extra, lines = []) => {
  const t = path.join(base, `t${++n}.jsonl`); fs.writeFileSync(t, lines.flat().map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, script)], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: session, ...extra }), encoding: 'utf8', env: { ...process.env } });
  return JSON.parse(r.stdout || '{}');
};
const log = (d, ...rs) => fs.writeFileSync(path.join(d, '.waymark', 'provenance.jsonl'), rs.map((r) => JSON.stringify(r)).join('\n') + '\n');
const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();

// ---- 6 · commits ----
const at = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => ({ type: 'assistant', timestamp: at(), message: { content: [{ type: 'text', text }] } });
const call = (name, input) => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } }]; };
const close = (d, files, words, session = `s${++n}`) => {
  const lines = [{ type: 'user', uuid: `p${ids}`, timestamp: at(), message: { role: 'user', content: 'escribe esto en el plan' } }, say('Waymark → L1 · dept-devex · skills: ninguna'), call('Skill', { skill: 'dept-devex' }),
    ...files.map((f) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.appendFileSync(path.join(d, f), 'x\n'); return call('Edit', { file_path: path.join(d, f), old_string: 'a', new_string: 'b' }); })];
  const last = `${words}\n\n## Cierre · ${day} · T${++ids}\nResultado: hecho\nEvidencia: inferida del texto (check: leerlo)\nAprendido: x ← y`;
  hook('stop-hook.mjs', d, session, { hook_event_name: 'Stop', last_assistant_message: last }, [...lines, say(last)]);
  return { asked: leftLine(P.readRecords(P.projectHome(d).log), session) };
};
test('6: what the close says stays out of git is not asked for again, in that task or in the next ones', () => {
  const d = repo();
  assert.match(close(d, ['docs/plans/a.md'], 'Listo.').asked, /suggest them by function/, 'nothing was said: it is asked once');
  assert.doesNotMatch(close(d, ['docs/plans/a.md'], 'No hay commits que proponer: los planes se quedan fuera de git.').asked, /suggest/);
  assert.doesNotMatch(close(d, ['docs/plans/b.md'], 'Listo.').asked, /suggest/, 'another file of the same folder, in another session');
  const e = repo();
  assert.doesNotMatch(close(e, ['notas/a.md'], 'La carpeta `notas/` se queda fuera de git.').asked, /suggest/, 'named by its path');
});
test('6: counter-example — code git follows is asked for whatever was said, and a folder that git follows since is too', () => {
  const d = repo();
  assert.match(close(d, ['a.mjs', 'docs/plans/a.md'], 'No hay commits que proponer.').asked, /suggest/);
  git(d, ['add', 'docs']); git(d, ['commit', '-q', '-m', 'docs']);
  assert.match(close(d, ['docs/plans/a.md'], 'Listo.').asked, /suggest/);
  const e = repo();
  assert.match(close(e, ['src/nuevo.mjs'], 'La memoria queda fuera de git.').asked, /suggest/, 'the words speak of something else');
});

// ---- 7 · what is already done ----
const T = (k) => `2026-12-29 · T${k}`;
const rec = (k, h, result, learned, more = {}) => ({ id: T(k), agent: 'claude', at: ago(h), session: `x${k}`, prompt: `tarea ${k}`, outcome: { result }, cierre: `## Cierre · ${T(k)}\nResultado: ${result}\nAprendido: ${learned}`, ...more });
const commit = (d, k, h) => { fs.appendFileSync(path.join(d, 'a.mjs'), `// ${k}\n`); git(d, ['commit', '-q', '-am', `feat: ${k}\n\nWaymark-Task: ${T(k)}`], { GIT_COMMITTER_DATE: ago(h), GIT_AUTHOR_DATE: ago(h) }); return git(d, ['rev-parse', 'HEAD']).stdout.trim(); };
const tag = (d, name, h) => git(d, ['tag', '-a', name, '-m', name], { GIT_COMMITTER_DATE: ago(h) });
const start = (d) => hook('session-hook.mjs', d, `n${++n}`, { hook_event_name: 'SessionStart', source: 'startup' }).hookSpecificOutput?.additionalContext || '';
const LEFT = 'a ← b; sigue: push, CI en verde, PR a `develop` y `main`, firma y tag';
test('7: an open task that only waited for its release leaves by itself when a release holds it, and it is said once', () => {
  const d = repo(`- ▶ [${T(2)}] ${LEFT}\n- ▶ [${T(4)}] ${LEFT}\n`);
  commit(d, 2, 50); tag(d, 'v1.0.0', 40); commit(d, 4, 30);
  log(d, rec(2, 49, 'parcial', LEFT), rec(4, 29, 'parcial', LEFT));
  const card = start(d);
  assert.match(card, /Closed by themselves[^\n]*T2 \(published in v1\.0\.0\)/); assert.match(card, /Open tasks \(▶\): 2026-12-29 · T4 /, 'its commit is in no release');
  assert.match(fs.readFileSync(path.join(d, '.waymark', 'history.md'), 'utf8'), /\[2026-12-29 · T2\]/, 'the line is kept in the history');
  assert.doesNotMatch(fs.readFileSync(path.join(d, '.waymark', 'tasks.md'), 'utf8'), /T2 · en curso/);
  assert.doesNotMatch(start(d), /Closed by themselves/);
});
test('7: counter-example — a task with work left stays, released or not', () => {
  const d = repo(`- ▶ [${T(2)}] a ← b; sigue: el punto 3 y el tag\n- ▶ [${T(3)}] ✔1 la API · ▶2 la pantalla\n`);
  commit(d, 2, 50); commit(d, 3, 49); tag(d, 'v1.0.0', 40);
  log(d, rec(2, 49, 'parcial', 'a ← b; sigue: el punto 3 y el tag'), rec(3, 48, 'parcial', '✔1 la API · ▶2 la pantalla'));
  const card = start(d);
  assert.match(card, /Open tasks \(▶\): 2026-12-29 · T2, T3/); assert.doesNotMatch(card, /Closed by themselves/);
});
test('7: a task whose steps another one took up leaves for it; one with a step nobody took stays', () => {
  const d = repo(`- ▶ [${T(5)}] ✔1 punto 16 · ▶2 punto 25 · 3 punto 24\n- ▶ [${T(6)}] ✔1 punto 1 · ▶2 punto 99\n`);
  log(d, rec(5, 20, 'bloqueado', '✔1 punto 16 · ▶2 punto 25 · 3 punto 24'), rec(6, 19, 'parcial', '✔1 punto 1 · ▶2 punto 99'), rec(7, 10, 'hecho', 'c ← d; ✔1 punto 25 · ▶2 punto 24, con el usuario delante'));
  const card = start(d);
  assert.match(card, /T5 \(goes on in 2026-12-29 · T7\)/); assert.match(card, /Open tasks \(▶\): 2026-12-29 · T6 /);
});
test('7: the handoff of a finished task goes when its release is out and another task closed since; before, it stays', () => {
  const d = repo(), relay = path.join(d, '.waymark', 'next-prompt.md'), learned = 'c ← d; ✔1 punto 25 · ▶2 punto 24', write = (r) => fs.writeFileSync(relay, `<!-- handoff · ${r.id} · ${r.at} -->\nRelevo de ${r.id} · hecho\nAprendido: ${learned}\n`);
  const done = rec(7, 30, 'hecho', learned, { commits: [commit(d, 7, 31)] });
  log(d, done); write(done);
  assert.match(start(d), /Handoff/, 'no release yet');
  tag(d, 'v1.0.0', 20);
  assert.match(start(d), /Handoff/, 'released, and nothing closed after it');
  log(d, done, rec(8, 10, 'hecho', 'e ← f'));
  assert.doesNotMatch(start(d), /Handoff/); assert.equal(fs.existsSync(relay), false);
  const half = rec(9, 30, 'parcial', learned, { commits: done.commits }); log(d, half, rec(8, 10, 'hecho', 'e ← f')); write(half);
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), `# Project\n\n## Work in progress\n- ▶ [${T(9)}] ${learned}\n`);
  assert.match(start(d), /Handoff/, 'counter-example: the task is not finished');
});

// ---- 8 · names and lists ----
const BG = 'Background (from the session that started this one):\nWaymark es una cadena de suministro para el trabajo con agentes.\n\nTask: termina los puntos 25 y 26';
test('8: a notice of the app is no question of the user: none is recorded, and the old ones are not listed', () => {
  const turn = (prompt) => ({ found: true, prompt, texts: ['Waymark → Q · dept-devex · skills: ninguna', 'La sesión terminó bien y no queda nada pendiente de tu parte en este momento.'], tools: [] });
  assert.equal(questionRecord(turn('<side-sessions-event>None of the sessions you started is working now</side-sessions-event>')), null);
  assert.equal(questionRecord(turn('<ci-monitor-event>green</ci-monitor-event>')), null);
  assert.ok(questionRecord(turn('¿qué es <side-sessions-event>?')), 'counter-example: the user asks about it');
  const d = repo(); log(d, rec(1, 5, 'hecho', 'a ← b'), { kind: 'Q', at: ago(2), prompt: '<side-sessions-event>None of the sessions', answer: 'x' }, { kind: 'Q', at: ago(1), prompt: '¿por dónde voy?', answer: 'y' });
  const md = P.tasksMarkdown(P.projectHome(d)); assert.doesNotMatch(md, /side-sessions/); assert.match(md, /último cierre: 1 [^]*¿por dónde voy\?/);
});
test('8: a task is named by the title of its close; one another session started, by what it learned and never by its background', () => {
  const titled = rec(1, 5, 'hecho', 'a ← b', { prompt: BG, cierre: `## Cierre · ${T(1)} · Ningún cierre se pierde\nResultado: hecho\nAprendido: a ← b` });
  const plain = rec(2, 4, 'hecho', 'el juez sale por un riesgo nombrado ← dos sesiones; siguiente: punto 15', { prompt: BG }), own = rec(3, 3, 'hecho', 'c ← d', { prompt: 'arregla el total' });
  const d = repo(); log(d, titled, plain, own);
  for (const text of [P.tasksMarkdown(P.projectHome(d)), tasks(d), resumeText(P.projectHome(d), [titled, plain, own, rec(4, 1, 'hecho', 'z ← w')])]) {
    assert.match(text, /Ningún cierre se pierde/); assert.match(text, /el juez sale por un riesgo nombrado/); assert.match(text, /arregla el total/); assert.doesNotMatch(text, /Background \(from/);
  }
  assert.match(handover(titled), /"Ningún cierre se pierde"/); assert.doesNotMatch(handover(plain), /Background/);
  assert.match(tasks(d, T(1)), /Background \(from/, 'the record keeps what was asked, whole');
});
test('8: a task nobody closed is one line, its newest turn, with how many it had', () => {
  const open = (h, prompt, session = 'u') => ({ kind: 'unevaluated', agent: 'claude', at: ago(h), session, prompt, cause: 'unevaluated:deferred: no Cierre yet, the task is still open' });
  const d = repo(); log(d, rec(1, 9, 'hecho', 'a ← b'), open(5, 'maximizo la terminal'), open(4, 'maximizo la terminal'), open(3, 'maximizo la terminal'), open(2, 'otra cosa'));
  const rows = P.tasksMarkdown(P.projectHome(d)).split('\n').filter((l) => l.startsWith('- not evaluated'));
  assert.equal(rows.length, 2, rows.join('\n')); assert.match(rows[0], /maximizo la terminal.*\(3 turns\)/); assert.match(rows[1], /otra cosa/);
});
