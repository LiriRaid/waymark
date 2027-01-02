// Waymark · "where was I?" (docs/adr/0088): what the last work of a project leaves, whole and in order, for a new session or another agent: the ask, the plan with its
// tasks and subtasks, the decisions, the context and the next step. From the records, the open plan and the open turns; it calls no model and reads no transcript.
import fs from 'node:fs';
import path from 'node:path';
import { openPlans } from './plan.mjs';
import { base } from '../provenance/ids.mjs';
import { titleOf } from '../provenance/title.mjs';
import { exactPoint } from './step.mjs';

const E = '(?![\\p{L}\\p{N}])', S = '(?<![\\p{L}\\p{N}])';
const WHERE = new RegExp(`${S}(?:(?:por|en|a)?\\s*d[oó]nde\\s+(?:voy|vamos|[ií]ba(?:mos)?|(?:nos\\s+|me\\s+|te\\s+)?qued\\p{L}+|est[aá]bamos)|en\\s+qu[eé]\\s+(?:(?:nos\\s+|me\\s+)?qued\\p{L}+|vamos|voy|[ií]ba(?:mos)?|est[aá]bamos|estamos)|lo\\s+[uú]ltimo(?:\\s+que)?(?:\\s+(?:se\\s+)?(?:trabaj|hic|hiz|vimos|toc)\\p{L}*)?|qu[eé]\\s+(?:est[aá]bamos|[ií]bamos)\\s+(?:haciendo|a\\s+hacer)|qu[eé]\\s+(?:falta|queda|sigue|quedó\\s+pendiente)(?=\\s*(?:\\?|$|por\\s+hacer|pendiente|ahora))|where\\s+(?:were\\s+we|was\\s+i|am\\s+i|did\\s+we\\s+(?:leave|stop)|we\\s+left)|what(?:'s|\\s+is)\\s+left|what\\s+was\\s+the\\s+last|what\\s+were\\s+we)${E}`, 'iu');
// Does the prompt ask where the work stands, or to go on from there? Read in a short prompt only: a long one is an ask of its own that happens to say it.
export const asksWhere = (prompt) => { const t = String(prompt || '').trim(); return t.length > 0 && t.length <= 400 && WHERE.test(t); };

const line = (s, n) => { const t = [...String(s || '').replace(/\s+/g, ' ').trim()]; return t.length > n ? `${t.slice(0, n - 1).join('')}…` : t.join(''); };
const MARK = { done: '✔', failed: '✘', open: '▶' };
const field = (cierre, name) => String(cierre || '').replace(/\*\*|__/g, '').match(new RegExp(`^[ \\t]*${name}:[ \\t]*(.+)$`, 'im'))?.[1]?.trim() || '';
const list = (title, rows) => (rows.length ? [`${title}:`, ...rows.map((r) => `- ${r}`)] : []);

// One task and its follow-ups, newest last, as the parts of a plan.
function taskParts(rs) {
  const last = rs.at(-1), one = (f) => [...new Set(rs.flatMap(f).filter(Boolean))];
  const subs = new Map(rs.flatMap((r) => r.subtasks || []).map((s) => [s.id, s])), points = new Map(rs.flatMap((r) => r.observed?.judgement?.points || []).map((p) => [p.id, p]));
  const decided = one((r) => [...(r.decisions || []).filter((d) => d.chosen).map((d) => `${line(d.question, 90)} → ${line(d.chosen, 120)} (tuya)`), ...(r.observed?.decided || []).map((d) => line(d, 170))]);
  const files = one((r) => (r.files || []).map((f) => path.basename(String(typeof f === 'string' ? f : f.path)))), result = field(last.cierre, 'Resultado') || last.outcome?.result || 'sin cierre';
  return [
    `## ${rs.map((r) => r.id).filter(Boolean).at(-1) || 'tarea sin cerrar'} · ${last.agent || '?'} · ${new Date(last.at).toLocaleString('sv').slice(0, 16)} · ${line(result, 160)}`,
    ...list('Pedido', one((r) => (r.prompts?.length ? r.prompts : [r.prompt])).slice(-4).map((p) => line(p, 320))),
    ...(rs.findLast((r) => r.plan) ? ['Plan:', String(rs.findLast((r) => r.plan).plan).trim()] : []),
    ...list('Tareas y subtareas', [...subs.values()].map((s) => `${MARK[s.state] || '▶'} ${s.id} ${line(s.text, 110)}`)),
    ...list('Decisiones', decided.slice(-8)),
    ...list('Juicio', [...points.values()].map((p) => `${MARK[p.state]} ${p.id} ${line(p.text, 90)}${p.evidence ? ` ← ${line(p.evidence, 80)}` : ''}`)),
    ...(files.length ? [`Archivos: ${files.slice(0, 12).join(', ')}${files.length > 12 ? ` y ${files.length - 12} más` : ''}`] : []),
    ...(field(last.cierre, 'Evidencia') ? [`Evidencia: ${line(field(last.cierre, 'Evidencia'), 220)}`] : []),
    ...(field(last.cierre, 'Aprendido') ? [`Aprendido y siguiente paso: ${line(field(last.cierre, 'Aprendido'), 240)}`] : []),
    ...list('Quedó sin hacer', [...new Set([...(last.outcome?.pending || []), ...Object.keys(last.causes || {})])].slice(0, 6)),
    ...(!last.commits?.length && last.suggestedCommits?.length ? list('Commits sugeridos, sin hacer entonces', last.suggestedCommits.map((c) => line(c.message, 110))) : []),
  ];
}

const workOf = (records) => (records || []).filter((r) => r.id || (r.kind === 'unevaluated' && (r.files?.length || r.plan)));
// The turns that ended with no close after the last closed task, of other sessions.
export const leftHalf = (records, mine = '') => { const work = workOf(records), last = work.findLastIndex((r) => r.id); return work.slice(last + 1).filter((r) => r.session !== mine); };
// `records` oldest first (readTaskRecords), `opened` the open turns of open.json ({ next, prompt, at, agent }), `mine` this session's own. → the text, or '' with nothing to tell
export function resumeText(home, records, { opened = [], mine = '', max = 4000, order = '' } = {}) { // order: the one the ask names, else the newest
  const work = workOf(records), out = [], plans = home?.dir ? openPlans(home.dir) : [];
  const closed = work.filter((r) => r.id), newest = closed.at(-1), after = leftHalf(records, mine), first = (order && plans.find((x) => x.id === order)) || (order ? null : plans[0]);
  if (first) { try { out.push(exactPoint(home, first, records), ''); } catch {} out.push(...list('Otras tareas sin terminar', plans.filter((x) => x !== first).slice(0, 4).map((x) => `${x.id} · ${line(x.title, 80)}${x.next ? ` — sigue ${line(x.next, 80)}` : ''}`))); }
  for (const p of first ? [first] : []) { let text = ''; try { text = fs.readFileSync(p.file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim(); } catch {} if (text) out.push(`Orden de trabajo abierta (.waymark/orders/${path.basename(p.file)}, ${new Date(p.at).toLocaleDateString('sv')}):`, text.length > max * 0.4 ? `${text.slice(0, Math.round(max * 0.4))}\n… (entero en el archivo)` : text, ''); }
  if (after.length) out.push('Quedó a medias, sin cerrar:', ...taskParts([Object.assign({}, ...after, { prompts: [...new Set(after.map((r) => r.prompt).filter(Boolean))], files: [...new Set(after.flatMap((r) => r.files || []))] })]), '');
  if (newest) out.push('Lo último cerrado:', ...taskParts(closed.filter((r) => base(r.id) === base(newest.id))), '');
  const before = [...new Map(closed.filter((r) => base(r.id) !== base(newest?.id)).map((r) => [base(r.id), r])).values()].slice(-3).reverse();
  out.push(...list('Antes', before.map((r) => `${r.id} · ${line(field(r.cierre, 'Resultado') || r.outcome?.result || '?', 60)} · ${line(titleOf(r), 110)}`)));
  out.push(...list('Turnos abiertos en otra sesión', opened.slice(0, 2).map((o) => `${o.next}${o.agent ? ` (${o.agent})` : ''}: ${line(titleOf(o), 110)}`)));
  const text = out.join('\n').trim();
  return text.length > max ? `${text.slice(0, max - 60).replace(/\n[^\n]*$/, '')}\n… (entero: W resume, W tasks "<ID>")` : text;
}
