// Waymark · when to suggest the health review of the code (docs/adr/0090): the user hears it at a close, once a week at most, after TASKS tasks that changed code with no
// review in between. It costs the agent nothing: it goes in the notice, and the user asks for it when it suits them.
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome } from './paths.mjs';

const TASKS = 20, WEEK = 7 * 86400000, CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|css|scss|html|rb|py|go|rs|java|kt|cs|php|dart|swift)$/i;
export function healthNote(records, project, { state = path.join(waymarkHome(), '.health.json'), now = Date.now() } = {}) {
  const work = (records || []).filter((r) => r.id && !r.kind), last = work.findLastIndex((r) => (r.skills || []).some((s) => /(?:^|:)code-health$/.test(s)));
  const n = work.slice(last + 1).filter((r) => (r.files || []).some((f) => CODE.test(String(typeof f === 'string' ? f : f.path)))).length;
  if (n < TASKS) return '';
  let said = {};
  try { said = JSON.parse(fs.readFileSync(state, 'utf8')) || {}; } catch {}
  if (now - (said[project] || 0) < WEEK) return '';
  try { fs.mkdirSync(path.dirname(state), { recursive: true }); fs.writeFileSync(state, JSON.stringify({ ...said, [project]: now })); } catch { return ''; }
  return ` · ${n} tareas con código sin una revisión de salud del código: pide «revisa la salud del código» (busca código muerto, duplicado y sobreingeniería; solo lee)`;
}
