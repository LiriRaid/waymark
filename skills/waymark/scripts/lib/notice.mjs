// What the user reads when a task ends (docs/adr/0099): one thing a line, what matters first. No model name they do not use any more, no command to copy, no code of the routine.
import path from 'node:path';
import { waymarkHome } from './paths.mjs';
import { readJson, writeJson } from './fs.mjs';

export const NEW_SESSION = 200000; // tokens of context over which the next task is cheaper in another session
const LABEL = { Decision: 'Decisión', Verificar: 'Tipos y lint', Tests: 'Pruebas', Suite: 'Suite completa', Review: 'Revisión', Enrutar: 'Procedimientos', Recordar: 'Memoria', Previos: 'Fallos previos', Notas: 'Notas' };
export const labelOf = (k) => LABEL[k] || k;
const INNER = new Set(['Secretos', 'Cadena', 'Recordar', 'Enrutar', 'Commit', 'Notas', 'Docs']); // the routine's own: said only when they are not fine
const FIRST = ['Cierre', 'Evidencia', 'Tests', 'Verificar', 'Build', 'Suite', 'Review', 'Juicio', 'Ojos', 'Decision', 'Subtareas'];
const HOW = {
  Cierre: 'el bloque de cierre está incompleto', Evidencia: 'comprobar lo hecho después del último cambio', Verificar: 'pasar los tipos o el lint después del último cambio', Tests: 'la prueba de lo que cambió, y verla pasar',
  Suite: 'pasar la suite completa', Build: 'compilar después del último cambio', Review: 'la revisión de código', Ojos: 'mirar la pantalla después del último cambio', Decision: 'decir qué se decidió y por qué', Juicio: 'el juicio del plan',
  Subtareas: 'quedan subtareas sin hacer', Documentación: 'la documentación todavía nombra algo que cambió', Enrutar: 'no se cargó el departamento de la tarea', Previos: 'demostrar que el fallo ya estaba antes', Commit: 'un commit salió sin el número de la tarea', Secretos: 'hay algo que parece una clave en lo que se cambió', Cadena: 'el registro no encaja con el anterior', Docs: 'mirar la documentación antes de repetir un comando que falla',
};
// What the record knows more than the label: the document and its line, the repository with no build, the fields missing, the login that waits.
function detail(k, cause) {
  const c = String(cause || '');
  if (k === 'Cierre') { const l = [/^the "## Cierre/.test(c) && 'no se escribió', /^Resultado: hecho \|/m.test(c) && 'falta Resultado', /^Evidencia:/m.test(c) && 'falta Evidencia', /^Aprendido:/m.test(c) && 'falta Aprendido', /answer each numbered item/.test(c) && 'hay puntos del pedido sin responder', /parcial leaves work undone|while item/.test(c) && 'queda trabajo por terminar'].filter(Boolean); return l.length ? `el cierre está incompleto: ${l.join(', ')}` : ''; }
  if (k === 'Ojos' && /sign-in page/.test(c)) return 'mirar la pantalla: la app pide iniciar sesión; inicia sesión en esa pestaña y avisa';
  if (k === 'Enrutar') return /procedures\.md/.test(c) ? 'no se leyeron los procedimientos del departamento' : /as a question/.test(c) ? 'se trató como una pregunta y cambió ficheros' : '';
  const lost = k === 'Decision' && c.match(/reported (\d+) finding\(s\) and (\d+) never/);
  if (lost) return `la revisión dio ${lost[1]} hallazgos y ${lost[2]} no te llegaron: que el agente diga qué hizo con cada uno`;
  const at = k === 'Documentación' ? c.match(/[\w./\\-]+\.\w+:\d+/g) : k === 'Build' ? c.match(/that has none: ([^(]+)/)?.slice(1) : k === 'Tests' ? c.match(/[\w.-]+(?:[._](?:spec|test)|_spec|_test)\.\w+/g) : null;
  return at?.length ? `${HOW[k]} (${[...new Set(at.map((x) => x.trim()))].slice(0, 3).join(', ')})` : '';
}
const pad = (s) => s.padEnd(11, ' ');
const M = (n) => `${(n / 1e6).toFixed(2).replace('.', ',')} M`;

// Asked once per model, never at each task: how the estimate gets better, with words and no command.
function askQuota(ev) {
  if (!ev.model || !/^(none|default|pairs:[12]|family:.+)$/.test(String(ev.quotaBy || ''))) return false;
  const file = path.join(waymarkHome(), '.quota-asked.json'), seen = readJson(file, {});
  if (seen[ev.model]) return false;
  try { writeJson(file, { ...seen, [ev.model]: Date.now() }); } catch { return false; }
  return true;
}

// rec: the record ({ id, outcome, unresolved }); ev: its evaluation; extras: lines other parts of the hook add. → the notice, a line per thing
export function closeNotice(rec, ev, { context = 0, ask = true, extras = [] } = {}) {
  const steps = Object.entries(ev.steps || {}).sort(([a], [b]) => (FIRST.indexOf(a) + 1 || 99) - (FIRST.indexOf(b) + 1 || 99)), reasons = ev.reasons || {}, result = rec.outcome?.result || '';
  const left = steps.filter(([k, v]) => v === false || (v === 'exception' && !reasons[k])), marks = (f) => steps.filter(([k, v]) => f(v, k)).map(([k]) => labelOf(k));
  const good = steps.filter(([k, v]) => (v === true || v === 'warn') && !INNER.has(k)), cut = steps.some(([, v]) => v === 'na');
  const seen = rec.observed?.tests, unseen = !!(seen?.notRed?.length || seen?.afterCode?.length); // a test that never failed without the change shows less, and it is said
  const state = cut ? 'cortada: no se evaluó' : /^bloqueado/.test(result) ? 'bloqueada' : /^parcial/.test(result) ? 'a medias' : left.length ? `terminada, con ${left.length} cosa${left.length > 1 ? 's' : ''} por completar` : 'completa';
  const by = String(ev.quotaBy || ''), pct = ev.quotaPct === null || ev.quotaPct === undefined ? '' : by.startsWith('measured') ? `${ev.quotaPct === 0 ? 'menos del 1' : `el ${String(ev.quotaPct).replace('.', ',')}`} % de tu ventana de 5 h (medido${by === 'measured:shared' ? `, con otra sesión activa${ev.quotaOwn !== undefined ? `; esta, cerca del ${ev.quotaOwn > 0 && ev.quotaOwn < 1 ? '1' : String(ev.quotaOwn).replace('.', ',')} %` : ''}` : ''})` : `cerca del ${String(ev.quotaPct).replace('.', ',')} % de tu ventana de 5 h (estimado)`;
  return [
    `Waymark · ${String(rec.id || '').replace(/^\d{4}-\d{2}-\d{2} · /, '')} · ${state}`,
    ...left.slice(0, 5).map(([k, v]) => `${v === false ? '✘' : '⚠'} Falta: ${detail(k, k === 'Decision' ? (rec.unresolved || []).join('\n') : rec.causes?.[k]) || HOW[k] || labelOf(k)}`), ...(left.length > 5 ? [`   y ${left.length - 5} más`] : []),
    ...(good.length ? [good.map(([k]) => `✔ ${labelOf(k)}${k === 'Tests' && unseen ? ' (sin verla fallar antes)' : ''}`).join('   ')] : []),
    ...steps.filter(([k, v]) => v === 'exception' && reasons[k]).map(([k]) => `⚠ ${labelOf(k)}: ${String(reasons[k]).replace(/^[^(]*\((.*)\)$/, '$1').slice(0, 140)}`),
    ...(marks((v) => v === 'omitted').length ? [`Omitido por ti: ${marks((v) => v === 'omitted').join(', ')}`] : []),
    ...(ev.tokens ? [`${pad('Consumo')}${M(ev.tokens)} tokens${pct ? ` · ${pct}` : ''}`] : []),
    ...(ask && askQuota(ev) ? [`${pad('')}Para afinarlo, dime una vez cuánto marcó: «la cuota marcó 3 %»`] : []),
    ...(context ? [`${pad('Contexto')}${Math.round(context / 1000)}k · ${context > NEW_SESSION ? 'la próxima tarea, mejor en una sesión nueva: la retoma sola' : 'cabe otra tarea en esta sesión'}`] : []),
    ...extras.map((x) => String(x || '').replace(/^[\s·]+/, '').trim()).filter(Boolean),
    ...(result === 'hecho' ? ['¿Quedó como lo pediste? Responde «sí»'] : []),
  ].join('\n');
}
// "la cuota marcó 3 %", "me marcó 2,5% de cuota": the user's own reading → the number, or null.
export function quotaSaid(prompt) {
  const m = String(prompt || '').match(/(?:cuota[^.\n\d]{0,30}marc[oó]|marc[oó][^.\n\d]{0,20})\s*(\d{1,2}(?:[.,]\d+)?)\s*%/i);
  return m && /cuota/i.test(prompt) && String(prompt).length < 200 ? Number(m[1].replace(',', '.')) : null;
}
