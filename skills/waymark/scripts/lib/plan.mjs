// Waymark · the plan of a task and its judgement (docs/adr/0086, 0101): the open work in .waymark/orders/, the checkable points J1 … J7 the judgement left, and how the Cierre answers them.
import path from 'node:path';
import { adoptPlans, openOrders } from './order.mjs';

export const PLAN_FILE = /[\\/]\.waymark[\\/](?:orders|plans)[\\/]([^\\/\s"'`]+)\.md/; // the work orders, and the plans of 2.0.24
const MARK = { '✔': 'done', '✘': 'failed' };

// The points a text names: "J1 <statement>", "J1 ✔ <evidence>" or "✔ J1 …", one per line, or separated by " · " or by a comma or semicolon before another point. A part with no point of its own belongs to the
// one before it. → [{ id, state: open | done | failed, text }]
export function pointsOf(text) {
  const out = [];
  for (const line of String(text || '').replace(/\*\*|__/g, '').split('\n')) {
    let last = null;
    for (const part of line.split(/\s+·\s+|[,;]\s+(?=(?:[✔✘]\s*)?J[1-9]\d?(?![\p{L}\d]))/u)) {
      const m = part.match(/^[\s\-*|>]*(?:Juicio:\s*)?([✔✘])?\s*(J[1-9]\d?)(?![\p{L}\d])[ \t]*[:.)]?\s*([✔✘])?[ \t]*(.*?)\s*\|?\s*$/u);
      if (m) out.push(last = { id: m[2], state: MARK[m[1] || m[3]] || 'open', text: m[4].trim() });
      else if (last && part.trim()) last.text += `${last.text ? ' · ' : ''}${part.trim()}`;
    }
  }
  return out;
}
export const saidSkip = (text) => String(text || '').replace(/\*\*|__/g, '').match(/^[\s\-*>]*Juicio:\s*(?:omitido\b|no\s*\().{3,}/im)?.[0].trim().slice(0, 160) || null;

// The risk a text names, "**Riesgo:** cambia la respuesta de la API que usa el front", on a line of its own; the last one said counts. "ninguno", a bare "bajo" or "alto" and an unfilled
// form name nothing. → the risk or ''
const NO_RISK = /^(?:(?:ning[uú]n[oa]?(?:\s+(?:grave|importante|real|relevante|serio|concreto))?|no|nada|none|n\/a)(?=\s*(?:$|[.,;:(←—-]|<-))|ning[uú]n\s+riesgo|sin\s+riesgo|no\s+(?:hay|aplica)\b|(?:muy\s+)?(?:baj[oa]|low)(?=\s*(?:$|[.,;:(←—-]|<-))|(?:medi[oa]|alt[oa]|medium|high)[\s.]*$|<|…|-+$)/iu;
export function riskOf(text) {
  const said = [...String(text || '').replace(/\*\*|__/g, '').matchAll(/^[ \t]*(?:[-*>][ \t]+)?(?:Riesgo|Risk):[ \t]*(.+)$/gim)].map((m) => m[1].trim()).pop() || '';
  return NO_RISK.test(said) ? '' : said.slice(0, 160);
}

// The work left open in a project, newest first: every order with something to do, whatever its age (lib/order.mjs). A plan 2.0.24 left is taken in first, as it is.
export const openPlans = (dir) => { try { adoptPlans(dir); } catch {} return openOrders(dir); };
export const planLine = (p) => `.waymark/orders/${path.basename(p.file)}${p.total ? ` · ${p.done}/${p.total}` : ''}${p.next ? ` · ▶ ${p.next}${p.waiting ? ' (espera tu prueba)' : ''}` : ''} · ${new Date(p.at).toLocaleDateString('sv')}`;
const named = (t) => String(t.input?.file_path || t.input?.command || t.input?.patch || t.input?.input || '');
const WRITES = /(?<![\d&])>|\b(?:tee|set-content|add-content|out-file|sed\s+-i)\b/i;
const wrote = (t) => !/^(?:Read|Grep|Glob)$/.test(t.name) && (t.input?.command === undefined || WRITES.test(String(t.input.command).replace(/\d?>\s*(?:\/dev\/null|\$null|&\d)/g, '')));
// What the task's judgement shows. `tools` are its calls in order, `texts` what the agent said before the Cierre, `isCode` a call that changed code. The judges are the
// agents launched between the skill and the first code change; `sees` says the agent's transcript shows them; `planText` reads a plan file from disk. A plan this session
// only took up, with its points in it, was judged by the one that wrote it (`earlier`).
// `found`: the risk appeared once the plan was written, so its judgement could only come after the first change.
// → null with no plan, else { plan, ran, judges, points, risk?, skipped?, late?, found?, unseen? }
export function judgementOf({ tools, texts, reply, subtasks, isCode, sees, planText = () => '' }) {
  const uses = tools.filter((t) => !t.error && PLAN_FILE.test(named(t))), onDisk = [...new Set(uses.map((t) => named(t).match(PLAN_FILE)[1]))].map(planText).join('\n');
  const written = uses.map((t) => [t.input.content, t.input.new_string, ...(t.input.edits || []).map((e) => e.new_string), t.input.command, t.input.patch].filter(Boolean).join('\n'));
  const said = [...texts, ...written, onDisk].join('\n'), points = new Map();
  for (const p of pointsOf(said)) if (!points.has(p.id) || (points.get(p.id).state !== 'open' && p.state === 'open')) points.set(p.id, p);
  const skipped = saidSkip(said) || saidSkip(reply), planned = riskOf([...written, onDisk].join('\n')), risk = riskOf(texts.join('\n')) || planned; // named in the chat after the plan was written counts too
  if (!written.length && !subtasks && !points.size && !skipped && !risk) return null;
  const answers = new Map(pointsOf(reply).filter((p) => p.state !== 'open' && p.text.length > 2).map((p) => [p.id, p]));
  const at = tools.findIndex((t) => t.name === 'Skill' && /(?:^|:)judgement$/.test(String(t.input?.skill || ''))), code = tools.findIndex(isCode), end = code < 0 ? tools.length : code;
  const earlier = at < 0 && uses.length > 0 && !wrote(uses[0]) && (code < 0 || tools.indexOf(uses[0]) < code) && pointsOf(onDisk).length > 0;
  const judges = at < 0 ? 0 : tools.slice(at + 1, end).filter((t) => /^(?:Agent|Task)$/.test(t.name)).length;
  return {
    plan: written.length ? 'file' : 'chat', ran: earlier || (at >= 0 && at < end), judges, ...(earlier ? { earlier: true } : {}), ...(at > end ? { late: true, ...(risk && !planned && written.length ? { found: true } : {}) } : {}), ...(sees && at >= 0 && at < end && !judges ? { unseen: true } : {}), ...(skipped ? { skipped } : {}), ...(risk ? { risk } : {}),
    points: [...points.values()].slice(0, 12).map((p) => ({ id: p.id, state: answers.get(p.id)?.state || 'open', text: p.text.slice(0, 160), ...(answers.has(p.id) ? { evidence: answers.get(p.id).text.slice(0, 160) } : {}) })),
  };
}
// A judgement is due for a risk the plan names; one that ran, or whose points the plan holds, is read to its end (docs/adr/0101).
export const judgementDue = (j) => !!j && !j.skipped && !!(j.risk || j.ran || j.late || j.points.length);
// What the testigo "Juicio" lacks, from judgementOf.
export function judgementGaps(j) {
  if (!judgementDue(j)) return [];
  const out = [], open = j.points.filter((p) => p.state === 'open').map((p) => p.id);
  if (j.late && !j.found) out.push('the judgement of the plan ran after the first code change: it belongs before it');
  else if (!j.ran && !j.late) out.push(`no judgement of the plan before the first code change${j.risk ? `, and it names a risk (${j.risk})` : ''}: load \`judgement\`, or say "Juicio: omitido (<why>)"`);
  else if (j.unseen) out.push('`judgement` was loaded and launched no judge before the first code change');
  if (j.ran && !j.points.length) out.push('the judgement left no checkable point (J1 …)');
  if (open.length) out.push(`point(s) of the judgement not answered in the Cierre: ${open.join(', ')} ("Juicio: J1 ✔ <evidence> · J2 ✘ <file:line>")`);
  return out;
}
