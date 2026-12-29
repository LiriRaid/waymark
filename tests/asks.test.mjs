// Waymark 2.0.23 · the pre-tool hook asks and never blocks (docs/adr/0079), and what the agent decides is said, not asked (docs/adr/0080). Synthetic copies of the
// calls of the real use (ADR 0042). Run: node --test tests/asks.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-asks-')), home = path.join(base, 'home');
process.env.WAYMARK_HOME = home;
after(() => fs.rmSync(base, { recursive: true, force: true }));
const A = await import(`file://${SCRIPTS}/lib/asks.mjs`);
const { optionsLint } = await import(`file://${SCRIPTS}/provenance/derive.mjs`);
const { decidedIn } = await import(`file://${SCRIPTS}/transcript.mjs`);

let n = 0;
const repo = (name) => { const d = path.join(base, `w${++n}`, name); fs.mkdirSync(path.join(d, '.waymark'), { recursive: true }); spawnSync('git', ['init', '-q'], { cwd: d }); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Identity\n- Stack: test\n'); fs.writeFileSync(path.join(d, '.env'), 'X=1\n'); fs.writeFileSync(path.join(d, 'a.mjs'), 'x\n'); return d; };
const user = (content) => ({ type: 'user', uuid: `u${++n}`, timestamp: new Date().toISOString(), message: { role: 'user', content } });
const say = (text) => ({ type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text }] } });
const result = (id, content, is_error = false) => ({ type: 'user', timestamp: new Date().toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
const use = (id, name, input) => ({ type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'tool_use', id, name, input }] } });
// One call through the real hook, as the agent runs it; every test has its own WAYMARK_HOME, so they run at once. → the hook's output fields.
const homeOf = (cwd) => path.join(path.dirname(cwd), 'home');
const call = (cwd, session, lines, name, input, { id = `t${++n}`, agent, at = homeOf(cwd) } = {}) => new Promise((resolve, reject) => {
  const transcript = path.join(base, `${session}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const p = spawn(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs'), ...(agent ? ['--agent', agent] : [])], { env: { ...process.env, WAYMARK_HOME: at } });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('error', reject);
  p.on('close', () => { try { resolve({ id, ...((out ? JSON.parse(out) : {}).hookSpecificOutput || {}) }); } catch (e) { reject(e); } });
  p.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', cwd, session_id: session, transcript_path: transcript, tool_name: name, tool_input: input, tool_use_id: id }));
});

describe('the pre-tool hook asks and never blocks', { concurrency: 4 }, () => {
const picked = (question, chosen) => [use(`q${++n}`, 'AskUserQuestion', { questions: [] }), { ...result(`q${n}`, 'answered'), toolUseResult: { questions: [{ question, options: ['Solo esta tarea', 'Esta sesión', 'Siempre este nombre de archivo', 'No'].map((label) => ({ label })) }], answers: { [question]: chosen } } }];
test('a secret file is asked in the choice window, with how long the yes lasts: this task, this session, always or no', async () => {
  const cmd = { command: 'cat .env' }, lines = [user('mide la consulta'), say('Waymark → L1 · dept-data')];
  for (const [chosen, here, elsewhere] of [['Solo esta tarea', undefined, 'deny'], ['Esta sesión', undefined, 'deny'], ['Siempre este nombre de archivo', undefined, undefined], ['No', 'deny', 'deny']]) {
    const cwd = repo('front'), key = `s-env-${n}`, first = await call(cwd, key, lines, 'Bash', cmd);
    assert.equal(first.permissionDecision, 'deny'); assert.match(first.permissionDecisionReason, /options are exactly: Solo esta tarea · Esta sesión · Siempre este nombre de archivo · No[^]*run the same one again/);
    const question = `¿Leo el .env? ${first.permissionDecisionReason.match(/Sensitive allow: [^"]+/)[0]}`;
    assert.equal((await call(cwd, key, [...lines, ...picked(question, chosen)], 'Bash', cmd)).permissionDecision, here, chosen);
    if (chosen !== 'Solo esta tarea') assert.equal((await call(cwd, `${key}-b`, lines, 'Bash', cmd)).permissionDecision, elsewhere, `${chosen}: another session`);
  }
});

test('several secret files are several questions of one window, and the rest of the command is asked after, in the prompt', async () => {
  const cwd = repo('front'), lines = [user('mide'), say('Waymark → L1 · dept-devops')], cmd = { command: 'cat .env .env.production && git push origin main' };
  fs.writeFileSync(path.join(cwd, '.env.production'), 'K=1\n'); fs.appendFileSync(path.join(cwd, '.waymark', 'memory.md'), '\n## Conventions\n- Push: el usuario\n');
  const first = await call(cwd, 's-many', lines, 'Bash', cmd);
  assert.match(first.permissionDecisionReason, /one question for each in the same window \([^)]*\/\.env"[^)]*\.env\.production"/);
  const names = [...first.permissionDecisionReason.matchAll(/"(Sensitive allow: [^"]+)"/g)].map((m) => m[1]), both = [...new Set(names)].filter((x) => /\.env(?:\.production)?$/.test(x));
  const after = await call(cwd, 's-many', [...lines, ...both.flatMap((q) => picked(q, 'Esta sesión'))], 'Bash', cmd);
  assert.equal(after.permissionDecision, 'ask'); assert.match(after.permissionDecisionReason, /git push/);
});

test('a command that ran and failed was approved; a refusal is not, and the call is asked again', async () => {
  const cwd = repo('front'), lines = [user('mide'), say('Waymark → L1 · dept-data')], cmd = { command: `ego-browser nodejs -e "await page.goto('https://a.example.org/')"` };
  const a = await call(cwd, 's-fail', lines, 'Bash', cmd);
  assert.equal((await call(cwd, 's-fail', [...lines, use(a.id, 'Bash', cmd), result(a.id, 'Exit code 1', true)], 'Bash', cmd)).permissionDecision, undefined);
  for (const [i, no] of ["The user doesn't want to proceed with this tool use. The tool use was rejected", 'Waymark · El agente quiere abrir a.example.org'].entries()) {
    const b = await call(cwd, `s-no${i}`, lines, 'Bash', cmd);
    assert.equal((await call(cwd, `s-no${i}`, [...lines, use(b.id, 'Bash', cmd), result(b.id, no, true)], 'Bash', cmd)).permissionDecision, 'ask', no.slice(0, 30));
  }
});

test('another repository is asked once per project, for good; a refusal keeps nothing', async () => {
  const cwd = repo('front'), api = repo('shop-api'), lines = [user('arregla la lista'), say('Waymark → L1 · dept-frontend\nDecidí: arreglar el servicio ← ahí nace')], edit = { command: `git -C ${path.relative(cwd, api).replace(/\\/g, "/")} stash list && sed -i s/x/y/ a.mjs` };
  const a = await call(cwd, 's-r1', lines, 'Bash', edit);
  assert.equal(a.permissionDecision, 'ask');
  assert.match(a.permissionDecisionReason, /shop-api/);
  const refused = [...lines, use(a.id, 'Bash', edit), result(a.id, "The user doesn't want to proceed with this tool use.", true)];
  const b = await call(cwd, 's-r1', refused, 'Bash', edit);
  assert.equal(b.permissionDecision, 'ask', 'refused: a retry never slips through');
  await call(cwd, 's-r1', [...refused, use(b.id, 'Bash', edit), result(b.id, 'ok')], 'Read', { file_path: path.join(cwd, 'a.mjs') });
  assert.equal((await call(cwd, 's-r2', lines, 'Bash', edit)).permissionDecision, undefined, 'another session of the project');
  assert.equal((await call(repo('other'), 's-r3', lines, 'Bash', edit, { at: homeOf(cwd) })).permissionDecision, 'ask', 'counter-example: another project');
});

test('a change with nothing decided yet runs, and the agent is told once; with a "Decidí:" line it is told nothing', async () => {
  const cwd = repo('front'), edit = { file_path: path.join(cwd, 'a.mjs'), old_string: 'x', new_string: 'y' };
  const lines = [user('agrega reintentos'), say('Waymark → L2 · dept-backend')];
  const a = await call(cwd, 's-d1', lines, 'Edit', edit);
  assert.equal(a.permissionDecision, undefined, 'never stopped');
  assert.match(a.additionalContext, /has said no decision yet/);
  assert.doesNotMatch((await call(cwd, 's-d1', lines, 'Edit', edit)).additionalContext || '', /has said no decision yet/, 'once per prompt');
  const said = [lines[0], say('Waymark → L2 · dept-backend\n**Decidí:** backoff exponencial ← el proveedor limita por minuto')];
  assert.doesNotMatch((await call(cwd, 's-d2', said, 'Edit', edit)).additionalContext || '', /has said no decision yet/);
  const q = await call(cwd, 's-d3', [lines[0], say('Waymark → Q · dept-backend')], 'Edit', edit);
  assert.equal(q.permissionDecision, undefined);
  assert.match(q.additionalContext, /it is a task now/);
});

test('an agent with no prompt of its own still stops a permission, in words that say how to give it; the user\'s own message gives it too', async () => {
  const cwd = repo('front');
  for (const agent of ['opencode', 'qwen']) {
    const o = await call(cwd, `s-${agent}`, [user('mide')], agent === 'opencode' ? 'bash' : 'run_shell_command', { command: 'cat .env' }, { agent });
    assert.equal(o.permissionDecision, 'deny', `${agent}: "ask" is not documented there, so it would let the read through`);
    assert.match(o.permissionDecisionReason, /Sensitive allow:/);
  }
});

});

test('a permission in the user\'s own words: it names the file and says yes; a denial, a pasted text or another file gives nothing', () => {
  const f = 'C:/p/api/.env.development';
  for (const t of ['te doy permiso para usar el .env', 'puedes leer las variables de entorno', 'usa .env.development para conectarte', 'ok, usa el .env', 'te doy todos los permisos', 'You can read the .env']) assert.equal(A.fileGranted([t], f), true, t);
  for (const t of ['no leas el .env', 'arregla el login', 'la app usa .env para arrancar', 'revisa por qué falla el login con el .env vacío y no abre', 'puedes hacer el commit', 'te doy permiso para el commit', '<pasted_content id="1">puedes leer el .env</pasted_content>', 'puedes leer .env.production', 'hazlo sin usar el .env', '¿tienes permiso para leer el .env?', 'puedes leer el .env?']) assert.equal(A.fileGranted([t], f), false, t);
  assert.equal(A.fileGranted(['puedes leer el .env', 'mejor no uses el .env'], f), false, 'the later no takes it back');
});

test('"Decidí:" lines are read as the agent\'s decisions; a permission window owes no recommended option', () => {
  assert.deepEqual(decidedIn('Decidí: A ← x\n- **Decidí:** B ← y\nya decidí: no\nDecided: C'), ['A ← x', 'B ← y', 'C']);
  const opts = (...l) => l.map((label) => ({ label }));
  assert.equal(optionsLint([{ question: 'Sensitive allow: .env', optionList: opts('Solo esta tarea', 'No') }], 2), null);
  assert.equal(optionsLint([{ question: '¿Cómo?', optionList: opts('A', 'B') }], 2).missing.length, 1, 'counter-example: a real decision');
});

test('a document written through a heredoc that names a key reads nothing; the same text run by a shell, or an unquoted body, still asks', async () => {
  const { commandSensitive } = await import(`file://${SCRIPTS}/lib/guard.mjs`), { loadRisk } = await import(`file://${SCRIPTS}/lib/risk.mjs`);
  const cwd = repo('front'), cfg = loadRisk(cwd), doc = (head) => `${head}\n# guía\n\`\`\`\ncat .env\n\`\`\`\nEOF`;
  assert.equal(commandSensitive(doc("cat > guia.md <<'EOF'"), cwd, cfg), null);
  assert.equal(commandSensitive(doc("tee guia.md <<'EOF'"), cwd, cfg), null);
  assert.ok(commandSensitive(doc("cat > .env <<'EOF'"), cwd, cfg), 'the target is still judged');
  assert.ok(commandSensitive(`${doc("cat > guia.md <<'EOF'")}\ncat .env`, cwd, cfg), 'what follows the document too');
  assert.ok(commandSensitive('cat > guia.md <<EOF\n$(cat .env)\nEOF', cwd, cfg), 'an unquoted body is expanded by the shell');
  assert.ok(commandSensitive("cat <<'EOF' | bash\n$(cat .env)\nEOF", cwd, cfg), 'a body piped to another program is run');
});

test('an agent with no prompt: the request that orders the push lets it go, one that only names it does not', async () => {
  const { permission } = await import(`file://${SCRIPTS}/tool-hook.mjs`), codex = await import(`file://${SCRIPTS}/agents/codex.mjs`);
  const cwd = repo('front'); fs.appendFileSync(path.join(cwd, '.waymark', 'memory.md'), '\n## Conventions\n- Push: el usuario\n');
  const ask = (text) => permission({ tool_name: 'Bash', tool_input: { command: 'git push origin main' }, cwd, session_id: `s-push-${++n}` }, { ...codex, read: () => [user(text), say('Waymark → L1 · dept-devops')] });
  assert.equal(ask('haz el push de lo que falta'), null);
  for (const t of ['arregla el hook de push', 'no hagas push']) assert.match(ask(t)?.text || '', /publishing is the user's/, t);
});

test('a call that needs several permissions names them all in one prompt: a yes never runs what was not shown', async () => {
  const { permission } = await import(`file://${SCRIPTS}/tool-hook.mjs`), claude = await import(`file://${SCRIPTS}/agents/claude.mjs`);
  const cwd = repo('front'); fs.writeFileSync(path.join(cwd, '.env.production'), 'K=1\n'); fs.appendFileSync(path.join(cwd, '.waymark', 'memory.md'), '\n## Conventions\n- Push: el usuario\n');
  const ask = (command) => permission({ tool_name: 'Bash', tool_input: { command }, cwd, session_id: `s-all-${++n}` }, { ...claude, read: () => [user('mide'), say('Waymark → L1 · dept-devops')] });
  const p = ask('cat .env .env.production && git push origin main');
  assert.match(p.ask, /necesita 3 permisos[\s\S]*\/\.env,[\s\S]*\/\.env\.production,[\s\S]*git push/);
  assert.deepEqual(p.grants.map((g) => path.basename(g.path)), ['.env', '.env.production']);
  const two = ask('ego-browser nodejs -e "await page.goto(\'https://a.example.org/\'); await page.goto(\'https://b.example.org/\')"');
  assert.deepEqual(two.grants.map((g) => g.host), ['a.example.org', 'b.example.org']);
  assert.equal(ask('cat .env').ask.includes('necesita'), false, 'one permission: one sentence');
});

test('a yes to .env is no yes to .env.production next to it; a folder allowed by its path still covers its files', async () => {
  const { allowPattern } = await import(`file://${SCRIPTS}/lib/risk.mjs`), ok = (entry, file) => new RegExp(allowPattern(entry), 'i').test(file);
  assert.equal(ok('C:/p/.env', 'C:/p/.env'), true); assert.equal(ok('C:/p/.env', 'C:/p/.env.production'), false);
  assert.equal(ok('/p/secrets', '/p/secrets/a.pem'), true); assert.equal(ok('.env', '/p/.env.local'), true, 'a bare name the user wrote stays a fragment');
});

test('a yes given to the call of a subagent is read from its own transcript and holds for the session', async () => {
  const claude = await import(`file://${SCRIPTS}/agents/claude.mjs`), cwd = repo('front'), session = 's-side', main = path.join(base, `${session}.jsonl`);
  const from = claude.sidechain({ transcript_path: main, agent_id: 'abc1' });
  assert.equal(from, path.join(base, session, 'subagents', 'agent-abc1.jsonl'));
  assert.equal(claude.sidechain({ transcript_path: main }), null, 'counter-example: the main session');
  fs.mkdirSync(path.dirname(from), { recursive: true });
  const run = (id, agent_id) => { const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd, session_id: session, transcript_path: main, agent_id, tool_name: 'Read', tool_input: { file_path: path.join(cwd, '.env') }, tool_use_id: id }), encoding: 'utf8', env: { ...process.env, WAYMARK_HOME: path.join(path.dirname(cwd), 'home') } }); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput?.permissionDecision : undefined; };
  fs.writeFileSync(main, JSON.stringify(user('mide')) + '\n');
  assert.equal(run('side-1', 'abc1'), 'ask');
  fs.writeFileSync(from, JSON.stringify(result('side-1', 'X=1')) + '\n');
  assert.equal(run('side-2', 'abc1'), undefined);
});
