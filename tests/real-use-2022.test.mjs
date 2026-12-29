// Waymark 2.0.24 · the testigos that failed in the real use of 2.0.22 with the work done (docs/adr/0084): the shapes that fooled each detector. Synthetic copies of
// real-use patterns (ADR 0042). Run: node --test tests/real-use-2022.test.mjs
import './helpers/isolate.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
process.env.WAYMARK_REVIEW_MODE = 'always';
const S = await import(`file://${SCRIPTS}/stop-hook.mjs`);
const T = await import(`file://${SCRIPTS}/transcript.mjs`);
const R = await import(`file://${SCRIPTS}/runs.mjs`);
const codex = await import(`file://${SCRIPTS}/agents/codex.mjs`);

let n = 0;
const prompt = (text) => ({ type: 'user', uuid: `p${++n}`, message: { role: 'user', content: text } });
const say = (text) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const call = (name, input, out = 'ok', failed = false) => { const id = `t${++n}`; return [{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: failed }] } }]; };
const sh = (command, out, failed) => call('Bash', { command }, out, failed);
const edit = (file_path, extra = {}) => call('Edit', { file_path, old_string: 'const a = 1;', new_string: 'const a = 2;', ...extra });
const WEB = '/work/web', API = '/work/api';
const FILES = [`${WEB}/src/a.ts`, `${API}/src/b.ts`];
const repoOf = (p) => { const x = String(p).replace(/\\/g, '/'); return x.includes('/work/api') ? API : x.includes('/work/web') ? WEB : null; };
const CIERRE = (r = 'hecho') => `## Cierre · 2026-12-29 · T1\nResultado: ${r}\nEvidencia: inferida de las pruebas (check: ábrelo)\nAprendido: x ← y`;
function steps(lines, { level = 3, result, files = FILES } = {}) {
  const turn = T.currentTurn([prompt('mejora los pedidos'), say(`Waymark → L${level} · dept-backend · skills: code-review`), ...call('Skill', { skill: 'dept-backend' }), ...lines.flat()]);
  const g = S.cierreGaps(turn, CIERRE(result), turn.tools, [turn.prompt], { cwd: WEB, root: WEB, repoOf, gitChanged: files, ids: { next: '2026-12-29 · T1', known: new Set() }, decisions: [] });
  return Object.fromEntries(g.steps.map((s) => [s.id, !s.applies ? 'na' : s.pass ? 'ok' : JSON.stringify(s.why)]));
}
const edits = () => [edit(FILES[0]), edit(FILES[1])];

test('suite: a whole run with its output redirected or piped is the whole suite; a file, a folder or a filter is not', () => {
  for (const c of ['pnpm exec vitest run 2>&1 | tail -5', 'timeout 500 pnpm exec vitest run > "$S/all.log" 2>&1', 'pnpm exec vitest run --reporter=json --outputFile="x.json" >/dev/null 2>&1', 'npm test', 'pnpm exec vitest run src/a.spec.ts; pnpm exec vitest run', 'node --test tests/*.test.mjs'])
    assert.equal(S.runsWholeSuite(c), true, c);
  for (const c of ['pnpm exec vitest run src/a.spec.ts 2>&1', 'pnpm exec vitest run -t "crea"', 'pnpm exec vitest related src/a.ts --run', 'npx jest --testNamePattern=x', 'ng test --watch=false --include=src/a.spec.ts', 'pnpm run build', 'npx ng test --include src/a.spec.ts'])
    assert.equal(S.runsWholeSuite(c), false, c);
  assert.deepEqual(S.testTargets('pnpm exec vitest run src/a.spec.ts > "$S/t.log" 2>&1'), ['src/a.spec.ts']);
  assert.equal(steps([edits(), sh('pnpm exec vitest run 2>&1 | tail -4', 'Tests  9 passed')]).suite, 'ok');
  assert.match(steps([edits(), sh('pnpm exec vitest run src/a.spec.ts 2>&1', 'Tests  1 passed')]).suite, /whole suite was not run/);
});

test('build: two builds of two repositories in one command count for both', () => {
  const both = sh('pnpm run build 2>&1 | tail -3; cd ../api; pnpm run build 2>&1 | tail -3', 'done');
  assert.equal(steps([edits(), both]).build, 'ok');
  assert.match(steps([edits(), sh('pnpm run build 2>&1 | tail -3', 'done')]).build, /none: api/, 'counter-example: one repository has none');
});

test('build: a change made by a script no command names (python "$TEMP/e.py") does not leave the build without a place', () => {
  assert.equal(steps([sh('python "$TEMP/e1.py"'), sh('pnpm run build > "$S/b.log" 2>&1; echo $?; cd ../api; pnpm run build', '0')]).build, 'ok');
});

test('a file that is no code (a scratch .tmp, a folder removed) written after the gates leaves them standing', () => {
  const gates = sh('pnpm exec tsc --noEmit && pnpm run build && pnpm exec vitest run && cd ../api && pnpm run build', 'ok');
  const later = sh("rm -rf .perf-dist; cat > eyes5.tmp <<'EOF'\nconst t = 1;\nEOF\ncat eyes5.tmp");
  const s = steps([edits(), gates, later]);
  assert.deepEqual([s.gate, s.suite, s.build], ['ok', 'ok', 'ok']);
  const code = steps([edits(), gates, sh("sed -i 's/a/b/' src/a.ts")]);
  assert.match(code.gate, /no typecheck/, 'counter-example: a changed code file does need them again');
  assert.match(steps([edits(), gates, sh('python e.py && rm e.py')]).gate, /no typecheck/, 'counter-example: a script that removes itself');
  assert.match(steps([edits(), gates, sh('git checkout -- src/a.ts')]).gate, /no typecheck/, 'counter-example: git put back a file');
});

test('shellTargets: the files a command names to write, null when it cannot tell', () => {
  assert.deepEqual(R.shellTargets('cat > a.tmp <<EOF\nx\nEOF'), ['a.tmp']);
  assert.deepEqual(R.shellTargets('rm -rf .out && mv a.ts src/b.ts'), ['.out', 'a.ts', 'src/b.ts']);
  assert.deepEqual(R.shellTargets("sed -i 's/x/y/' src/a.ts"), ['src/a.ts']);
  assert.equal(R.shellTargets('git checkout -- src/a.ts'), null);
  assert.equal(R.shellTargets("python - <<'EOF'\nopen(p,'w').write(s)\nEOF"), null);
  assert.equal(R.shellTargets('rm -rf "$D"'), null);
  assert.equal(R.shellTargets('python e.py && rm e.py'), null, 'what the script wrote is not in the command');
  assert.equal(R.mutatesFiles('cat > "$PWD/src/a.ts" <<EOF\nx\nEOF'), true);
  assert.equal(R.mutatesFiles('npm test > "$S/t.log"'), false);
});

test('a task left bloqueado owes no final gate yet: suite, build and red-first wait for the turn that closes it', () => {
  const s = steps([edits(), edit(`${WEB}/src/a.spec.ts`, { new_string: "it('x', () => {})" })], { result: 'bloqueado (lo cortaste por cuota)', files: [...FILES, `${WEB}/src/a.spec.ts`] });
  assert.deepEqual([s.suite, s.build, s.red], ['na', 'na', 'na']);
  assert.notEqual(steps([edits()]).suite, 'na', 'counter-example: a task closed as done owes them');
});

test('a repository dotfile (.gitignore) is no code: it owes no gate', () => {
  assert.equal(steps([edit(`${WEB}/.gitignore`)], { level: 1, files: [`${WEB}/.gitignore`] }).gate, 'na');
});

test('red first: a spec written by a script counts as red when a run that names it failed', () => {
  const spec = `${WEB}/src/a.spec.ts`, files = [FILES[0], spec], write = sh("python - <<'EOF'\np='src/a.spec.ts'\nopen(p,'w').write(s)\nEOF");
  const red = steps([write, sh('pnpm exec vitest run src/a.spec.ts 2>&1 | tail', ' FAIL  src/a.spec.ts > x\n Tests  1 failed'), edit(FILES[0]), sh('pnpm exec vitest run src/a.spec.ts', 'Tests  1 passed')], { files });
  assert.equal(red.red, 'ok');
  assert.notEqual(steps([write, edit(FILES[0]), sh('pnpm exec vitest run src/a.spec.ts', 'Tests  1 passed')], { files }).red, 'ok', 'counter-example: never seen red');
  assert.notEqual(steps([write, edit(FILES[0]), sh('pnpm exec vitest run 2>&1', ' ✓ src/a.spec.ts (2 tests)\n FAIL  src/b.spec.ts > y\n Tests  1 failed')], { files }).red, 'ok', 'counter-example: named among the passing files');
});

// ---- Codex inside VS Code (0.169): no CommandExecution item; the commands are in the `exec` call and its output ----
const row = (type, payload, ts = '2026-12-18T10:00:00Z') => ({ type, timestamp: ts, payload });
const exec = (id, input, out) => [row('response_item', { type: 'custom_tool_call', name: 'exec', call_id: id, input }), row('response_item', { type: 'custom_tool_call_output', call_id: id, output: out.map((o) => ({ type: 'input_text', text: typeof o === 'string' ? o : JSON.stringify(o) })) })];
const tools = (lines) => { const t = T.sessionTools(lines); return t.map((x) => [x.name, x.input.command || x.input.skill || x.input.file_path, !!x.error]); };
test('codex in VS Code: the commands of an exec call are read from the call and its output, with their exit', () => {
  const lines = codex.toLines([
    ...exec('c1', 'const r=await Promise.allSettled([\ntools.exec_command({cmd:"Get-Content -Raw \'C:/s/dept-frontend/SKILL.md\'"}),\ntools.exec_command({cmd:"pnpm exec tsc --noEmit",workdir:"../api",yield_time_ms:1000})\n]);', ['Script completed\n', { i: 0, result: { status: 'fulfilled', value: { exit_code: 0, output: 'x' } } }, { i: 1, result: { status: 'fulfilled', value: { exit_code: 2, output: 'error TS1' } } }]),
    ...exec('c2', 'const r=await tools.exec_command({cmd:"pnpm exec vitest run"});text(JSON.stringify(r))', ['Script completed\n', { session_id: 7, output: 'running' }]),
    ...exec('c3', 'const r=await tools.write_stdin({session_id:7,chars:""});text(JSON.stringify(r))', ['Script completed\n', { exit_code: 1, output: 'Tests  1 failed' }]),
  ]);
  assert.match(T.sessionTools(lines).at(-1).out, /running[\s\S]*1 failed/, 'what it printed in pieces is one output');
  assert.deepEqual(tools(lines), [['Skill', 'dept-frontend', false], ['Bash', "Get-Content -Raw 'C:/s/dept-frontend/SKILL.md'", false], ['Bash', 'cd "../api" && pnpm exec tsc --noEmit', true], ['Bash', 'pnpm exec vitest run', true]]);
});
test('codex in VS Code: a command whose exit was never seen is not recorded; one whose script printed plain text is judged by that text', () => {
  const lines = codex.toLines([...exec('c1', 'await tools.exec_command({cmd:"pnpm run build"})', [{ session_id: 9, output: 'building' }]), ...exec('c2', 'const r=await tools.exec_command({cmd:"npx vitest run"});text(r.output)', ['Script completed\n', ' Tests  2 failed | 1 passed'])]);
  assert.deepEqual(tools(lines).map((x) => x[1]), ['npx vitest run']);
  assert.match(T.sessionTools(lines)[0].out, /2 failed/);
});
test('codex: where the rollout has CommandExecution items the exec call adds nothing (no command counted twice)', () => {
  const lines = codex.toLines([row('event_msg', { type: 'item_completed', item: { type: 'CommandExecution', id: 'x', command: ['pwsh', '-Command', 'npm test'], exit_code: 0, aggregated_output: '' } }), ...exec('c1', 'await tools.exec_command({cmd:"npm test"})', [{ exit_code: 0, output: '' }])]);
  assert.deepEqual(tools(lines), [['Bash', 'npm test', false]]);
});
test('codex: a number typed in the chat picks that option of the window that closed; its note waits once and leaves the options in the chat', () => {
  const ask = [row('response_item', { type: 'function_call', name: 'request_user_input_async', call_id: 'q1', arguments: JSON.stringify({ questions: [{ title: '¿Cómo?', options: ['Backoff (Recomendado)', 'Cola'] }] }) }), row('response_item', { type: 'function_call_output', call_id: 'q1', output: '{"accepted":true}' })];
  const reply = (text) => codex.toLines([...ask, row('event_msg', { type: 'item_completed', turn_id: 't', item: { type: 'UserMessage', id: 'u', content: [{ type: 'text', text }] } })]).find((l) => l.toolUseResult?.answers)?.toolUseResult.answers['¿Cómo?'];
  assert.equal(reply('2'), 'Cola');
  assert.equal(reply('la opción 1 porfa'), 'Backoff (Recomendado)');
  assert.equal(reply('hazlo en 2 pasos'), 'hazlo en 2 pasos', 'counter-example: a number inside a sentence is no pick');
  const note = codex.note('/s');
  assert.doesNotMatch(note, /no sleep, no wait/);
  assert.match(note, /60 s/); assert.match(note, /numbered/);
});

// ---- the marks still wrong when the same tasks were judged again on 2026-12-29 ----
test('a script that names only documents, or files of another folder through a variable, changed no code; one that names code, or builds its path, did', () => {
  const py = (body) => `cd /work/web; python - <<'E'\ndef ed(p, a, b):\n  s = open(p).read(); open(p, 'w').write(s.replace(a, b))\n${body}\nE`;
  const after = (command) => steps([edits(), sh('pnpm run build; cd ../api; pnpm run build', 'done'), sh('pnpm exec vitest run', 'Tests  9 passed'), sh(command)]);
  for (const c of [py("ed('docs/adr/0042-x.md', '- a', '- b')"), "for f in measure flow; do sed -i 's/x/y/' ~/ego/walk/$f.mjs; done"]) { const r = after(c); assert.equal(r.build, 'ok', c); assert.equal(r.gate, 'ok', c); assert.equal(r.suite, 'ok', c); }
  for (const c of [py("ed('src/a.ts', 'x', 'y')"), py("ed('docs/x.md', 'a', 'b'); ed('src/' + name + '.ts', 'x', 'y')"), py("for p in glob('src/*'): ed(p, 'x.md', 'y')"), "for f in a b; do sed -i 's/x/y/' src/$f.ts; done", "sed -i 's/x/y/' /work/web/src/$f.ts"]) assert.notEqual(after(c).build, 'ok', c);
});

test('a repository where only a spec changed owes no build; its code does', () => {
  const only = [`${API}/src/b.spec.ts`], run = sh('cd /work/api && pnpm exec tsc --noEmit && pnpm exec vitest run', 'Tests  9 passed');
  assert.equal(steps([edit(FILES[0]), edit(only[0]), run, sh('pnpm run build', 'done')], { files: [FILES[0], ...only] }).build, 'ok', 'the other repository was built');
  assert.equal(steps([edit(only[0]), run], { files: only }).build, 'na');
  assert.match(steps([edit(FILES[0]), edit(FILES[1]), run, sh('pnpm run build', 'done')]).build, /api/, 'counter-example');
});

test('a file whose line endings alone changed is not a change of the task, nor with a snapshot of an older version', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), { createHash } = await import('node:crypto'), P = await import(`file://${SCRIPTS}/provenance.mjs`), { spawnSync } = await import('node:child_process');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-eol-')), f = path.join(d, 'a.ts'), git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd: d });
  try {
    git('init', '-q'); fs.writeFileSync(f, 'one\r\n'); git('add', '.'); git('commit', '-qm', 'a'); fs.writeFileSync(f, 'one\r\ntwo\r\n');
    const before = P.gitSnapshot(d), key = Object.keys(before.files)[0], old = { ...before, files: { [key]: createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16) } };
    assert.deepEqual(P.snapshotDiff(old, P.gitSnapshot(d)), [], 'the hash an older version kept');
    fs.writeFileSync(f, 'one\ntwo\n');
    assert.deepEqual(P.snapshotDiff(before, P.gitSnapshot(d)), []);
    git('add', '.'); git('commit', '-qm', 'b'); assert.deepEqual(P.snapshotDiff(before, P.gitSnapshot(d)), [], 'committed too');
    fs.writeFileSync(f, 'one\ntwo!\n'); assert.equal(P.snapshotDiff(before, P.gitSnapshot(d)).length, 1, 'counter-example: its text changed');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('another session is named only while it is alive: its transcript moved lately; a bench that measures a folder of the project opens no turn in it', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), P = await import(`file://${SCRIPTS}/provenance.mjs`), d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-open-')), t = path.join(d, 't.jsonl');
  try {
    fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n'); fs.writeFileSync(t, '{}');
    P.markOpen(d, 'other', 'pedido', new Date(), 'claude', null, t);
    assert.equal(P.otherOpen(d, 'me').length, 1);
    fs.utimesSync(t, new Date(Date.now() - 40 * 60000), new Date(Date.now() - 40 * 60000)); assert.equal(P.otherOpen(d, 'me').length, 0, 'closed, or left');
    P.markOpen(d, 'old', 'pedido', new Date(), 'claude'); assert.equal(P.otherOpen(d, 'me').length, 1, 'an agent that names no transcript is told as before');
    process.env.WAYMARK_NO_OPEN = '1'; P.markOpen(d, 's-bench', 'x', new Date(), 'claude'); delete process.env.WAYMARK_NO_OPEN;
    assert.ok(!P.readOpen || !('s-bench' in JSON.parse(fs.readFileSync(path.join(d, '.waymark', 'open.json'), 'utf8'))));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
  for (const f of ['bench/reference.mjs', 'skills/waymark/scripts/external-corpus.mjs']) assert.match(fs.readFileSync(path.join(SCRIPTS, '..', '..', '..', f), 'utf8'), /WAYMARK_NO_OPEN/, f);
});

test('a spec a script wrote has its place: before the code and seen red it is proven, after the code it is recorded and no red is asked; never run red before, it still is', () => {
  const spec = `${WEB}/src/a.spec.ts`, write = `cat > "$S/s.py" <<'E'\np = 'src/a.spec.ts'\ns = open(p).read()\nopen(p, 'w').write(s + \"\"\"it('nuevo', () => {});\"\"\")\nE\npython "$S/s.py"`;
  const run = (out, bad) => sh('pnpm exec vitest run src/a.spec.ts', out, bad), red = (...x) => steps(x, { files: [FILES[0], spec], level: 2 }).red;
  assert.equal(red(sh(write), run('Tests  1 failed', true), edit(FILES[0]), run('Tests  1 passed')), 'ok');
  assert.equal(red(edit(FILES[0]), sh(write), run('Tests  1 passed')), 'ok', 'written after the code: nothing to see red in the tree');
  assert.match(red(sh(write), edit(FILES[0]), run('Tests  1 passed')), /never ran before the code/, 'counter-example');
});

test('a commit in a temporary copy is asked for no trailer; one of the project, also from another folder, is', async () => {
  const os = await import('node:os'), H = await import(`file://${SCRIPTS}/tool-hook.mjs`), tmp = path.join(os.tmpdir(), 'copy').replace(/\\/g, '/');
  const asks = (command) => !!H.missingTrailer(command, `tr-${++n}`, WEB, '');
  for (const c of [`cd ${tmp} && git add -A && git commit -m "x"`, `git -C ${tmp} commit -m "x"`, 'cd /tmp/ci && git -c user.name=t commit -q -m "x"']) assert.equal(asks(c), false, c);
  for (const c of ['git commit -m "x"', 'cd src && git commit -m "x"', `git -C ${WEB} commit -m "x"`, 'git -C ../api commit -m "x"']) assert.equal(asks(c), true, c);
});
