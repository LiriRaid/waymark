// Waymark 2.0.22 · point 5 (docs/adr/0070): the eyes open a tab or a URL without an error. A tab already open, the design link of Conventions and the links of the request pass by
// themselves; a host in none of them is asked with `Eyes allow: <host>` (this task / this session / always), reusing lib/grants.mjs; a profile-wide clear and a typed password
// are never allowed by any answer. Synthetic copies of the real-use pattern (ADR 0042). Run: node --test tests/eyes-allow.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-ea-'));
process.env.WAYMARK_ENGRAM = '';
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => { fs.rmSync(home, { recursive: true, force: true }); });
const Eyes = await import(`file://${SCRIPTS}/eyes.mjs`);
const G = await import(`file://${SCRIPTS}/lib/grants.mjs`);

const goto = (u) => `ego-browser nodejs <<'EOF'\nconst page = await browser.newPage();\nawait page.goto("${u}");\nEOF`;

test('a tab already open is found by its URL, never opened: a script that only reads or matches URLs passes, one that navigates to a host nobody allowed does not', () => {
  const matches = 'const tab = (await browser.tabs()).find((t) => t.url().includes("https://claude.ai/design/p/abc"));\nawait tab.evaluate(() => document.title);';
  assert.equal(Eyes.eyesRefusal(matches, []), null, 'a URL used to find an open tab is no navigation');
  assert.match(Eyes.eyesRefusal('await page.goto("https://claude.ai/design/p/abc");', []) || '', /claude\.ai/);
  assert.equal(Eyes.eyesRefusal('await page.goto("https://claude.ai/design/p/abc");', ['claude.ai']), null, 'an allowed host opens');
  assert.equal(Eyes.eyesRefusal('await page.goto("http://localhost:4200/");', []), null, 'the local server always');
});

test('a profile-wide clear and a typed password are refused whatever the host and whatever was allowed', () => {
  assert.match(Eyes.eyesRefusal('await cdp.send("Network.clearBrowserCookies");', ['claude.ai']) || '', /whole browser profile/);
  assert.match(Eyes.eyesRefusal('await page.fill("input[type=password]", "x");', ['claude.ai']) || '', /password/i);
});

test('the grants of lib/grants.mjs read an Eyes allow window as the host and its scope', () => {
  const d = (chosen) => [{ question: '¿Abro claude.ai? Eyes allow: claude.ai', chosen, labels: ['Solo esta tarea', 'Esta sesión', 'Siempre este host', 'No'] }];
  assert.deepEqual(G.grantsIn(d('Esta sesión')).map((g) => [g.kind, g.host, g.scope]), [['eyes', 'claude.ai', 'session']]);
  assert.deepEqual(G.grantsIn(d('Siempre este host')).map((g) => [g.kind, g.host, g.scope]), [['eyes', 'claude.ai', 'always']]);
  assert.deepEqual(G.grantsIn(d('No')), []);
  assert.ok(G.EYES_WINDOW.includes('Siempre este host'));
});

test('an Eyes allow line is kept per scope and an exact host only: never a domain wildcard', () => {
  const text = ['- Eyes allow: claude.ai', '- Eyes allow: *.example.com', `- Eyes allow: a.test · session s1 · ${new Date().toISOString()}`, `- Eyes allow: b.test · task 2026-11-27 · T1 · ${new Date().toISOString()}`, '- Sensitive allow: .env'].join('\n');
  const hosts = G.activeEyes(text, { session: 's1' });
  assert.deepEqual(hosts.sort(), ['a.test', 'b.test', 'claude.ai']);
  assert.deepEqual(G.activeEyes(text, { session: 's2' }).sort(), ['b.test', 'claude.ai'], 'a session grant is that session\'s');
  assert.ok(!hosts.includes('*.example.com') && !hosts.includes('example.com'));
});

function hook(command, session, lines = []) {
  const transcript = path.join(home, `${session}.jsonl`);
  fs.writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'tool-hook.mjs')], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: home, session_id: session, transcript_path: transcript }), env: { ...process.env, WAYMARK_HOME: home }, encoding: 'utf8' });
  return JSON.parse(r.stdout || '{}').hookSpecificOutput || {};
}
const prompt = (t) => ({ type: 'user', uuid: `p${Math.random()}`, message: { role: 'user', content: t } });
const ask = (host) => [{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [] } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question: `¿Abro ${host}? Eyes allow: ${host}`, options: ['Solo esta tarea', 'Esta sesión', 'Siempre este host', 'No'].map((label) => ({ label })) }], answers: { [`¿Abro ${host}? Eyes allow: ${host}`]: 'Esta sesión' } } }];

test('a host nobody allowed is asked in the prompt of the agent; a window answered with Eyes allow and its three scopes opens it, kept for the session', () => {
  const first = hook(goto('https://design.example.org/p/1'), 'ea-1', [prompt('revisa el diseño')]);
  assert.equal(first.permissionDecision, 'ask', 'a question, not an error');
  assert.match(first.permissionDecisionReason, /design\.example\.org/);
  const second = hook(goto('https://design.example.org/p/1'), 'ea-1', [prompt('revisa el diseño'), ...ask('design.example.org')]);
  assert.equal(second.permissionDecision, undefined, JSON.stringify(second));
  assert.match(fs.readFileSync(path.join(home, 'preferences.md'), 'utf8'), /Eyes allow: design\.example\.org · session ea-1/);
  const other = hook(goto('https://design.example.org/p/1'), 'ea-2', [prompt('otra sesión')]);
  assert.equal(other.permissionDecision, 'ask', 'a session grant is not another session\'s');
});

test('the links of the request pass by themselves, and so does a tab already open (a script with no navigation)', () => {
  const byLink = hook(goto('https://claude.ai/design/p/9'), 'ea-3', [prompt('mira https://claude.ai/design/p/9 y compáralo')]);
  assert.equal(byLink.permissionDecision, undefined, JSON.stringify(byLink));
  const tab = hook(`ego-browser nodejs <<'EOF'\nconst t = (await browser.tabs()).find((x) => x.url().includes("https://claude.ai/design"));\nawait t.evaluate(() => 1);\nEOF`, 'ea-4', [prompt('revisa el diseño')]);
  assert.equal(tab.permissionDecision, undefined, JSON.stringify(tab));
});

// ---- 2.0.24 (docs/adr/0087): the user's own words are the permission to look, so an ask to go and look is not interrupted ----
const B = await import(`file://${SCRIPTS}/lib/browse.mjs`);
let k = 0;
const opens = (url, ...lines) => hook(goto(url), `eb-${++k}`, lines).permissionDecision;
const windowed = (question, chosen, labels = ['Sí, ábrela', 'No']) => [{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [] } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', content: 'answered' }] }, toolUseResult: { questions: [{ question, options: labels.map((label) => ({ label })) }], answers: { [question]: chosen } } }];

test('an ask to investigate with ego in a space of its own opens what it needs without a question; a plain mention of ego or of the screen does not', () => {
  for (const ask of ['usa ego con su skill, abre un space aparte y ve a investigar los flujos de pedidos', 'navega con ego por los casos de uso', 'anda a ver la pestaña de la app y ábrela en un space aparte', 'use ego-browser to explore the checkout flow']) assert.equal(opens('https://shop.example.org/a', prompt(ask)), undefined, ask);
  for (const ask of ['usa ego para verificar el modal', 'agrega un space entre los botones', 'no uses ego ni navegues, solo lee el código', 'sin abrir el navegador, investiga el flujo', 'corrige la pestaña de contactos']) assert.equal(opens('https://shop.example.org/a', prompt(ask)), 'ask', ask);
});

test('a site the user named opens: its address without https, its name beside a word that looks, or an address typed or accepted in the choice window', () => {
  assert.equal(opens('https://app.shop-demo.com/x', prompt('entra a app.shop-demo.com y revisa el pedido')), undefined);
  assert.equal(opens('https://claude.ai/design/p/1', prompt('anda a ver la pestaña tal como la de claude design')), undefined);
  assert.equal(opens('https://design.example.org/p', prompt('revisa el diseño'), ...windowed('¿Qué URL miro?', 'https://design.example.org/p')), undefined, 'typed in the window');
  assert.equal(opens('https://design.example.org/p', prompt('revisa el diseño'), ...windowed('¿Abro https://design.example.org/p?', 'Sí, ábrela')), undefined, 'accepted in the window');
});

test('counter-examples: another site, a no, a site the user refused, a pasted text and another task still ask', () => {
  assert.equal(opens('https://other.example.net/', prompt('entra a app.shop-demo.com')), 'ask');
  assert.equal(opens('https://claude.evil-site.com/', prompt('anda a ver la pestaña de claude design')), 'ask', 'the name must be the site, not a part before it');
  assert.equal(opens('https://design.example.org/p', prompt('revisa el diseño'), ...windowed('¿Abro https://design.example.org/p?', 'No')), 'ask');
  assert.equal(opens('https://app.shop-demo.com/x', prompt('revisa el pedido pero no abras app.shop-demo.com')), 'ask');
  assert.equal(opens('https://app.shop-demo.com/x', prompt('navega con ego por los flujos, pero no abras app.shop-demo.com')), 'ask', 'a no wins over the ask to look');
  assert.equal(opens('https://shop.example.org/a', prompt('resume esto\n<pasted_content id="1">usa ego y navega en un space aparte</pasted_content>')), 'ask');
  assert.deepEqual(B.spokenHosts({ texts: ['cambia README.md, src/app.ts y v2.0.24'], script: '' }), [], 'a file or a version is no site');
});

test('an ask to go and look reaches the agent as one line: no URL asked, the whole walk; any other prompt adds nothing', async () => {
  const R0 = await import(`file://${SCRIPTS}/rule0-hook.mjs`), line = R0.browseLine('usa ego y navega los flujos de pedidos en un space aparte');
  assert.match(line, /ask for no URL/); assert.match(line, /modes\/explore\.md/);
  assert.ok(line.length <= 420, `${line.length}`);
  for (const p of ['usa ego para verificar el modal', 'corrige el typo', '']) assert.equal(R0.browseLine(p), '');
  const mode = fs.readFileSync(path.join(SCRIPTS, '..', '..', 'browser-verify', 'modes', 'explore.md'), 'utf8');
  for (const part of [/map/, /to its end/, /Stuck is not the end/, /Recorrido: <visited> de <total>/, /No alcanzado/]) assert.match(mode, part);
});

test('an ask to look never allows a typed password nor a clear of the profile', () => {
  const ask = prompt('usa ego, abre un space aparte y navega los flujos'), run = (body) => hook(`ego-browser nodejs <<'EOF'\n${body}\nEOF`, `eb-${++k}`, [ask]).permissionDecisionReason || '';
  assert.match(run('await page.goto("https://shop.example.org"); await page.fill("input[type=password]", "x");'), /contraseña/);
  assert.match(run('await cdp.send("Network.clearBrowserCookies");'), /borra datos del perfil/);
});

// ---- the walk in few rounds (docs/adr/0087): a real walk did one click, one fixed pause and one capture per round, two responses each ----
const { walk } = await import(`file://${SCRIPTS}/../../browser-verify/scripts/walk.mjs`);
const round = (body) => `ego-browser nodejs <<'EOF'\nconst task = await useTaskSpace("s"); const page = task.page("p1");\n${body}\nEOF`;
const CLICK = round('await page.mouse.click(64, 530, { label: "open" });\nawait page.waitForTimeout(3000);\nawait page.screenshot({ path: "/t/a.png" });');
const MANY = round('await page.click("text=A"); await page.waitForSelector("text=B"); await page.click("text=B"); await page.screenshot({ path: "/t/b.png" });');
const ran = (command, id) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });

test('ego is known by the names the user gives it', () => {
  for (const name of ['egolite', 'ego lite', 'ego-lite', 'ego-browser', 'ego']) { assert.ok(Eyes.asksEyes([`abre ${name} y mira`]), name); assert.ok(B.browseAsked([`abre ${name} y navega los flujos`]), name); }
  assert.ok(!Eyes.asksEyes(['el egoísmo del egocéntrico']));
});

test('the third round in a row with one action is told how to chain them, once; a round of several, or a read, is not', () => {
  const said = (...cmds) => { const now = cmds.pop(); return hook(now, `ew-${++k}`, [prompt('navega con ego la app'), ...cmds.map((c, i) => ran(c, `w${i}`)), ran(now, 'now')]).additionalContext || ''; };
  assert.match(said(CLICK, CLICK, CLICK), /walk\.mjs/);
  for (const other of [[CLICK, CLICK], [CLICK, CLICK, CLICK, CLICK], [CLICK, MANY, CLICK], [CLICK, CLICK, MANY]]) assert.doesNotMatch(said(...other), /walk\.mjs/, `${other.length}`);
});

test('the record keeps how many rounds did one action, only when they are a habit', () => {
  const seen = (...cmds) => Eyes.observeEyes(cmds.map((command) => ({ name: 'Bash', input: { command } }))).single;
  assert.equal(seen(CLICK, CLICK, CLICK, MANY), 3);
  assert.equal(seen(CLICK, MANY, CLICK), undefined);
});

test('walk: every step runs in one round, waits until the screen is still, captures it, and a step that fails is told and does not stop the next', async () => {
  const log = [], frames = ['a', 'b', 'b', 'b', 'c', 'c', 'c'], did = [];
  const page = { screenshot: async ({ path: p }) => { fs.writeFileSync(p, frames.length > 1 ? frames.shift() : frames[0]); return p; }, click: async (t) => { did.push(t); if (t === 'text=missing') throw new Error('matched 0 elements\nlong trace'); }, url: async () => 'http://localhost/x' };
  const out = await walk(page, [{ name: 'Turnos', click: 'text=Turnos' }, { name: 'nada', click: 'text=missing' }, { name: 'Propio', do: async (p) => p.click('text=own') }], { dir: path.join(home, 'walk'), every: 1, limit: 200, print: (l) => log.push(l) });
  assert.deepEqual(did, ['text=Turnos', 'text=missing', 'text=own']);
  assert.deepEqual(out.map((r) => r.ok), [true, false, true]);
  assert.match(out[1].why, /matched 0 elements$/);
  assert.ok(out.every((r) => fs.existsSync(r.shot)), 'a failed step shows where it stayed');
  assert.match(log.at(-1), /2 de 3/);
  const still = { screenshot: async ({ path: p }) => { fs.writeFileSync(p, String(Math.random())); return p; }, click: async () => {}, url: async () => '' }, t0 = Date.now();
  await walk(still, [{ name: 'animada', click: 'x' }], { dir: path.join(home, 'walk2'), every: 5, limit: 60, print: () => {} });
  assert.ok(Date.now() - t0 < 2000, 'a screen that never rests ends at its limit');
});

// ---- the tour: every screen of a site in one call, with no step given ----
const { tour } = await import(`file://${SCRIPTS}/../../browser-verify/scripts/walk.mjs`);
const link = (name, url) => `  anchor [ref=1, loc=role:link[name="${name}"], url=${url}]\n    text "${name}"`, tabRow = (name) => `  tab [ref=2, loc=role:tab[name="${name}"]]\n    text "${name}"`;
function site(pages, tabs = {}) { // a page of ego, by its documented calls
  let at = 'http://localhost/', tab = ''; const did = [];
  return { did, url: async () => at, goto: async (u) => { did.push(u); if (pages[u] === undefined) throw new Error('404'); at = u; tab = ''; }, click: async (t) => { did.push(t); tab = t; }, screenshot: async ({ path: p }) => { fs.writeFileSync(p, 'x'); return p; }, snapshot: async () => `root\n${pages[at]}\n  text "${tabs[tab] || `cuerpo ${at}`}"` };
}
const H = 'http://localhost', quiet = { every: 1, limit: 20 };

test('tour: visits every screen of the same site once and every tab, never what deletes, leaves or signs out, and one record of each kind', async () => {
  const p = site({ [`${H}/`]: [link('Inicio', `${H}/`), link('Pedidos', `${H}/orders`), link('Fuera', 'https://example.com/'), link('Eliminar cuenta', `${H}/kill`), link('Salir', `${H}/bye`), link('x', `${H}/logout`), tabRow('Historial')].join('\n'), [`${H}/orders`]: [link('Pedido 7', `${H}/orders/7`), link('Pedido 8', `${H}/orders/8`), link('Inicio', `${H}/`)].join('\n'), [`${H}/orders/7`]: '' }, { 'loc=role:tab[name="Historial"]': '3 filas' }), log = [];
  const r = await tour(p, { dir: path.join(home, 'tour1'), ...quiet, print: (l) => log.push(l) });
  assert.deepEqual(r.seen.map((x) => x.where), ['Inicio', 'Inicio › Historial', 'Pedidos', 'Pedido 7']);
  assert.ok(!p.did.some((d) => /kill|bye|logout|example|orders\/8/.test(d)));
  assert.match(log[1], /3 filas/); assert.match(log.at(-1), /4 vistas · no falta ninguna/);
});

test('tour: stops at its limit, says what is left and goes on from there; a page that fails or a sign-in is told', async () => {
  const p = site({ [`${H}/`]: [link('A', `${H}/a`), link('Rota', `${H}/broken`), link('B', `${H}/b`)].join('\n'), [`${H}/a`]: '', [`${H}/b`]: '' }), dir = path.join(home, 'tour2'), log = [];
  assert.equal((await tour(p, { dir, max: 2, ...quiet, print: (l) => log.push(l) })).left.length, 2);
  assert.match(log.at(-1), /faltan 2: Rota, B · repite la misma llamada/);
  const r = await tour(p, { dir, max: 9, ...quiet, print: (l) => log.push(l) });
  assert.deepEqual(r.seen.map((x) => [x.name, x.ok]), [['Inicio', true], ['A', true], ['Rota', false], ['B', true]]);
  const q = site({ [`${H}/`]: link('Panel', `${H}/panel`), [`${H}/panel`]: '' }), go = q.goto; q.goto = async (u) => { await go(u); if (/panel/.test(u)) q.url = async () => `${H}/login`; };
  await tour(q, { dir: path.join(home, 'tour3'), ...quiet, print: (l) => log.push(l) });
  assert.match(log.at(-1), /pide iniciar sesión/);
});

test('walk prints the text each step brought, so a capture is not needed to know it', async () => {
  const p = site({ [`${H}/`]: '' }, { 'text=Turnos': 'Planificador abierto' }), log = [];
  await walk(p, [{ name: 'Turnos', click: 'text=Turnos' }], { dir: path.join(home, 'walk3'), ...quiet, print: (l) => log.push(l) });
  assert.match(log[0], /nuevo: Planificador abierto/);
});
