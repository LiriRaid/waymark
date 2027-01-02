#!/usr/bin/env node
// Waymark · what people tell (docs/adr/0111): patterns of how the work went, never of what was built, and only with the user's yes. A pattern is made of values from a
// list and of numbers in ranges; a value that is neither stops the whole thing. It is worked out on this machine, once a day, by a process of its own, with no network.
//   node share.mjs                      the exact text that would be sent, and its code; nothing is sent
//   node share.mjs --send <code>        sends that text, and only that one, with the user's own GitHub account (public)
//   node share.mjs --without <part>     leaves a part out (agent, model, plan, window, stack, system, or a row by its number); --helped / --hindered <way>
//   node share.mjs bug|idea|question --text <file> [--send <code>]   something the user wants to tell, read for what must not leave
//   node share.mjs never|later|always|off|status · refresh (what the hook starts)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { projectHome, readTaskRecords } from './provenance.mjs';
import { namedProjects } from './scorecard.mjs';
import { correctionsBy } from './lib/ask.mjs';
import { failedTestigos } from './report.mjs';
import { INSTALLED } from './lib/latest.mjs';
import { projectNames, namesIn } from './lib/names.mjs';
import { findSecrets } from './provenance/secrets.mjs';
import { waymarkHome, WAYMARK_CMD } from './lib/paths.mjs';
import { hideWindows } from './lib/hidden.mjs';
import { systemOf } from './lib/system.mjs';
import { readJson, writeJson } from './lib/fs.mjs';
export { tellLine } from './lib/tell.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DAY = 86400000, WEEK = 7 * DAY;
export const MIN_TASKS = 5, SCHEMA = 'waymark.pattern/v1', REPO = () => process.env.WAYMARK_REPO || 'LiriRaid/waymark';
const stateFile = () => path.join(waymarkHome(), 'share.json'), patternsFile = () => path.join(waymarkHome(), 'patterns.json');
export const readShare = () => readJson(stateFile(), {}) || {};
const keepShare = (x) => writeJson(stateFile(), { ...readShare(), ...x });

// ---------- the values a pattern may hold ----------
const known = (dir, ext) => { try { return fs.readdirSync(path.join(HERE, '..', dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)); } catch { return []; } };
const AGENTS = () => { try { return JSON.parse(fs.readFileSync(path.join(HERE, 'agents', 'agents.json'), 'utf8')).agents.map((a) => a.key); } catch { return []; } };
const TESTIGOS = () => { try { return JSON.parse(fs.readFileSync(path.join(HERE, '..', 'routine.json'), 'utf8')).testigos.map((t) => t.id); } catch { return []; } };
export const SYSTEMS = ['windows', 'macos', 'linux', 'wsl', 'unknown'];
export const PLANS = ['free', '20', '100', '200', 'team', 'enterprise', 'api', 'unknown'], WAYS = ['tests-first', 'plan-in-order', 'one-judge', 'two-judges', 'code-review', 'recipe', 'errand', 'resume', 'short-path', 'affected-tests'];
const MODEL = /^(?:(?:opus|sonnet|haiku|fable|mythos|gpt|gemini|glm|kimi|qwen|deepseek|grok|llama|mistral|minimax)(?: \d{1,2}(?:\.\d{1,2})?)?|other|unknown)$/;
export function modelName(m) {
  const s = String(m || '').toLowerCase(), f = s.match(/opus|sonnet|haiku|fable|mythos|gpt|gemini|glm|kimi|qwen|deepseek|grok|llama|mistral|minimax/)?.[0];
  if (!f) return s ? 'other' : 'unknown';
  const v = s.slice(s.indexOf(f) + f.length).match(/^[-_ ]?k?(\d{1,2})(?!\d)(?:[-.](\d{1,2})(?!\d))?/);
  return `${f}${v ? ` ${v[1]}${v[2] ? `.${v[2]}` : ''}` : ''}`;
}
const RANGE = { tasks: [[10, '5-9'], [25, '10-24'], [100, '25-99'], [Infinity, '100+']], minutes: [[5, '<5'], [15, '5-15'], [30, '15-30'], [60, '30-60'], [Infinity, '>60']], tokens: [[1, '<1M'], [3, '1-3M'], [10, '3-10M'], [30, '10-30M'], [Infinity, '>30M']], window: [[5, '<5'], [10, '5-10'], [25, '10-25'], [50, '25-50'], [Infinity, '>50']], corrections: [[0.05, '<0.05'], [0.25, '0.05-0.25'], [0.5, '0.25-0.5'], [1, '0.5-1'], [Infinity, '>1']] };
const range = (k, n) => (n === null || n === undefined || !Number.isFinite(n) ? 'unknown' : RANGE[k].find(([max]) => n < max)[1]);
const tens = (n) => (Number.isFinite(n) ? Math.round(n * 10) * 10 : null);
const middle = (l) => { const a = l.filter((x) => Number.isFinite(x)).sort((p, q) => p - q); return a.length ? a[a.length >> 1] : null; };

// The records of these projects as rows of five tasks or more, by agent, model and level. A project that says no is not read (its Conventions: "- Share patterns: no").
const REFUSES = /^[ \t]*-[ \t]*Share patterns:[ \t]*no\b/im;
export const refuses = (home) => { try { return REFUSES.test(fs.readFileSync(home.memory, 'utf8')); } catch { return false; } };
export function buildPatterns(roots) {
  const groups = new Map(), stacks = {}, agents = AGENTS(), testigos = TESTIGOS(), profiles = known('stacks', '.md');
  for (const root of roots) {
    let list = [];
    try { const home = projectHome(root); if (!home.dir || refuses(home)) continue; list = readTaskRecords(home).filter((r) => r.id && !r.kind && [1, 2, 3].includes(Number(r.level)) && r.outcome?.result && r.outcome.cause !== 'external'); } catch { continue; }
    const mine = new Map();
    for (const r of list) {
      const agent = agents.includes(r.agent) ? r.agent : 'other', model = modelName(r.inputs?.model), k = JSON.stringify([agent, model, Number(r.level)]);
      (mine.get(k) || mine.set(k, []).get(k)).push(r);
      const s = r.projectKind?.stack; if (profiles.includes(s)) stacks[s] = (stacks[s] || 0) + 1;
    }
    for (const [k, rs] of mine) { const g = groups.get(k) || groups.set(k, { records: [], fixes: 0, asked: 0 }).get(k), c = correctionsBy(rs); g.records.push(...rs); g.fixes += c.corrections; g.asked += c.tasks; } // by project: two may use the same task number
  }
  const rows = [...groups].filter(([, g]) => g.records.length >= MIN_TASKS).map(([k, g]) => {
    const [agent, model, level] = JSON.parse(k), rs = g.records, missed = {};
    for (const r of rs) for (const id of failedTestigos(r.evaluation?.steps)) if (testigos.includes(id)) missed[id] = (missed[id] || 0) + 1;
    return { agent, model, level, tasks: range('tasks', rs.length), done: tens(rs.filter((r) => r.outcome.result === 'hecho').length / rs.length), corrections: range('corrections', g.fixes / Math.max(1, g.asked)), minutes: range('minutes', middle(rs.map((r) => r.observed?.time?.minutes))), tokens: range('tokens', middle(rs.map((r) => (r.evaluation?.tokens ? r.evaluation.tokens / 1e6 : null)))),
      window: range('window', middle(rs.filter((r) => /^measured/.test(r.evaluation?.quotaBy || '')).map((r) => r.evaluation.quotaPct))), missed: Object.entries(missed).filter(([, n]) => n >= 2 && n / rs.length >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ id, share: tens(n / rs.length) })) };
  }).sort((a, b) => a.agent.localeCompare(b.agent) || a.model.localeCompare(b.model) || a.level - b.level);
  const num = (v) => String(v || '').match(/^\d{1,2}\.\d{1,3}\.\d{1,3}/)?.[0], order = (a, b) => a.split('.').map(Number).reduce((d, x, i) => d || x - Number(b.split('.')[i]), 0);
  const used = [...groups.values()].filter((g) => g.records.length >= MIN_TASKS).flatMap((g) => g.records.map((r) => num(r.inputs?.waymark))).filter(Boolean).sort(order);
  return { schema: SCHEMA, waymark: num(INSTALLED()) || 'unknown', from: used[0] || 'unknown', system: systemOf(), plan: accountPlan(), stacks: Object.entries(stacks).filter(([, n]) => n >= MIN_TASKS).map(([s]) => s).sort(), helped: [], hindered: [], rows };
}
// The plan of the user's account, when they wrote it in ~/.waymark/preferences.md: "Account plan: 20".
const accountPlan = () => { let t = ''; try { t = fs.readFileSync(path.join(waymarkHome(), 'preferences.md'), 'utf8'); } catch {} const p = t.match(/^[ \t]*-?[ \t]*Account plan:[ \t]*\$?(\w+)/im)?.[1]?.toLowerCase(); return PLANS.includes(p) ? p : 'unknown'; };

// → what is neither a value of its list nor a number in range, or ''. One is enough for nothing to be prepared.
export function strange(p) {
  const values = (k) => [...RANGE[k].map(([, v]) => v), 'unknown'], pct = (n) => n === null || (Number.isInteger(n) && n >= 0 && n <= 100 && n % 10 === 0), only = (o, keys) => Object.keys(o || {}).find((k) => !keys.includes(k));
  const agents = [...AGENTS(), 'other', 'left out'], bad = (k, v) => `${k}: ${String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 40)}`;
  if (!p || typeof p !== 'object') return 'no pattern';
  const extra = only(p, ['schema', 'waymark', 'from', 'system', 'plan', 'stacks', 'helped', 'hindered', 'rows']); if (extra) return `a field it does not know (${extra.slice(0, 30)})`;
  if (p.schema !== SCHEMA) return bad('schema', p.schema);
  for (const k of ['waymark', 'from']) if (!/^(?:\d{1,2}\.\d{1,3}\.\d{1,3}|unknown)$/.test(p[k])) return bad(k, p[k]);
  if (!PLANS.includes(p.plan)) return bad('plan', p.plan);
  if (!SYSTEMS.includes(p.system)) return bad('system', p.system);
  const stacks = known('stacks', '.md');
  for (const [k, list] of [['stacks', stacks], ['helped', WAYS], ['hindered', WAYS]]) { if (!Array.isArray(p[k])) return bad(k, p[k]); const x = p[k].find((v) => !list.includes(v)); if (x !== undefined) return bad(k, x); }
  if (!Array.isArray(p.rows)) return bad('rows', p.rows);
  for (const r of p.rows) {
    const x = only(r, ['agent', 'model', 'level', 'tasks', 'done', 'corrections', 'minutes', 'tokens', 'window', 'missed']); if (x) return `a field it does not know (${x.slice(0, 30)})`;
    if (!agents.includes(r.agent)) return bad('agent', r.agent);
    if (r.model !== 'left out' && !MODEL.test(r.model)) return bad('model', r.model);
    if (![1, 2, 3].includes(r.level)) return bad('level', r.level);
    if (!values('tasks').slice(0, -1).includes(r.tasks)) return bad('tasks', r.tasks);
    if (!pct(r.done)) return bad('done', r.done);
    for (const k of ['corrections', 'minutes', 'tokens', 'window']) if (!values(k).includes(r[k])) return bad(k, r[k]);
    if (!Array.isArray(r.missed)) return bad('missed', r.missed);
    for (const m of r.missed) if (only(m, ['id', 'share']) || !TESTIGOS().includes(m.id) || !pct(m.share)) return bad('missed', m);
  }
  return '';
}
const MARK = '<!-- waymark-pattern/v1 -->';
export function patternText(p) {
  const why = strange(p);
  if (why) throw new Error(`a pattern holds only values of a list and numbers in ranges, and this one has ${why}; nothing was prepared`);
  const cell = (v, unit = '') => (v === null || v === 'unknown' ? '—' : `${v}${unit}`);
  return [MARK, 'How the work went with Waymark: numbers in ranges and values of a list, five tasks or more behind each row. No code, prompt, file, project or company.', '',
    `Waymark ${p.waymark}${p.from !== 'unknown' && p.from !== p.waymark ? `, with tasks since ${p.from}` : ''} · system: ${cell(p.system)} · account plan: ${p.plan} · stacks: ${p.stacks.join(', ') || '—'}`, ...(p.helped.length ? [`Helped: ${p.helped.join(', ')}`] : []), ...(p.hindered.length ? [`Got in the way: ${p.hindered.join(', ')}`] : []), '',
    '| Agent | Model | Level | Tasks | Done | Corrections per task | Minutes | Tokens | 5 h window | Most missed |', '|---|---|---|---|---|---|---|---|---|---|',
    ...p.rows.map((r) => `| ${r.agent} | ${r.model} | L${r.level} | ${r.tasks} | ${cell(r.done, ' %')} | ${cell(r.corrections)} | ${cell(r.minutes)} | ${cell(r.tokens)} | ${cell(r.window, ' %')} | ${r.missed.map((m) => `${m.id} ${m.share} %`).join(', ') || '—'} |`), '',
    '<details><summary>The same, for a program</summary>', '', '```json', JSON.stringify(p), '```', '</details>'].join('\n');
}
// The pattern an issue carries, when it is one and holds nothing strange. The text around it is never read. → the pattern or null
export function readPattern(body) { const m = String(body || '').replace(/\r/g, '').match(/<!-- waymark-pattern\/v1 -->[\s\S]*?```json\n([^\n]+)\n```/); try { const p = m && JSON.parse(m[1]); return p && !strange(p) ? p : null; } catch { return null; } }
// What the user takes out: a part ("model", "plan"…) or a row by its number.
export function without(p, parts) {
  const q = structuredClone(p), gone = new Set(parts.map(Number).filter((n) => n > 0));
  q.rows = q.rows.filter((_, i) => !gone.has(i + 1));
  for (const x of parts) { if (x === 'agent' || x === 'model') q.rows.forEach((r) => { r[x] = 'left out'; }); if (x === 'window') q.rows.forEach((r) => { r.window = 'unknown'; }); if (x === 'plan') q.plan = 'unknown'; if (x === 'system') q.system = 'unknown'; if (x === 'stack') q.stacks = []; }
  return q;
}
export const codeOf = (title, body) => crypto.createHash('sha256').update(`${title}\n${body}`).digest('hex').slice(0, 8);

// ---------- something the user wants to tell ----------
const KINDS = { bug: { label: 'bug', tag: 'bug' }, idea: { label: 'enhancement', tag: 'idea' }, question: { label: 'question', tag: 'question' } };
// Each line that holds what must not leave: a path, an address, a link, a secret, code, a file of a project, or the name of one. → [{ line, why }]
export function mustNotLeave(text, names = projectNames()) {
  const out = [], OWN = /^(?:waymark|SKILL|memory|tasks|procedures|instructions|CLAUDE|AGENTS|GEMINI|preferences|coexistence|settings|hooks|CHANGELOG|README|INSTALL|routine|skill-map|provenance|open|package)(?:[\w-]*)\.\w+$|(?:-hook|statusline|transcript)\.mjs$/i;
  let code = false;
  String(text).replace(/\r/g, '').split('\n').forEach((l, i) => {
    const say = (why) => out.push({ line: i + 1, why });
    if (/^\s*```/.test(l)) { if (!code) say('a block of code or a log'); code = !code; return; }
    if (code) return;
    if (/(?<![\p{L}\p{N}])(?:[A-Za-z]:[\\/](?!\/)|\\\\[\w.-]+\\|~[\\/]|\/(?:Users|home|srv|var|opt|mnt|root|tmp|etc|private|Volumes)\/)/u.test(l)) say('a path of the machine');
    else { const f = (l.replace(/https?:\/\/\S+/g, ' ').match(/(?<![\w./-])[\w./-]*\w\.(?:tsx?|jsx?|mjs|cjs|vue|svelte|py|rb|go|rs|java|kt|cs|php|sql|html|s?css|json|ya?ml|env|md|log)\b/gi) || []).find((x) => !OWN.test(path.basename(x))); if (f) say('a file of a project'); }
    if (/[\w.+-]+@[\w-]+\.\w{2,}/.test(l)) say('an address');
    if ([...l.matchAll(/https?:\/\/([^/\s"')]+)(\/[^\s"')]*)?/gi)].some((m) => !(/^(?:www\.)?github\.com$/i.test(m[1]) && String(m[2] || '').toLowerCase().startsWith(`/${REPO().toLowerCase()}`)))) say('a link');
    if (findSecrets(l).length) say('something that looks like a secret');
    if (/!\[|<img/i.test(l)) say('an image');
    if (/=>|\bfunction\s*\(|\b(?:const|let|var|import|class|def|public|SELECT)\s+\w+\s*[=({]|;\s*$|\bat\s+\S+\s*\(/.test(l)) say('code');
    if (namesIn(l, names).length) say('the name of a project of yours');
  });
  return out;
}

// ---------- GitHub ----------
function gh(args, input) {
  const bin = process.env.WAYMARK_GH || 'gh', js = /\.m?js$/.test(bin);
  const r = spawnSync(js ? process.execPath : bin, [...(js ? [bin] : []), ...args], { input, encoding: 'utf8', timeout: 30000, windowsHide: true });
  return { ok: r.status === 0, out: String(r.stdout || '').trim(), missing: r.error?.code === 'ENOENT', err: String(r.stderr || r.error?.message || '').trim().split('\n').slice(-2).join(' ') };
}
const canSend = () => gh(['auth', 'status']).ok;
export const formUrl = (title, body, template) => { const u = `https://github.com/${REPO()}/issues/new?template=${template}&title=${encodeURIComponent(title)}`, full = `${u}&report=${encodeURIComponent(body)}`; return full.length < 7500 ? { url: full, filled: true } : { url: u, filled: false }; };
// The issue of this person's patterns is one: the next time its text is renewed. One that is closed or gone is left, and another is opened. → { ok, number, url, renewed } or { ok: false, why }
export function sendPattern(title, body) {
  const was = readShare().issue;
  if (was) { const v = gh(['issue', 'view', String(was), '-R', REPO(), '--json', 'state,url']); let s = null; try { s = JSON.parse(v.out); } catch {} if (s?.state === 'OPEN') { const e = gh(['issue', 'edit', String(was), '-R', REPO(), '--body-file', '-'], body); return e.ok ? { ok: true, number: was, url: s.url, renewed: true } : { ok: false, why: e.err }; } if (!v.ok && !/could not resolve|not found/i.test(v.err)) return { ok: false, why: v.err }; }
  return create(title, body, 'pattern');
}
function create(title, body, label) {
  const args = ['issue', 'create', '-R', REPO(), '--title', title, '--body-file', '-'];
  let r = gh([...args, '--label', label], body);
  if (!r.ok && /label/i.test(r.err)) r = gh(args, body); // only the repository's own people can label
  const number = Number(r.out.match(/\/issues\/(\d+)/)?.[1]);
  return r.ok && number ? { ok: true, number, url: r.out.split('\n').pop() } : { ok: false, why: r.err || r.out };
}

// ---------- once a day, and when to ask ----------
export const refreshPatternsDue = (now = Date.now()) => !(now - (readJson(patternsFile(), {})?.at || 0) < DAY);
export function startPatterns() { spawn(process.execPath, [fileURLToPath(import.meta.url), 'refresh'], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env }).unref(); }
const digest = (p) => crypto.createHash('sha256').update(JSON.stringify(p.rows)).digest('hex').slice(0, 12);
// Whether this project's close may ask: there is something new worth telling, nobody said never, and a week has gone by since the last time.
export function askDue(home, now = Date.now()) {
  const s = readShare(), p = readJson(patternsFile(), {})?.pattern;
  if (s.mode === 'never' || s.mode === 'always' || !p?.rows?.length || refuses(home) || now - (s.askedAt || 0) < WEEK) return false;
  return digest(p) !== s.told;
}
export const asked = (now = Date.now()) => { const p = readJson(patternsFile(), {})?.pattern; keepShare({ askedAt: now, ...(p ? { told: digest(p) } : {}) }); };
export const QUESTION = '¿Le cuentas a Waymark cómo te ha ido?';
// The answer to the window → 'never' | 'later' | 'see' | null
export function shareAnswered(decisions) { const d = (decisions || []).filter((x) => /cuentas a Waymark c[oó]mo te ha ido|tell Waymark how it went/i.test(String(x.question))).pop(); return !d?.chosen ? null : /no volver|never|don'?t ask/i.test(d.chosen) ? 'never' : /ahora no|not now/i.test(d.chosen) ? 'later' : 'see'; }
// What was sent by itself since the last close, said once.
export function takeNews() { const { news, ...rest } = readShare(); if (news) writeJson(stateFile(), rest); return news || ''; }
export const setMode = (mode) => keepShare({ mode });
export const askText = () => `one question, at most once a week, in your choice window: "${QUESTION}" · "Ver qué saldría" · "Ahora no" · "No volver a preguntar" (what it is: how the work went, in ranges and lists, never code, prompts, files or names; public, with their GitHub account). On "Ver": run \`${WAYMARK_CMD} share\`, show them that exact text, and only on their yes to it run the command it prints. With no answer nothing is sent`;

export async function main(argv = process.argv.slice(2), say = console.log) {
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? String(argv[i + 1] || '') : null; }, all = (n) => argv.flatMap((a, i) => (a === n ? String(argv[i + 1] || '').split(',') : [])).filter(Boolean), cmd = argv[0]?.startsWith('--') ? '' : argv[0] || '';
  if (cmd === 'never' || cmd === 'later' || cmd === 'off' || cmd === 'always') { setMode(cmd === 'later' || cmd === 'off' ? 'ask' : cmd); if (cmd === 'later') asked(); say({ never: 'share: it will not be asked again (`share later` brings it back).', later: 'share: not now; it may be asked again in a week.', off: 'share: nothing is sent by itself any more.', always: 'share: the same text is sent once a week by itself, and each time you are told; `share off` stops it. A project that must not: "- Share patterns: no" in its Conventions.' }[cmd]); return 0; }
  if (cmd === 'status') { const s = readShare(); say(`share: ${s.mode || 'ask'}${s.issue ? ` · your issue: https://github.com/${REPO()}/issues/${s.issue}` : ' · nothing sent'}${s.sentAt ? ` · last sent ${new Date(s.sentAt).toLocaleString('sv').slice(0, 16)}` : ''}`); return 0; }
  const roots = [...new Set([process.cwd(), ...namedProjects()])];
  if (cmd === 'refresh') { hideWindows(); // it runs by itself, with no console
    const pattern = buildPatterns(roots); writeJson(patternsFile(), { at: Date.now(), pattern });
    const s = readShare(), here = projectHome(process.cwd());
    if (s.mode === 'always' && pattern.rows.length && !refuses(here) && Date.now() - (s.sentAt || 0) >= WEEK && digest(pattern) !== s.sent) { const r = sendPattern('[pattern] How the work went', patternText(pattern)); keepShare(r.ok ? { issue: r.number, sentAt: Date.now(), sent: digest(pattern), news: r.url } : { failed: r.why }); }
    return 0;
  }
  const code = opt('--send');
  if (KINDS[cmd]) {
    const file = opt('--text'); let text = '';
    try { text = fs.readFileSync(file, 'utf8').trim(); } catch {}
    if (!text) { say(`share: write it in a file first, in the user's words and with nothing of their project: share ${cmd} --text <file>. The first line is the title.`); return 1; }
    const bad = mustNotLeave(text);
    if (bad.length) { say(`share: nothing was prepared. These lines hold what must not leave the machine; say it without it:\n${bad.map((b) => `- line ${b.line}: ${b.why}`).join('\n')}`); return 1; }
    const [head, ...rest] = text.split('\n'), title = `[${KINDS[cmd].tag}] ${head.replace(/^#+\s*/, '').slice(0, 120)}`, body = `${rest.join('\n').trim() || head}\n\nWaymark ${INSTALLED()}${all('--without').includes('system') ? '' : ` · ${systemOf()}`}`;
    return deliver(title, body, code, say, `share ${cmd} --text "${file}"${all('--without').includes('system') ? ' --without system' : ''}`, () => create(title, body, KINDS[cmd].label), `${cmd}.yml`);
  }
  if (cmd) { say(`share: unknown "${cmd}"`); return 1; }
  let p = buildPatterns(roots);
  p = without({ ...p, helped: all('--helped'), hindered: all('--hindered') }, all('--without'));
  if (!p.rows.length) { say(`share: there is no pattern to tell yet: it takes ${MIN_TASKS} tasks of the same agent, model and level.`); return 0; }
  const title = '[pattern] How the work went'; let body;
  try { body = patternText(p); } catch (e) { say(`share: ${e.message}.`); return 1; }
  const again = ['share', ...argv.filter((a, i) => a !== '--send' && argv[i - 1] !== '--send')].join(' ');
  return deliver(title, body, code, say, again, () => { const r = sendPattern(title, body); if (r.ok) keepShare({ issue: r.number, sentAt: Date.now(), sent: digest(p), told: digest(p), askedAt: Date.now() }); return r; }, 'pattern-report.yml');
}
// Shows, or sends exactly what was shown: the code is of the text, so another text needs to be seen again.
function deliver(title, body, code, say, again, send, form) {
  const mine = codeOf(title, body);
  if (code === null) { say(`This is the whole text that would be sent, and nothing else. It is public, in https://github.com/${REPO()}/issues, with the user's GitHub account. Nothing was sent.\n\n${title}\n\n${body}\n\n---\nShow it to the user as it is. On their yes to it: ${WAYMARK_CMD} ${again} --send ${mine}`); return 0; }
  if (code !== mine) { say(`share: nothing was sent: the text is not the one that was shown (its code is ${mine}). Show it again.`); return 1; }
  if (!canSend()) { const f = formUrl(title, body, form); say(`share: GitHub's tool is not here or not signed in, so nothing was sent. The user can send it from their browser: ${f.url}${f.filled ? ' (already filled in; they read it and press the button)' : '\nand paste the text above'}`); return 0; }
  const r = send();
  say(r.ok ? `share: ${r.renewed ? 'your issue has the new numbers' : 'sent'}: ${r.url}` : `share: it was not sent: ${r.why}`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) process.exitCode = await main();
