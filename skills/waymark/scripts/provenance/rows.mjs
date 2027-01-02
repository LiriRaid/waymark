// Waymark · the rows tasks.md prints from records that are not a closed task's own line (docs/adr/0012).
import { openPlans, planLine } from '../lib/plan.mjs';
import { titleOf } from './title.mjs';
export { confirmOrder } from '../lib/order.mjs';

// The user's own steps of a task the hook closed as hecho: their manual test is "pendiente tuyo", a step (deploy, PR) is "tuyo".
export const ownedCell = (owned) => {
  const steps = owned.filter((s) => s !== 'manual');
  return `hecho (${[...(owned.includes('manual') ? ['pendiente tuyo: prueba manual'] : []), ...(steps.length ? [`${steps.join(', ')}: tuyo`] : [])].join('; ')})`;
};

// A turn the hook deferred (a review or an agent still running in the background) or could not judge (kind "unevaluated") that no later close of its session covers:
// it is listed, the newest `limit`, so it is not left blank when its evaluation never comes.
export function unjudgedRows(all, { cell, clip, limit = 4 }) {
  // covered (ADR 0069) by a later close of its session, a later close that holds one of its files (another session finished the work), or a later "resolved" record (`W evaluate`)
  const norm = (p) => String(p || '').replaceAll('\\', '/').toLowerCase();
  const closes = (all || []).filter((r) => r.id && r.session), resolved = (all || []).filter((r) => r.kind === 'resolved');
  const covered = (r) => {
    const at = Date.parse(r.at), mine = new Set((r.files || []).map(norm));
    return resolved.some((x) => Date.parse(x.at) > at) || closes.some((c) => Date.parse(c.at) > at && (c.session === r.session || (c.files || []).some((f) => mine.has(norm(f)))));
  };
  // a task left open for several turns is one line: its newest turn, and how many it had
  const tasks = new Map();
  for (const r of (all || []).filter((x) => x.kind === 'unevaluated' && x.prompt && !covered(x))) { const k = `${r.session} ${r.prompt}`, turns = (tasks.get(k)?.turns || 0) + 1; tasks.delete(k); tasks.set(k, { ...r, turns }); }
  return [...tasks.values()]
    .slice(-limit).map((r) => clip(`- not evaluated · ${r.agent ? `${cell(r.agent)} ` : ''}${new Date(r.at).toLocaleString('sv').slice(0, 16)} · "${clip(cell(titleOf(r)), 80)}"${r.turns > 1 ? ` (${r.turns} turns)` : ''} · ${cell(String(r.cause || '').replace(/^unevaluated:/, ''))}`, 200));
}
// The work orders with something left (.waymark/orders/), each with the step to go on from: read before exploring.
export const planRows = (dir) => openPlans(dir).slice(0, 3).map((p) => `- ${p.id} · open work order (read it before exploring): ${planLine(p)}`);
