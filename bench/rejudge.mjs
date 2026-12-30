#!/usr/bin/env node
// Waymark · bench/rejudge: judges again the tasks already recorded in this machine's projects, from their own transcripts and with the code of this folder, so a change
// in a testigo is measured on real work before it ships. It only reads: no record, note or memory is written. What it prints stays here: it can hold a project's
// file names and commands, so it is never committed (docs/adr/0042, 0093).
//   node bench/rejudge.mjs <project>… [--since 2026-12-16] [--id "<task ID>"] [--json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts'), mod = (f) => import(`file://${S}/${f}`);
const T = await mod('transcript.mjs'), P = await mod('provenance.mjs'), H = await mod('stop-hook.mjs'), N = await mod('notes.mjs'), E = await mod('eyes.mjs'), G = await mod('testigos.mjs'), K = await mod('stack.mjs'), F = await mod('lib/flow.mjs');
const claude = await mod('agents/claude.mjs'), { exemptPath, confirmedRepos } = await mod('lib/paths.mjs');

const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const since = Date.parse(opt('--since') || '1970-01-01'), only = opt('--id'), projects = args.filter((a, i) => !a.startsWith('--') && !['--since', '--id'].includes(args[i - 1]));
const transcripts = new Map(); // session → its file, wherever Claude Code put it
const base = path.join(os.homedir(), '.claude', 'projects');
for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) for (const f of fs.readdirSync(path.join(base, d)).filter((n) => n.endsWith('.jsonl'))) transcripts.set(f.slice(0, -6), path.join(base, d, f));

// → the task judged again: { id, was, now, unresolved, … } or { id, why } when its transcript cannot say.
export function rejudge(root, record, records) {
  const file = transcripts.get(record.session), at = Date.parse(record.at) + 1500;
  if (!file) return { id: record.id, why: 'no transcript' };
  let lines = fs.readFileSync(file, 'utf8').split('\n').map((l) => { try { return l && JSON.parse(l); } catch { return null; } }).filter((d) => d && (!d.timestamp || Date.parse(d.timestamp) <= at));
  const before = records.filter((r) => Date.parse(r.at) < Date.parse(record.at)), home = P.projectHome(root), session = record.session;
  const start = P.taskStart(before, session);
  const held = T.unclosedDeferral(before, session), cut = held ? Date.parse(held.at) : 0;
  const prompts = lines.filter((l) => T.isPrompt(l) && Date.parse(l.timestamp) >= start).map(T.promptText);
  if (held) lines = lines.map((l) => (T.isPrompt(l) && (Date.parse(l.timestamp || '') || 0) > cut ? { ...l, isMeta: true } : l));
  const from = T.sessionStart(before, session), turn = T.currentTurn(lines, from), last = H.effectiveReply(turn.texts, turn.texts.at(-1));
  const claimed = String(last || '').replace(/\*\*|__/g, '').match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(P.ID)?.[0];
  const stretch = P.taskLines(lines, { since: start }), task = P.taskLines(lines, { since: P.taskStart(before, session, claimed) }), read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, memory = read(home.memory);
  const all = T.sessionTools(lines), diff = (record.files || []).map(String);
  const ctx = { ids: { next: record.id, known: new Set([record.id]), followUp: null }, resumed: from > 0 && turn.startedAt <= from, decisions: P.decisionsIn(stretch), records: before, memoryFile: home.memory.replace(/\\/g, '/'), slug: home.slug, session, lacks: claude.lacks, agent: 'claude', outside: true, cwd: root, root,
    commits: record.commits || [], packed: record.observed?.memory?.searched ? 1 : 0, procDelivered: record.observed?.procedure?.readBeforeChange ? [record.department?.declared || record.observed.procedure.owner] : [], sessionDepts: before.filter((r) => r.session === session).flatMap((r) => r.department?.invoked || []),
    taskPrompts: task.filter(T.isPrompt).map(T.promptText), pedido: P.pedidoItems(task), inputs: record.inputs, gitChanged: diff, taskLevel: T.taskLevel(stretch), inherited: T.inheritedRoute(lines), taskRoute: T.openTaskRoute(lines),
    taskTools: T.sessionTools(task), stretchTools: T.sessionTools(stretch), taskTexts: stretch.flatMap((d) => (d.type === 'assistant' && !d.isSidechain && Array.isArray(d.message?.content) ? d.message.content : [])).filter((c) => c.type === 'text').map((c) => String(c.text || '')),
    noBuild: G.buildNone(home.memory), testsBroken: G.testsBroken(home.memory), subagents: F.subagentsRule(memory), owned: H.ownedSteps(memory), copyInstall: K.copyInstall(K.stackOf(root)), related: () => null, newAtHead: () => false,
    eyes: { provider: E.eyesProvider({ root, panel: E.hasPanel(lines) }), skillSeen: true }, userWords: H.earlierWords(before, session).map((text) => ({ text, from: 'an earlier prompt' })), notifications: T.taskNotifications(lines), memoryHosts: E.memoryHosts(memory), confirmedRepos: confirmedRepos(memory),
    requests: E.requestRefs(task.filter(T.isPrompt)), scanSecrets: () => [], diffs: [], chain: { ok: true } };
  const gaps = H.cierreGaps(turn, last, all, prompts, ctx);
  if (!gaps) return { id: record.id, why: 'no task was seen in its last turn' };
  const now = H.evaluate(gaps, null).steps;
  return { id: record.id, level: gaps.level, declared: record.declared, code: diff.filter((f) => !exemptPath(f, root)).length, was: record.evaluation?.steps || {}, now, unresolved: gaps.missing, findings: gaps.findings, omitted: gaps.omitted, version: record.inputs?.waymark, session };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const out = [];
  for (const root of projects) {
    const records = P.readTaskRecords(P.projectHome(root)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    for (const r of records.filter((x) => x.id && x.agent === 'claude' && x.evaluation && Date.parse(x.at) >= since && (!only || x.id === only))) {
      try { out.push({ project: path.basename(root), ...rejudge(root, r, records) }); } catch (e) { out.push({ project: path.basename(root), id: r.id, why: `error: ${e.message}` }); }
    }
  }
  if (args.includes('--json')) console.log(JSON.stringify(out, null, 1));
  else {
    const mark = (v) => (v === true ? '✔' : v === false ? '✘' : v === undefined ? '·' : '⚠'), judged = out.filter((x) => x.now), clean = (k) => judged.filter((x) => Object.values(x[k]).every((v) => v === true)).length;
    for (const x of out) console.log(x.now ? `${x.project} ${x.id} L${x.level} · ${Object.keys({ ...x.was, ...x.now }).filter((k) => x.now[k] !== true || x.was[k] !== true).map((k) => `${k} ${mark(x.was[k])}→${mark(x.now[k])}`).join(' · ') || 'all ✔'}` : `${x.project} ${x.id} — ${x.why}`);
    console.log(`\n${judged.length} judged of ${out.length}; every testigo ✔: ${clean('was')} as recorded, ${clean('now')} now`);
  }
}
