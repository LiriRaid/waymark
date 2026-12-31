// Waymark · the last real step of a task (docs/adr/0109), written by the pre-tool hook as each change and each check happens, beside the task's order:
// .waymark/orders/<date>-T<n>.step.json. A session that is cut (the usage limit, a crash, a closed window) writes nothing more, so what it was doing is on disk already.
// It holds file names, lines and commands, never content. It leaves with the task. Nothing here calls a model or a process.
import fs from 'node:fs';
import path from 'node:path';
import { maskSecrets } from '../provenance/secrets.mjs';
import { readPlan, stepFile } from './order.mjs';

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
export function readStep(dir, id) { try { return JSON.parse(read(stepFile(dir, id))); } catch { return null; } }
const short = (c) => maskSecrets(String(c).replace(/\s+/g, ' ').trim()).slice(0, 160);
// files: [{ file (from the project's root), line }] of a change; command: a shell command that changes the project; check: one that proves it.
export function noteStep(dir, id, { agent, session, files = [], command = '', check = '', warned }, now = Date.now()) {
  const file = stepFile(dir, id), was = readStep(dir, id) || {};
  if (!file) return null;
  const st = { ...was, id, agent, session, at: now, files: { ...was.files } };
  for (const f of files) { delete st.files[f.file]; st.files[f.file] = now; st.last = { ...f, at: now }; }
  if (command) st.last = { ...(files[0] || {}), command: short(command), at: now };
  if (check) st.checked = { command: short(check), at: now };
  if (warned) st.warned = warned;
  st.files = Object.fromEntries(Object.entries(st.files).slice(-40));
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(st)); fs.renameSync(`${file}.${process.pid}.tmp`, file); } catch { return null; }
  return st;
}
// Where a piece of text starts in a file, as the change is about to replace it. → its line, or 0
export function lineOf(file, text) {
  if (!text) return 0;
  try { if (fs.statSync(file).size > 1024 * 1024) return 0; } catch { return 0; }
  const whole = read(file).replace(/\r\n/g, '\n'), at = whole.indexOf(String(text).replace(/\r\n/g, '\n'));
  return at < 0 ? 0 : whole.slice(0, at).split('\n').length;
}

const CHANGED_AFTER = 10000; // a change lands a moment after its hook ran: only a later one is somebody else's
const when = (t) => new Date(t).toLocaleString('sv').slice(0, 16);
const base = (id) => String(id || '').replace(/[a-z]$/, '');
const bare = (s) => String(s || '').replace(/\s*(?:←|<-).*$/, '').trim();
// The point where a task stopped, for the user and for whoever goes on with it. `order`: its line of openOrders; `records`: the project's, for how the last turn ended. → text
export function exactPoint(home, order, records = []) {
  const p = readPlan(read(order.file), Number(order.id.match(/T(\d+)/)[1]), true), st = readStep(home.dir, order.id), rec = records.filter((r) => base(r.id) === order.id).at(-1);
  const open = p.subtasks.filter((s) => s.state !== 'done'), name = st?.last?.file ? path.basename(st.last.file) : '';
  const here = (name && open.find((s) => String(s.where || '').includes(name))) || open[0], rest = open.filter((s) => s !== here);
  const cause = rec?.outcome?.cause === 'external' ? String(rec.cierre || '').match(/Resultado:[^\n]*?\(([^)\n]*)\)/)?.[1] || 'una causa ajena a la tarea' : '';
  const half = [], moved = [];
  for (const [f, at] of Object.entries(st?.files || {})) {
    let m = 0; try { m = fs.statSync(path.resolve(home.root, f)).mtimeMs; } catch { moved.push(`${f} ya no está`); continue; }
    if (!st.last?.command && m > st.at + CHANGED_AFTER) moved.push(`${f} cambió después del corte`);
    if (!st.checked || st.checked.at < at) half.push(f);
  }
  const did = !st?.last ? '' : st.last.file && !st.last.command ? `cambio en ${st.last.file}${st.last.line ? `:${st.last.line}` : ''}` : `\`${st.last.command}\``;
  const checked = st?.checked && st.checked.at >= (st.last?.at || 0) ? `${did ? ', y después se lanzó ' : 'se lanzó '}\`${st.checked.command}\`` : '';
  const asks = p.decisions.filter((d) => d.kind === 'ask').map((d) => d.text), waits = [...p.subtasks.filter((s) => s.state === 'waiting').map((s) => `la prueba de ${s.id} · ${s.title}`), ...asks];
  const decided = p.decisions.filter((d) => d.kind === 'decided').map((d) => bare(d.text)).slice(-8), ids = (l) => l.map((s) => s.id).join(', ');
  return [
    `**${p.id} · ${p.title || order.title}** — ${cause ? `cortada por: ${cause}, el` : 'sin cerrar desde el'} ${when(st?.at || order.at)}${st?.agent || rec?.agent ? `, en ${st?.agent || rec.agent}` : ''}`,
    p.goal && `- Objetivo: ${p.goal}`, p.keeps && `- No cambia: ${p.keeps}`,
    p.subtasks.some((s) => s.state === 'done') && `- Hechas: ${ids(p.subtasks.filter((s) => s.state === 'done'))}`,
    (here || did || checked) && `- **Aquí quedó:** ${here ? `${here.id} · ${here.title}` : p.title}${did || checked ? ` — lo último: ${did}${checked}` : ''}`,
    half.length && `  - A medias: ${half.join(', ')} (sin probar)`,
    moved.length && `  - Ojo: ${moved.join('; ')}`,
    (here?.done || (!here && p.done)) && `  - Faltaba en esta subtarea: ${here?.done || p.done}`,
    rest.length && `- Después: ${ids(rest)}`,
    decided.length && `- Decidido y no se vuelve a preguntar: ${decided.join(' · ')}`,
    `- Espera al usuario: ${waits.join(' · ') || 'nada'}`,
  ].filter(Boolean).join('\n');
}
// How a task is taken up, for the agent that goes on with it, whichever it is.
export const GOES_ON = `Go on at its line "Aquí quedó". 1) If it names a file that changed or is gone, say it in one line and go on with what there is. 2) Finish what was half done first and pass its test. 3) Then the other subtasks in their order, with the same goal, the same decisions and what must not change: do not plan it again, repeat what is done, or explore what the order says; do not ask again what is decided. 4) If you think the plan is wrong, finish the subtask in hand and say it; do not change it yourself. 5) Close only when every subtask is done, with one Cierre and this same number.`;
