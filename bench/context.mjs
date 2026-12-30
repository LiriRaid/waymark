#!/usr/bin/env node
// Waymark 2.0.25 · point 15: what fills the context of a task, from this machine's own Claude Code transcripts. Offline: it calls
// no model and prints numbers only (no path, no prompt, no project name), so its output can go in a public document.
//   node bench/context.mjs [--days 30] [--json]
//   node bench/context.mjs --trim        passes every recorded check and diff through the cut and looks for a problem it would have hidden
// A task goes from the request whose reply routes it (`Waymark → L1..L3`) to its Cierre. Its growth is the context of its last
// response less the context before its first. What enters is counted in characters, as the model receives it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPrompt } from '../skills/waymark/scripts/transcript.mjs';
import { isGate, trimGate, isDiff, trimDiff } from '../skills/waymark/scripts/lib/trim.mjs';

const ROUTE = /Waymark\s*→\s*L([1-3])\b/, CLOSE = /^[ \t]*##\s*Cierre\b/m;
const READS = /^\s*(?:cd\s+\S+\s*(?:&&|;)\s*)?(?:cat|head|tail|sed\s+-n|awk|type|Get-Content|less|cut)\b/i;
const GATES = /\b(?:node\s+--test|(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:test|build|lint)|tsc|ng\s+(?:test|build)|jest|vitest|rspec|pytest|eslint|rubocop)\b/i;
const DIFFS = /\bgit\s+(?:-C\s+\S+\s+)?(?:diff|show|log)\b/, FINDS = /^\s*(?:cd\s+\S+\s*(?:&&|;)\s*)?(?:grep|rg|find|ls|git\s+grep|Select-String|Get-ChildItem)\b/i;
export const kindOf = (tool, input = {}) => {
  if (tool === 'Read') return 'read (Read)';
  if (/^(Grep|Glob)$/.test(tool)) return 'search';
  if (!/^(Bash|PowerShell)$/.test(tool)) return `other tool`;
  const c = String(input.command || '');
  return GATES.test(c) ? 'tests and builds' : DIFFS.test(c) ? 'git diff, show, log' : READS.test(c) ? 'read (shell)' : FINDS.test(c) ? 'search' : 'other command';
};
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text || '').join('\n') : '');
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

export function tasksIn(lines) {
  const out = [], calls = new Map(), seen = new Set(), read = new Map();
  let ctx = 0, task = null, asked = false, queued = [];
  const add = (kind, n) => { if (task) task.chars[kind] = (task.chars[kind] || 0) + n; else if (asked) queued.push([kind, n]); };
  for (const d of lines) {
    if (d.isSidechain) continue;
    if (d.type === 'attachment' && d.attachment?.type === 'hook_additional_context') { add(`waymark hooks`, textOf([].concat(d.attachment.content || []).map((x) => (typeof x === 'string' ? { text: x } : x))).length); continue; }
    if (d.type === 'user' && isPrompt(d)) { if (!task) { asked = true; queued = []; } add('prompts', textOf(d.message?.content).length); continue; }
    if (d.type === 'user') for (const c of Array.isArray(d.message?.content) ? d.message.content : []) {
      if (c.type !== 'tool_result') continue;
      const call = calls.get(c.tool_use_id) || {}, t = textOf(c.content), kind = kindOf(call.name, call.input);
      add(kind, t.length);
      if (!task) continue;
      if (t.length > 10000) { task.big += t.length; task.bigBy[kind] = (task.bigBy[kind] || 0) + t.length; }
      if (kind === 'read (Read)') {
        const key = `${String(call.input?.file_path).toLowerCase()}:${call.input?.offset || 0}:${call.input?.limit || 0}`;
        task.reads++;
        if (read.get(key) === t) { task.again++; task.againChars += t.length; }
        read.set(key, t);
      }
    }
    if (d.type !== 'assistant') continue;
    const u = d.message?.usage, id = d.message?.id;
    if (u && d.message.model !== '<synthetic>' && !seen.has(id)) { seen.add(id); const now = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0); if (task) { task.responses++; task.to = now; } ctx = now || ctx; }
    for (const c of d.message?.content || []) {
      if (c.type === 'text') {
        const m = !task && asked && c.text.match(ROUTE);
        if (m) { task = { level: Number(m[1]), from: ctx, to: ctx, responses: 1, chars: {}, big: 0, bigBy: {}, reads: 0, again: 0, againChars: 0 }; for (const [k, n] of queued) add(k, n); }
        add('agent text', c.text.length);
        if (task && CLOSE.test(c.text)) { out.push(task); task = null; asked = false; }
      } else if (c.type === 'tool_use') { calls.set(c.id, c); add('commands and code written', JSON.stringify(c.input || {}).length); }
    }
  }
  return out;
}

// A line that says something is wrong, told here in other words than lib/trim.mjs uses, so the cut is not judged by its own rule.
const WRONG = /(?:^|\s)(?:[A-Z]\w*(?:Error|Exception)\b|error\s+TS\d+|ERR!|\[?ERROR\]?\b|FAIL(?:ED|URE)?\b|WARN(?:ING)?\b)|^\s*(?:✖|✗|✘|×)|\bnot ok \d|\b[1-9]\d* (?:failed|failing|errors?|failures|warnings?)\b/;
export function trimCheck(lines, sum = { checks: 0, cut: 0, before: 0, after: 0, diffs: 0, diffsCut: 0, diffBefore: 0, diffAfter: 0, wrongLines: 0, hidden: 0, samples: [] }) {
  const calls = new Map();
  for (const d of lines) for (const c of Array.isArray(d.message?.content) ? d.message.content : []) {
    if (c.type === 'tool_use') { calls.set(c.id, c); continue; }
    if (c.type !== 'tool_result' || c.is_error || d.isSidechain) continue;
    const command = String(calls.get(c.tool_use_id)?.input?.command || ''), t = textOf(c.content);
    if (isGate(command)) {
      const cut = trimGate(t)?.text ?? null; sum.checks++; sum.before += t.length; sum.after += (cut ?? t).length;
      if (cut === null) continue;
      sum.cut++;
      const kept = new Set(cut.split('\n'));
      for (const l of t.split('\n')) if (WRONG.test(l) && !/^\s*(?:✔|✓|√)/.test(l)) { sum.wrongLines++; if (!kept.has(l)) { sum.hidden++; if (sum.samples.length < 10) sum.samples.push(l.slice(0, 160)); } }
    } else if (isDiff(command)) { const cut = trimDiff(t); sum.diffs++; sum.diffBefore += t.length; sum.diffAfter += (cut ?? t).length; if (cut !== null) sum.diffsCut++; }
  }
  return sum;
}

export function report(tasks) {
  const levels = Object.fromEntries([1, 2, 3].map((l) => { const g = tasks.filter((t) => t.level === l); return [`L${l}`, { tasks: g.length, growth: median(g.map((t) => t.to - t.from)), end: median(g.map((t) => t.to)), responses: median(g.map((t) => t.responses)) }]; }));
  const sum = {}, big = {};
  for (const t of tasks) { for (const [k, n] of Object.entries(t.chars)) sum[k] = (sum[k] || 0) + n; for (const [k, n] of Object.entries(t.bigBy)) big[k] = (big[k] || 0) + n; }
  const all = Object.values(sum).reduce((a, b) => a + b, 0) || 1, add = (k) => tasks.reduce((a, t) => a + t[k], 0);
  return { tasks: tasks.length, levels, chars: all, share: Object.fromEntries(Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, { share: Math.round(n / all * 1000) / 10, over10k: Math.round((big[k] || 0) / all * 1000) / 10 }])), reads: { total: add('reads'), again: add('again'), againShare: Math.round(add('againChars') / all * 1000) / 10 } };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--days'), days = at > 0 ? Number(process.argv[at + 1]) : 30, root = process.env.WAYMARK_CLAUDE_PROJECTS || path.join(os.homedir(), '.claude', 'projects');
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const files = ls(root).flatMap((d) => ls(path.join(root, d)).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(root, d, f))).filter((f) => Date.now() - fs.statSync(f).mtimeMs < days * 864e5);
  const linesOf = (f) => { const out = []; for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (/"type":"(?:user|assistant|attachment)"/.test(l)) try { out.push(JSON.parse(l)); } catch {} return out; };
  if (process.argv.includes('--trim')) { let sum; for (const f of files) sum = trimCheck(linesOf(f), sum); if (!process.argv.includes('--samples')) delete sum?.samples; console.log(sum || 'no sessions'); process.exit(0); }
  const tasks = files.flatMap((f) => tasksIn(linesOf(f)));
  const r = report(tasks);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(`${files.length} sessions, ${r.tasks} tasks closed in the last ${days} days\n`);
    for (const [l, g] of Object.entries(r.levels)) console.log(`${l} · ${g.tasks} tasks · adds ${Math.round((g.growth || 0) / 1000)}k tokens (median) · ends at ${Math.round((g.end || 0) / 1000)}k · ${g.responses} responses`);
    console.log('\nwhat enters · share of the characters · in outputs over 10,000');
    for (const [k, v] of Object.entries(r.share)) console.log(`${k} · ${v.share} % · ${v.over10k} %`);
    console.log(`\nReads with Read: ${r.reads.total}, ${r.reads.again} of them the same lines of a file that had not changed (${r.reads.againShare} % of the characters)`);
  }
}
