// Waymark · the way of working by level (docs/adr/0071): the subtasks of a parent task and the commits suggested by function, read from what the agent wrote.
import { readPlan } from './order.mjs';

// The subtasks a `Subtareas:` line names: "T<n>.<k> <what>" separated by " · ", each with the state its mark says (✔ done, ✘ failed, ▶ or none: open).
// `n` is the parent task's number: a label of another task, or a follow-up's letter (T<n>b), is no subtask. → [{ id, state, text }]
// Reads both forms: that line, and the boxes of the plan that is read at a glance ("- [x] **T5.1 · <title>** — <proof>", lib/order.mjs), where the last state said counts.
export function subtasksOf(text, n) {
  if (/^[ \t]*[-*][ \t]+\[[ xX✔✘]\][ \t]+(?:\*\*)?T\d+\.\d+[ \t]*·/m.test(String(text || ''))) return readPlan(text, n).subtasks.map((s) => ({ id: s.id, state: s.state === 'done' || s.state === 'failed' ? s.state : 'open', text: [s.title, s.proof].filter(Boolean).join(' — ').slice(0, 120), ...(s.added ? { added: true } : {}), ...(s.state === 'waiting' ? { waiting: true } : {}) }));
  const lines = [...String(text || '').replace(/\*\*|__/g, '').matchAll(/^[ \t]*Subtareas:[ \t]*(.+)$/gim)].map((m) => m[1]); // a later line adds what the user asked for in the middle ("+ T<n>.4 …")
  const out = [], seen = new Set();
  for (const part of lines.flatMap((l) => l.split(/\s+·\s+/))) {
    const m = part.trim().match(/^([✔▶✘+])?\s*T(\d+)\.(\d+)\b\s*(.*)$/u);
    if (!m || Number(m[2]) !== Number(n)) continue;
    const id = `T${m[2]}.${m[3]}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, state: m[1] === '✔' ? 'done' : m[1] === '✘' ? 'failed' : 'open', text: m[4].trim().slice(0, 120), ...(m[1] === '+' ? { added: true } : {}) });
  }
  return out;
}

// The commits the Cierre suggests, one per function: "Commits sugeridos:" and then one "- <message> — <files>" line each (the trailer is added when the commit is made).
// → [{ message, files }]
export function commitsSuggested(text) {
  const lines = String(text || '').replace(/\*\*|__/g, '').split('\n');
  const at = lines.findIndex((l) => /^[ \t]*(?:[-*][ \t]+)?Commits sugeridos\b[^:\n]*:?[ \t]*$/i.test(l));
  if (at < 0) return [];
  const out = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.trim()) { if (out.length) break; else continue; }
    const m = l.match(/^[ \t]*[-*][ \t]+(.+)$/);
    if (!m) { if (/^[ \t]*\p{L}[\p{L} ]*:/u.test(l)) break; else continue; }
    const [message, ...rest] = m[1].split(/\s+(?:—|--)\s+/);
    out.push({ message: message.trim().slice(0, 200), files: rest.join(' ').split(/\s*,\s*/).map((f) => f.trim()).filter(Boolean).slice(0, 30) });
  }
  return out.slice(0, 12);
}

// The files a task changed that no suggested commit names: what was added in the middle of the work is the part a list forgets. A name is enough ("a.ts", "src/a.ts").
export function outsideCommits(files, commits) {
  const said = commits.flatMap((c) => c.files).map((f) => f.replace(/[`"']/g, '').replace(/\\/g, '/').replace(/\/$/, ''));
  if (!said.length) return [];
  return files.filter((file) => { const f = String(file).replace(/\\/g, '/'); return !said.some((s) => f === s || f.endsWith(`/${s}`) || `/${f}`.includes(`/${s}/`) || (/[*{]/.test(s) && f.includes(s.split(/[*{]/)[0]))); });
}

// The model alone does the work (docs/adr/0072): sub-agents only when the user wrote it, in the project's Conventions or in preferences.md ("Subagents: yes" / "sí").
export const subagentsRule = (text) => /^[ \t]*(?:[-*][ \t]*)?Subagents?:[ \t]*(?:s[ií]|yes|true|on|allowed|permitidos?)(?![\p{L}\d])/imu.test(String(text || '').replace(/<!--[\s\S]*?-->/g, ''));
