// Waymark 2.0.25 · point 22 (docs/adr/0114): a package an agent adds is looked at once: that it exists, that it imitates no other, its known faults. It says it and stops nothing.
// Run: node --test tests/deps.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-deps-'));
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm'); process.env.WAYMARK_SIGNING_KEY = '';
const D = await import(`file://${SCRIPTS}/lib/deps.mjs`), L = await import(`file://${SCRIPTS}/deps.mjs`);
const { readTaskRecords, projectHome } = await import(`file://${SCRIPTS}/provenance.mjs`);
const { orderFile } = await import(`file://${SCRIPTS}/lib/order.mjs`);

// The registry and the list of faults, played: what is asked is kept, to see that nothing but the name and the version goes out.
const asked = [], old = '2013-01-01T00:00:00.000Z', now = new Date().toISOString();
const npm = { good: { v: { '2.0.0': {}, '2.3.1': { license: 'MIT' }, '3.0.0': { license: 'MIT' } }, last: '3.0.0', at: now }, expresss: { v: { '0.0.5': { license: 'MIT', scripts: { postinstall: 'node x' } } }, last: '0.0.5', at: old }, faulty: { v: { '1.0.0': { license: 'MIT' }, '1.0.9': { license: 'MIT' } }, last: '1.0.9', at: now } };
const server = http.createServer((q, s) => {
  let body = ''; q.on('data', (c) => { body += c; }); q.on('end', () => {
    asked.push({ url: q.url, body, headers: q.headers });
    const send = (code, o) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
    const pkg = q.url.match(/^\/registry\.npmjs\.org\/(.+)$/)?.[1], dl = q.url.match(/^\/api\.npmjs\.org\/downloads\/point\/last-month\/(.+)$/)?.[1];
    if (pkg) { const p = npm[pkg]; return p ? send(200, { 'dist-tags': { latest: p.last }, versions: p.v, time: { created: p.at, [p.last]: p.at } }) : send(404, {}); }
    if (dl) return send(200, { downloads: dl === 'good' ? 9e6 : dl === 'faulty' ? 5e6 : 120 });
    if (q.url === '/api.osv.dev/v1/query') { const b = JSON.parse(body); return send(200, b.package.name === 'faulty' && b.version === '1.0.0' ? { vulns: [{ id: 'GHSA-1', summary: 'Runs what it is given', database_specific: { severity: 'CRITICAL' }, affected: [{ ranges: [{ events: [{ introduced: '0' }, { fixed: '1.0.9' }] }] }] }] } : {}); }
    send(500, {});
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.WAYMARK_DEPS_URL = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const look = (name, version = '') => L.look({ eco: 'npm', name, version }, { root: base });

test('22: a good one, one that does not exist, an imitation and one with a known fault: the right thing of the four', async () => {
  const [good, none, fake, bad] = (await Promise.all([look('good', '^2.0.0'), look('no-such-thing'), look('expresss'), look('faulty', '1.0.0')])).map((f) => ({ ...D.judge(f), version: f.version }));
  assert.equal(good.level, 'good'); assert.equal(good.version, '2.3.1', 'the version it would install'); assert.match(good.says.join(), /MIT/);
  assert.equal(none.level, 'bad'); assert.match(none.says.join(), /no existe/);
  assert.equal(fake.level, 'bad'); assert.match(fake.says.join(' · '), /se parece a express\b[\s\S]*al instalarse/); assert.equal(fake.instead, 'express');
  assert.equal(bad.level, 'bad'); assert.match(bad.says.join(), /Runs what it is given/); assert.match(bad.instead, /1\.0\.9/);
});

test('22: only the name and the version go out, once per package and version', async () => {
  const seen = asked.length; await look('good', '^2.0.0'); assert.equal(asked.length, seen, 'it is remembered');
  for (const a of asked) assert.ok(!`${a.url}${a.body}${JSON.stringify(a.headers)}`.toLowerCase().includes('waymark') && !a.body.includes(base), a.url);
});

test('22: with no network it is "sin comprobar", never good; a registry of the company is not asked about outside', async () => {
  const was = process.env.WAYMARK_DEPS_URL; process.env.WAYMARK_DEPS_URL = 'http://127.0.0.1:1';
  const f = D.judge(await look('offline-one')); process.env.WAYMARK_DEPS_URL = was;
  assert.equal(f.level, 'unknown'); assert.match(f.says.join(), /sin comprobar/);
  const d = path.join(base, 'own'); fs.mkdirSync(d); fs.writeFileSync(path.join(d, '.npmrc'), '@acme:registry=https://npm.acme.test/\n'); const seen = asked.length;
  const own = D.judge(await L.look({ eco: 'npm', name: '@acme/secret', version: '' }, { root: d }));
  assert.equal(own.level, 'unknown'); assert.match(own.says.join(), /registro propio/); assert.equal(asked.length, seen);
});

test('22: what a command adds, in each package manager; an install with no name adds nothing', () => {
  const of = (c) => D.fromCommand(c).map((x) => `${x.eco}:${x.name}@${x.version}`);
  assert.deepEqual(of('cd web && npm i -D lodash@4.17.15 @scope/x --save-exact'), ['npm:lodash@4.17.15', 'npm:@scope/x@']);
  assert.deepEqual(of('pnpm --filter web add zod'), ['npm:zod@']); assert.deepEqual(of('yarn add a-pkg b-pkg@^2'), ['npm:a-pkg@', 'npm:b-pkg@^2']); assert.deepEqual(of('bun add -d hono'), ['npm:hono@']);
  assert.deepEqual(of('python -m pip install "requests==2.19.0" flask[async]>=2'), ['PyPI:requests@2.19.0', 'PyPI:flask@']); assert.deepEqual(of('uv add httpx'), ['PyPI:httpx@']); assert.deepEqual(of('poetry add rich'), ['PyPI:rich@']);
  assert.deepEqual(of('bundle add rack --version 2.0.1'), ['RubyGems:rack@2.0.1']); assert.deepEqual(of('gem install rails -v 7.0.0'), ['RubyGems:rails@7.0.0']);
  assert.deepEqual(of('cargo add serde@1.0.1 --features derive'), ['crates.io:serde@1.0.1']); assert.deepEqual(of('composer require monolog/monolog:^2'), ['Packagist:monolog/monolog@^2']); assert.deepEqual(of('go get github.com/gin-gonic/gin@v1.9.0'), ['Go:github.com/gin-gonic/gin@v1.9.0']);
  for (const c of ['npm install', 'npm ci', 'pnpm i --frozen-lockfile', 'pip install -r requirements.txt', 'npm i ./local', 'npm i file:../x', 'pip install -e .', 'npm run add thing', 'echo "npm i lodash"', 'git commit -m "npm install x"', 'npm i git+https://x.test/a.git']) assert.deepEqual(of(c), [], c);
});

test('22: what an edit of the manifest adds or raises, and only that', () => {
  const pj = (o) => JSON.stringify({ name: 'x', version: '1.0.0', engines: { node: '>=18' }, dependencies: { a: '1.0.0', ...o } });
  const add = (file, a, b) => D.fromManifest(file, a, b).map((x) => `${x.eco}:${x.name}@${x.version}`);
  assert.deepEqual(add('package.json', pj({}), pj({ b: '^2.0.0', c: 'workspace:*' })), ['npm:b@^2.0.0']); assert.deepEqual(add('package.json', pj({}), pj({ a: '2.0.0' })), ['npm:a@2.0.0']); assert.deepEqual(add('package.json', pj({ b: '1' }), pj({})), []);
  assert.deepEqual(add('requirements.txt', 'a==1\n', 'a==1\n# x\nflask>=2 ; python_version>"3"\n-r other.txt\n'), ['PyPI:flask@']);
  assert.deepEqual(add('Gemfile', "gem 'rails', '~> 7.0'\n", "gem 'rails', '~> 7.0'\ngem \"rack\", \"2.0.1\"\n"), ['RubyGems:rack@2.0.1']);
  assert.deepEqual(add('Cargo.toml', '[package]\nname = "x"\n[dependencies]\n', '[package]\nname = "x"\n[dependencies]\nserde = { version = "1.0", features = ["derive"] }\n'), ['crates.io:serde@1.0']);
  assert.deepEqual(add('pyproject.toml', '[project]\ndependencies = [\n]\n', '[project]\ndependencies = [\n  "httpx>=0.27",\n]\n'), ['PyPI:httpx@']);
  assert.deepEqual(add('src/package.jsx', '', 'x'), []);
});

test('22: an imitation is read from the names people know; the known ones and the ones many use are none', () => {
  for (const [a, b] of [['expres', 'express'], ['loadsh', 'lodash'], ['react_dom', 'react-dom'], ['axois', 'axios'], ['typescrpt', 'typescript']]) assert.equal(D.looksLike('npm', a), b, a);
  for (const a of ['express', 'preact', 'react-dom', 'vitest', 'my-own-thing', 'chalk', 'got', 'pg']) assert.equal(D.looksLike('npm', a), '', a);
  assert.equal(D.looksLike('PyPI', 'reqeusts'), 'requests'); assert.equal(D.judge({ eco: 'npm', name: 'expresso', version: '1.0.0', exists: true, downloads: 4e6, license: 'MIT', last: now, vulns: [] }).level, 'good');
});

test('22: that few people use it is said only with its number', () => { assert.doesNotMatch(D.judge({ eco: 'PyPI', name: 'reqeusts', version: '1', exists: true, license: 'MIT', last: now, vulns: [] }).says.join(), /poca gente/); });

test('22: the cheap question first: something the project already has does it', () => {
  assert.equal(D.sameJob('npm', 'moment', ['date-fns', 'react']), 'date-fns'); assert.equal(D.sameJob('npm', 'axios', ['react']), ''); assert.equal(D.sameJob('npm', 'zod', ['zod']), '');
});

// ---- the hooks ----
let n = 0, ids = 0;
const repo = (pkg = { name: 'x', dependencies: { 'date-fns': '3.0.0' } }) => {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, '.waymark'), { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(pkg)); fs.writeFileSync(path.join(d, '.gitignore'), '.waymark/\n');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d }); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n'); fs.writeFileSync(path.join(d, '.waymark', 'README.md'), 'x'); return d;
};
const at = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => ({ type: 'assistant', timestamp: at(), message: { content: [{ type: 'text', text }] } }), user = (content) => ({ type: 'user', uuid: `p${++ids}`, timestamp: at(), message: { role: 'user', content } });
const hook = (script, d, s, lines, extra, agent) => { const t = path.join(base, `${s}.jsonl`); fs.writeFileSync(t, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...(agent ? ['--agent', agent] : [])], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: s, ...extra }), encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim() ? JSON.parse(r.stdout) : {}; };
const run = (d, s, command, agent) => hook('tool-hook.mjs', d, s, [user('agrega lo que haga falta'), say('Waymark → L1 · dept-backend')], { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: `c${++ids}`, tool_input: { command } }, agent).hookSpecificOutput || {};
const known = (o) => D.keepFacts({ eco: 'npm', exists: true, license: 'MIT', last: now, vulns: [], downloads: 9e6, at: Date.now(), ...o });

test('22: the hook asks before a dangerous one, with the alternative; a good one passes, and one nobody looked at is told and not waited for', () => {
  const d = repo(); known({ name: 'faulty', version: '1.0.0', asked: '1.0.0', vulns: [{ id: 'GHSA-1', severity: 'CRITICAL', what: 'Runs what it is given', fixed: '1.0.9' }] }); known({ name: 'good', version: '3.0.0', asked: '' });
  const bad = run(d, 'a', 'npm i faulty@1.0.0'); assert.equal(bad.permissionDecision, 'ask'); assert.match(bad.permissionDecisionReason, /faulty[\s\S]*Runs what it is given[\s\S]*1\.0\.9/);
  const good = run(d, 'b', 'npm i good'); assert.equal(good.permissionDecision, undefined);
  const fake = run(d, 'c', 'npm i axois'); assert.equal(fake.permissionDecision, 'ask'); assert.match(fake.permissionDecisionReason, /axios/);
  const t = Date.now(), fresh = run(d, 'd', 'npm i nobody-knows-it'); assert.notEqual(fresh.permissionDecision, 'deny'); assert.match(fresh.additionalContext || '', /nobody-knows-it[\s\S]*sin comprobar/); assert.ok(Date.now() - t < 5000);
  assert.match(run(d, 'e', 'npm i moment').additionalContext || '', /date-fns/);
  assert.equal(run(d, 'f', 'npm run build').additionalContext?.includes('dependenc') || false, false);
});

test('22: one yes is for every package it named, and is not asked again in the session', () => {
  const d = repo(), s = 'yes', c = 'npm i faulty@1.0.0 axois', first = run(d, s, c), id = `c${ids}`; assert.match(first.permissionDecisionReason, /faulty[\s\S]*axois/);
  const again = hook('tool-hook.mjs', d, s, [user('agrega'), say('Waymark → L1 · dept-backend'), { type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: c } }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'added 2 packages' }] } }], { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'z1', tool_input: { command: c } }).hookSpecificOutput || {};
  assert.equal(again.permissionDecision, undefined);
});

test('22: one nobody could look at yet is "sin comprobar", never "no existe"; a part of a version is the newest of it; in a worktree only what was added counts', async () => {
  assert.equal(D.judge({ eco: 'npm', name: 'zod', version: '', at: Date.now(), closed: true }).level, 'unknown');
  assert.equal((await look('good', '2')).version, '2.3.1');
  const none = repo(), nid = `${new Date().toLocaleDateString('sv')} · T1`, nc = `## Cierre · ${nid}\nResultado: hecho\nEvidencia: observada x\nAprendido: y`; run(none, 'failed', 'npm i never-got-in'); fs.writeFileSync(path.join(none, 'a.js'), '1');
  hook('stop-hook.mjs', none, 'failed', [user('agrega'), say('Waymark → L1 · dept-backend'), { type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id: 'n1', name: 'Write', input: { file_path: path.join(none, 'a.js'), content: '1' } }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: 'n1', content: 'ok' }] } }, say(nc)], { hook_event_name: 'Stop', last_assistant_message: nc });
  assert.equal(readTaskRecords(projectHome(none)).find((x) => x.id === nid).dependencies, undefined, 'an install that failed added nothing');
  const d = repo(), wt = path.join(d, '.claude', 'wt'), s = 'wt', cid = `${new Date().toLocaleDateString('sv')} · T1`; spawnSync('git', ['worktree', 'add', '-q', '-b', 'side', wt], { cwd: d });
  const file = path.join(wt, 'package.json'), pkg = JSON.stringify({ name: 'x', dependencies: { 'date-fns': '3.0.0', newone: '1.0.0' } }), cierre = `## Cierre · ${cid}\nResultado: hecho\nEvidencia: observada x\nAprendido: y`; fs.writeFileSync(file, pkg);
  hook('stop-hook.mjs', wt, s, [user('agrega'), say('Waymark → L1 · dept-backend'), { type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id: 'w1', name: 'Write', input: { file_path: file, content: pkg } }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: 'w1', content: 'ok' }] } }, say(cierre)], { hook_event_name: 'Stop', last_assistant_message: cierre });
  assert.deepEqual(readTaskRecords(projectHome(wt)).find((x) => x.id === cid).dependencies.map((x) => [x.name, x.level]), [['newone', 'unknown']]);
});

test('22: with nobody there the dangerous one is set aside and the work goes on; an agent that cannot ask is told', async () => {
  const d = repo(), { startErrand } = await import(`file://${SCRIPTS}/lib/errand.mjs`); startErrand('away', 'me voy a dormir, termina todo');
  const r = run(d, 'away', 'npm i faulty@1.0.0'); assert.equal(r.permissionDecision, 'deny'); assert.match(r.permissionDecisionReason, /faulty[\s\S]*set aside/);
  const codex = run(d, 'cx', 'npm i faulty@1.0.0', 'codex'); assert.notEqual(codex.permissionDecision, 'deny'); assert.match(JSON.stringify(codex), /faulty/);
});

test('22: what was found reaches the agent at its next call, and the record and the order at the close, also of a package added by a script', () => {
  const d = repo(), s = 'close', day = new Date().toLocaleDateString('sv'), id = `${day} · T1`;
  run(d, s, 'npm i faulty2');
  known({ name: 'faulty2', version: '1.0.0', asked: '', vulns: [{ id: 'GHSA-2', severity: 'MODERATE', what: 'Slow', fixed: '1.0.1' }] });
  assert.match(run(d, s, 'ls').additionalContext || '', /faulty2[\s\S]*Slow/); assert.doesNotMatch(run(d, s, 'ls').additionalContext || '', /faulty2/, 'once');
  known({ name: 'good', version: '3.0.0', asked: '^3.0.0' });
  const pkg = { name: 'x', dependencies: { 'date-fns': '3.0.0', faulty2: '1.0.0', good: '^3.0.0' } }, file = path.join(d, 'package.json');
  fs.writeFileSync(file, JSON.stringify(pkg));
  const cierre = `## Cierre · ${id}\nResultado: hecho\nDecidí: usar good para las fechas ← es la que ya conoce el equipo\nEvidencia: observada x\nAprendido: y`;
  hook('stop-hook.mjs', d, s, [user('agrega lo que haga falta'), say('Waymark → L1 · dept-backend'), { type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: file, content: JSON.stringify(pkg) } }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } }, say(cierre)], { hook_event_name: 'Stop', last_assistant_message: cierre });
  const r = readTaskRecords(projectHome(d)).find((x) => x.id === id); assert.ok(r, 'closed');
  assert.deepEqual(r.dependencies.map((x) => [x.name, x.version, x.level]), [['faulty2', '1.0.0', 'warn'], ['good', '3.0.0', 'good']]); assert.match(r.dependencies[1].why, /ya conoce el equipo/);
  const order = fs.readFileSync(orderFile(path.join(d, '.waymark'), id), 'utf8'); assert.match(order, /\*\*Dependencias\*\*\n- `faulty2` 1\.0\.0[^\n]*Slow[^\n]*\n- `good` 3\.0\.0[^\n]*ya conoce el equipo/);
});
