#!/usr/bin/env node
// Waymark 2.0.25 · point 23: what a session costs in each place Claude Code runs (terminal, VS Code, desktop), from this machine's own transcripts.
// Offline; it prints numbers only. The places are compared inside one model, because the model moves the cost more than the place does.
//   node bench/surfaces.mjs [--days 90] [--json]
// Cost weighs each token by its published price ratio (cost.mjs). It says nothing of whether the work came out right: that needs the same tasks in every place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { units } from '../skills/waymark/scripts/cost.mjs';
import { isPrompt } from '../skills/waymark/scripts/transcript.mjs';

const PLACE = { cli: 'terminal', 'claude-vscode': 'VS Code', 'claude-desktop': 'desktop' };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
// → { place, model, first, prompts, responses, cost } of one session, or null: another place (headless runs), no answer, or a model changed in the middle.
export function sessionOf(lines) {
  const place = PLACE[lines.find((d) => d.entrypoint)?.entrypoint], seen = new Set(), models = new Set();
  let first = 0, prompts = 0, cost = 0;
  for (const d of lines) {
    if (d.isSidechain) continue;
    if (d.type === 'user' && isPrompt(d)) prompts++;
    const u = d.type === 'assistant' ? d.message?.usage : null;
    if (!u || d.message.model === '<synthetic>' || seen.has(d.message.id)) continue;
    seen.add(d.message.id); models.add(d.message.model);
    first ||= (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    cost += units({ input: u.input_tokens, cacheWrite: u.cache_creation_input_tokens, cacheRead: u.cache_read_input_tokens, output: u.output_tokens });
  }
  return place && first && prompts && models.size === 1 ? { place, model: [...models][0], first, prompts, responses: seen.size, cost } : null;
}
export function table(sessions) {
  const by = {};
  for (const s of sessions) (by[`${s.model}\u0000${s.place}`] ??= []).push(s);
  return Object.values(by).map((g) => ({ model: g[0].model, place: g[0].place, sessions: g.length, first: median(g.map((s) => s.first)), perPrompt: median(g.map((s) => Math.round(s.cost / s.prompts))), perResponse: median(g.map((s) => Math.round(s.cost / s.responses))) }))
    .sort((a, b) => a.model.localeCompare(b.model) || a.place.localeCompare(b.place));
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--days'), days = at > 0 ? Number(process.argv[at + 1]) : 90, root = process.env.WAYMARK_CLAUDE_PROJECTS || path.join(os.homedir(), '.claude', 'projects');
  const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
  const out = [];
  for (const d of ls(root)) for (const f of ls(path.join(root, d)).filter((x) => x.endsWith('.jsonl'))) {
    const file = path.join(root, d, f);
    if (Date.now() - fs.statSync(file).mtimeMs > days * 864e5) continue;
    const lines = [];
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) if (/"type":"(?:user|assistant)"/.test(l)) try { lines.push(JSON.parse(l)); } catch {}
    const s = sessionOf(lines);
    if (s) out.push(s);
  }
  const rows = table(out), k = (n) => `${Math.round(n / 1000)}k`;
  if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
  else { console.log(`${out.length} sessions with one model, last ${days} days\nmodel · place · sessions · first context · cost per message · cost per response`); for (const r of rows) console.log(`${r.model} · ${r.place} · ${r.sessions} · ${k(r.first)} · ${k(r.perPrompt)} · ${k(r.perResponse)}`); }
}
