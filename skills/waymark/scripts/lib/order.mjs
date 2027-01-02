// Waymark · the plan, the close and the work order (docs/adr/0099, 0100). One reading of what the agent wrote in the chat, in the form that is read at a glance and in the older
// one in a line; and the document of each task, .waymark/orders/<date>-T<n>.md, that the hooks write from it as the task goes on. Nothing here calls a model or a process.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { maskSecrets } from '../provenance/secrets.mjs';

const NAME = /^(\d{4}-\d{2}-\d{2})-(T\d+)[a-z]?\.md$/;
const clean = (s) => String(s || '').replace(/\*\*|__/g, '').trim();
const fold = (s) => clean(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/:$/, '').trim();
const noFences = (t) => String(t || '').replace(/\r/g, '').replace(/^```[\s\S]*?^```[ \t]*$/gm, '');

// ---------- reading ----------
// A subtask line: "- [x] **T5.1 · <title>** — <proof>", with what stands in parentheses after the title: (después de T5.1), (añadido), (reabierta: <why>), (espera tu prueba).
const BOX = /^[ \t]*[-*][ \t]+\[([ xX✔✘])\][ \t]+(\*\*)?T(\d+)\.(\d+)[ \t]*·[ \t]*(.+)$/;
function boxOf(l) {
  const m = l.match(BOX);
  if (!m) return null;
  let title = m[5], rest = '';
  const end = m[2] ? title.indexOf('**') : title.search(/\s+(?:—|--)\s+|\s+\((?:despu[eé]s|a[nñ]adid|reabiert|espera)/i);
  if (end >= 0) { rest = title.slice(end).replace(/^\*\*/, ''); title = title.slice(0, end); }
  const asides = [...rest.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((x) => x[1]), notes = asides.join(', '), said = asides.find((x) => !/despu[eé]s de T\d|a[nñ]adid|reabiert|espera\s/i.test(x)), after = notes.match(/despu[eé]s de (T\d+\.\d+)/i)?.[1], reopened = notes.match(/reabiert[ao]\s*:?\s*([^,]*)/i);
  const waits = /espera\s+(?:tu|su|la)\s+(?:prueba|respuesta|visto)/i.test(rest), done = /[xX✔]/.test(m[1]), colon = /:\s*$/.test(clean(title)), proof = clean((rest.match(/^(?:\s*\([^()]*\))*\s*:\s+(.+)$/) || rest.match(/(?:—|--)\s*(.+)$/) || (colon && rest.match(/^\s*(\S.*)$/)))?.[1]) || (done && said ? clean(said) : '');
  return { n: Number(m[3]), id: `T${m[3]}.${m[4]}`, title: clean(title).replace(/:$/, ''), state: waits ? 'waiting' : done ? 'done' : m[1] === '✘' ? 'failed' : 'open', ...(after ? { after } : {}), ...(/a[nñ]adid[ao]/i.test(notes) ? { added: true } : {}), ...(reopened ? { reopened: reopened[1].trim() || 'por ti' } : {}), ...(proof ? { proof } : {}) };
}
const KEYS = [[/^que se hace$/, 'what'], [/^donde$/, 'where'], [/^listo cuando$/, 'done'], [/^prueba$/, 'test'], [/^riesgo$/, 'risk']];
const FIELDS = [[/^lo que se pide$/, 'asked'], [/^de que va$/, 'about'], [/^objetivo$/, 'goal'], [/^no cambia$/, 'keeps'], [/^se cumple cuando$/, 'doneWhen'], [/^riesgo$/, 'risk'], [/^resultado$/, 'result'], [/^que cambio$/, 'changed'], [/^por$/, 'by']];
const SECTIONS = [[/^tareas$/, 'tasks'], [/^decisiones$/, 'decisions'], [/^dependencias$/, 'deps'], [/^(?:lo que reviso el juez|juicio)$/, 'judge'], [/^evidencia$/, 'evidence'], [/^aprendido$/, 'learned'], [/^sigue$/, 'next'], [/^commits(?: hechos)?$/, 'commits'], [/^tus mensajes$/, 'messages'], [/^archivos$/, 'files'], [/^receta$/, 'recipe']];
const pick = (list, name) => list.find(([re]) => re.test(fold(name)))?.[1];
const MARK = { '✔': 'done', '✘': 'failed' };

// The text by its parts → [{ kind: 'title' | 'field' | 'section' | 'line', … }], in order: a "**Título**" or "## Título" alone opens a section, "**Campo:** value" is a field.
function parts(text) {
  const out = [];
  let section = null;
  for (const l of noFences(text).split('\n')) {
    const head = l.match(/^#{1,3}[ \t]+(.+)$/), bold = l.match(/^\*\*([^*:]+)\*\*[ \t]*(?:\([^()]*\)[ \t]*)?$/), field = l.match(/^\*\*([^*]+?):\*\*[ \t]*(.*)$/);
    if (head) { section = null; const known = pick(SECTIONS, head[1]); out.push({ kind: 'title', text: clean(head[1]) }); if (known || !/·/.test(head[1])) out.push(section = { kind: 'section', name: clean(head[1]), key: known, lines: [] }); }
    else if (bold) out.push(section = { kind: 'section', name: clean(bold[1]), key: pick(SECTIONS, bold[1]), lines: [] });
    else if (field) { section = null; out.push({ kind: 'field', name: field[1], key: pick(FIELDS, field[1]), value: field[2].trim() }); }
    else { out.push({ kind: 'line', text: l, in: section }); section?.lines.push(l); }
  }
  return out;
}
const bullets = (lines) => lines.map((l) => l.match(/^[ \t]*[-*][ \t]+(.+)$/)?.[1]).filter(Boolean);
// "- ✔ **J1** · <point> — <evidence>" and "- **J2** · <point> → <what it changes>".
const LATER = /T\d+[a-z]\b/; // the heading of a correction (T5b): it adds to its task and does not rename it
const pointOf = (b) => { const m = clean(b).match(/^([✔✘])?\s*(J[1-9]\d?)\s*([✔✘])?\s*(?:·|:|-)?\s*(.*)$/); if (!m) return null; const [text, evidence] = m[4].split(/\s+(?:—|--)\s+/); return { id: m[2], state: MARK[m[1] || m[3]] || 'open', text: text.trim(), ...(evidence ? { evidence: evidence.trim() } : {}) }; };

// The plan of task T<n> as these texts left it: each part takes its last word, a subtask keeps the lines it was planned with. Also reads the older forms: "Subtareas: T5.1 … · ✔T5.2 …"
// and the plan file of 2.0.24 (## Tareas, ## Avance). → { id, title, asked, about, goal, keeps, doneWhen, what, where, done, subtasks, decisions, points, … }
// own: the text is this task's file, so all of it is this task's whatever its heading says.
export function readPlan(text, n, own = false) {
  const p = { id: `T${n}`, title: '', subtasks: [], decisions: [], points: [], notes: [], loose: [] }, subs = new Map(), points = new Map(), decided = new Set();
  const put = (s) => { const was = subs.get(s.id); subs.set(s.id, { ...was, ...s, title: s.title || was?.title || '', ...(was?.added ? { added: true } : {}), ...(was && s.state === 'open' && was.state === 'done' && !s.reopened ? { state: 'done' } : {}) }); if (s.state === 'done') delete subs.get(s.id).reopened; };
  // the same decision said twice is one: with its reason, when one of them has it
  const what = (t) => fold(t.split(/\s*(?:←|<-)\s*/)[0]).replace(/[.;]$/, ''), decide = (t) => { const was = p.decisions.find((x) => x.kind === 'decided' && what(x.text) === what(t)); if (!was) p.decisions.push({ kind: 'decided', text: t }); else if (/←|<-/.test(t)) was.text = t; };
  let sub = null, mine = own, change = false; // change: the bullets right under "Qué cambió" are part of it
  for (const x of parts(text)) {
    if (x.kind === 'line' && change && /^[-*][ \t]/.test(x.text) && !boxOf(x.text) && !/^[-*][ \t]+(?:\*\*)?(?:Decid[ií]|Necesito que elijas):/.test(x.text)) { p.changed += `\n${x.text.trim()}`; continue; }
    if (x.kind !== 'line' || x.text.trim()) change = x.kind === 'field' && x.key === 'changed' && !!mine && !!x.value;
    if (x.kind === 'title') {
      const m = x.text.match(/(?:^|·\s*)(T\d+)[a-z]?\s*(?:·\s*(.+))?$/) || x.text.match(/(T\d+)[a-z]?\s*·\s*(.+)$/), about = m && Number(m[1].slice(1)) === Number(n);
      if (/^(?:plan|cierre|t\d)/i.test(fold(x.text))) { mine = !!about; if (about && m[2] && !(p.title && LATER.test(x.text))) p.title = m[2].trim(); }
      else if (own && !p.title && !pick(SECTIONS, x.text)) { p.title = x.text; p.bare = x.text; } // a heading with no number: the title
      sub = null;
    } else if (x.kind === 'field') {
      if (mine && x.key && x.value) p[x.key] = x.key === 'result' ? x.value.replace(/^[✔✘▶]\s*/, '') : x.value;
      sub = null;
    } else if (x.kind === 'line') {
      const l = x.text, box = boxOf(l);
      if (box) { sub = box.n === Number(n) ? box.id : null; if (sub) { const { n: _, ...s } = box; put(s); } continue; }
      const old = l.replace(/\*\*|__/g, '').match(/^[ \t]*Subtareas:[ \t]*(.+)$/i)?.[1];
      if (old) { for (const s of oldSubtasks(old, n)) put(s); sub = null; continue; }
      const flat = mine && l.match(/^(Juicio|Evidencia|Aprendido|Resultado):[ \t]*(.+)$/); // a close in the older form, a field a line
      if (flat && flat[1] === 'Juicio') for (const b of flat[2].split(/\s+·\s+/)) { const j = pointOf(b); if (j) points.set(j.id, { ...points.get(j.id), ...j }); }
      else if (flat && flat[1] !== 'Resultado') p[flat[1] === 'Evidencia' ? 'evidence' : 'learned'] = [flat[2].trim()];
      const kv = l.match(/^([ \t]*)[-*][ \t]+([^:]{3,16}):[ \t]*(.+)$/), key = kv && pick(KEYS, kv[2]);
      if (key && key !== 'risk' && kv[1].length >= 2 && sub) subs.get(sub)[key] = kv[3].trim();
      else if (key && mine && !kv[1].length) p[key] = kv[3].trim();
      else if (sub && /^[ \t]{2,}[-*][ \t]/.test(l)) { const s = subs.get(sub), more = `  ${l.trim().replace(/^\*/, '-')}`; if (!s.more?.includes(more)) s.more = [...(s.more || []), more]; } // a line of a subtask in the agent's own words
      else if (mine && (!x.in || (x.in.key && !/^[ \t]*[-*][ \t]/.test(l)) || (x.in.key === 'tasks' && !/T\d+\.\d+/.test(l))) && !flat && l.trim() && !/^\s*<!--/.test(l) && !/^[ \t>]*[-*]?[ \t]*(?:\*\*)?(?:Decid[ií]|Necesito que elijas):/.test(l)) p.loose.push(l.trim());
      const d = clean(l).match(/^[-*>]?\s*Decid[ií]:\s*(.{3,})$/), ask = clean(l).match(/^[-*>]?\s*Necesito que elijas:\s*(.{3,})$/);
      if (d) decide(d[1]);
      if (ask && !decided.has(ask[1])) { decided.add(ask[1]); p.decisions.push({ kind: 'ask', text: ask[1] }); }
    } else if (x.kind === 'section' && x.key !== 'tasks') sub = null;
  }
  for (const x of parts(text)) { // the sections, read whole
    if (x.kind !== 'section' || (p.bare && x.name === p.bare && !x.lines.some((l) => l.trim()))) continue;
    if (x.key === 'judge') for (const b of [...bullets(x.lines), ...x.lines.filter((l) => /^\s*(?:[✔✘]\s*)?J\d/.test(clean(l)))]) { const j = pointOf(b); if (j) points.set(j.id, { ...points.get(j.id), ...j, ...(j.state === 'open' && points.get(j.id)?.state ? { state: points.get(j.id).state } : {}) }); }
    else if (x.key === 'decisions') for (const b of bullets(x.lines).map(clean).filter((b) => !/^(?:Decid[ií]|Necesito que elijas):/.test(b))) decide(b);
    else if (x.key && x.key !== 'tasks') { const cut = x.lines.findIndex((l) => /^[ \t]*(?:[-*][ \t]+)?Commits sugeridos\b/i.test(clean(l))), l = bullets(cut < 0 ? x.lines : x.lines.slice(0, cut)); if (l.length) p[x.key] = l; }
    else if (/^avance$/.test(fold(x.name))) for (const s of oldSubtasks(x.lines.join(' · '), n, true)) put(s);
    else if (x.key === 'tasks') for (const l of x.lines) { const m = clean(l).match(/^[-*]\s*([✔▶✘])?\s*T(\d+)\.(\d+)\s+(?:·\s+)?(.+)$/); if (m && Number(m[2]) === Number(n)) { const [title, ...more] = m[4].split(/\s+·\s+/); put({ id: `T${m[2]}.${m[3]}`, title, state: MARK[m[1]] || 'open', ...Object.fromEntries(more.flatMap((o) => { const k = o.match(/^(files|proven by|needs):\s*(.+)$/i); return k ? [[{ files: 'where', 'proven by': 'done', needs: 'after' }[k[1].toLowerCase()], k[2]]] : []; })) }); } }
    else if (/^pedido$/.test(fold(x.name))) { const t = x.lines.join('\n').trim(); if (t && !p.asked) p.asked = t; }
    else { const body = x.lines.join('\n').trim(); if (body && !/^plan\b/i.test(x.name)) p.notes.push([x.name, body]); }
  }
  p.subtasks = [...subs.values()].sort((a, b) => Number(a.id.split('.')[1]) - Number(b.id.split('.')[1]));
  p.points = [...points.values()];
  return p;
}
// "T5.1 total · ✔T5.2 carrito · + T5.3 correo"; in an old plan's *Avance* the steps may be bare numbers ("✔1 esquema · ▶2 copia").
function oldSubtasks(line, n, bare = false) {
  return line.split(/\s+·\s+/).flatMap((s) => {
    const m = s.trim().match(/^([✔▶✘+])?\s*T(\d+)\.(\d+)\b\s*(?:·\s*)?(.*)$/u) || (bare && ((x) => x && [x[0], x[1], n, x[2], x[3]])(s.trim().match(/^([✔▶✘])?\s*(\d{1,2})\b[.)]?\s*(.*)$/u)));
    if (!m || Number(m[2]) !== Number(n)) return [];
    const [title, proof] = m[4].split(/\s+(?:—|--)\s+/);
    return [{ id: `T${n}.${m[3]}`, title: title.trim().slice(0, 120), state: MARK[m[1]] || 'open', ...(m[1] === '+' ? { added: true } : {}), ...(proof ? { proof } : {}) }];
  });
}

// The close in the form the hook, the records and engram have always read, whatever form it was written in: one field a line. A close already in that form passes as it is.
export function canon(reply) {
  const text = String(reply || ''), at = text.search(/^[ \t]*#{2,3}[ \t]*(?:\*\*)?Cierre\b/m);
  if (at < 0) return text;
  const body = text.slice(at);
  if (!/^\*\*(?:Evidencia|Tareas|Aprendido|Qu[eé] cambi[oó]:?)\*\*|^\*\*Resultado:\*\*[ \t]*[✔✘]/m.test(body)) return text;
  const out = [], one = (l) => l.map(clean).join('; ');
  let tail = [], stop = false;
  for (const x of parts(body)) {
    if (x.kind === 'section') stop = false;
    if (x.kind === 'title') out.push(`## ${x.text}`);
    else if (x.kind === 'field' && /^commits sugeridos\b/.test(fold(x.name))) { stop = true; tail.push(`Commits sugeridos: ${x.value}`.trim()); }
    else if (x.kind === 'field') out.push(`${clean(x.name)}: ${x.value.replace(/^[✔✘]\s*/, '')}`);
    else if (x.kind === 'section') {
      const b = bullets(x.lines.slice(0, x.lines.findIndex((l) => /^[ \t]*(?:Commits sugeridos|Tests|Review|Build|Ojos|Secretos|Juicio|Pedido)\b[^:]*:/.test(clean(l).replace(/^[-*][ \t]+/, ''))) >>> 0));
      if (x.key === 'tasks') { const s = x.lines.map(boxOf).filter(Boolean); if (s.length) out.push(`Subtareas: ${s.map((v) => `${v.state === 'done' ? '✔' : v.state === 'failed' ? '✘' : '▶'}${v.id} ${v.title}${v.proof ? ` — ${v.proof}` : ''}`.replace(/\s·\s/g, ', ')).join(' · ')}`); }
      else if (x.key === 'evidence' && b.length) {
        const said = (re) => b.map(clean).map((l) => l.match(re)?.[1]).filter(Boolean), seen = said(/^Observad[oa]s?:\s*(.+)$/i), check = said(/^Por comprobar:\s*(.+)$/i), rest = b.map(clean).filter((l) => !/^(?:Observad[oa]s?|Por comprobar|Inferid[oa]s?):/i.test(l)), inferred = said(/^Inferid[oa]s?:\s*(.+)$/i);
        out.push(`Evidencia: ${seen.length ? `observada ${[...seen, ...rest].join('; ')}` : `inferida de ${[...inferred, ...rest].join('; ') || 'lo leído'}`}${check.length ? ` (check: ${check.join('; ')})` : ''}`);
      } else if (x.key === 'judge') { const js = b.map(pointOf).filter(Boolean); if (js.length) out.push(`Juicio: ${js.map((j) => `${j.id}${j.state === 'open' ? '' : j.state === 'done' ? ' ✔' : ' ✘'} ${[j.text, j.evidence].filter(Boolean).join(' — ')}`.replace(/\s·\s/g, ', ')).join(' · ')}`); }
      else if (x.key === 'decisions') out.push(...b.map((l) => `Decidí: ${clean(l).replace(/^Decid[ií]:\s*/, '')}`));
      else if (x.key === 'learned') out.push(`Aprendido: ${one(b)}`);
      else if (x.key === 'next' && b.length) { const i = out.findIndex((l) => /^Aprendido: /.test(l)); if (i >= 0) out[i] += `; siguiente: ${one(b)}`; else out.push(`Aprendido: siguiente: ${one(b)}`); }
    } else if (/^[ \t]*(?:Commits sugeridos|Evidencia|Aprendido|Tests|Review|Build|Ojos|Secretos|Juicio|Documentaci[oó]n|Pedido|no comprobado)\b/i.test(clean(x.text).replace(/^[-*][ \t]+/, '')) || stop) { stop ||= /^[ \t]*(?:[-*][ \t]+)?Commits sugeridos\b/i.test(clean(x.text)); tail.push(x.text); } // the list of commits takes what follows it; the other lines, only themselves
    else if ((!x.in || !x.in.key) && x.text.trim()) { if (x.in && !x.in.told) { x.in.told = true; tail.push(`${x.in.name}:`); } tail.push(x.text); } // a part this reader does not know stays whole
  }
  return `${text.slice(0, at)}${out.join('\n')}\n${tail.join('\n')}`.trimEnd();
}

// ---------- the document ----------
export const orderFile = (dir, id) => { const m = String(id).match(/^(\d{4}-\d{2}-\d{2}) · (T\d+)/); return m ? path.join(dir, 'orders', `${m[1]}-${m[2]}.md`) : null; };
// The last step of the task beside its order (lib/step.mjs); it leaves when the task is finished.
export const stepFile = (dir, id) => orderFile(dir, id)?.replace(/\.md$/, '.step.json') || '';
const dropStep = (dir, id) => { try { fs.rmSync(stepFile(dir, id), { force: true }); } catch {} };
const numberOf = (id) => Number(String(id).match(/T(\d+)/)?.[1] || 0);
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const sha = (t) => crypto.createHash('sha256').update(t.replace(/\n\*\*Receta\*\*\n(?:- [^\n]*\n)*/, '')).digest('hex'); // the recipe is the hook's, added after the close: it is no change of the order

const subLine = (s) => { const notes = [s.after && `después de ${s.after}`, s.added && 'añadido', s.reopened && s.state !== 'done' && `reabierta: ${s.reopened}`, s.state === 'waiting' && 'espera tu prueba'].filter(Boolean).join(', '); return [`- [${s.state === 'done' ? 'x' : ' '}] **${s.id} · ${s.title}**${notes ? ` (${notes})` : ''}${s.state === 'failed' ? ' — ✘' : ''}${s.proof ? ` — ${s.proof}` : ''}`, ...[['Qué se hace', s.what], ['Dónde', s.where], ['Listo cuando', s.done], ['Prueba', s.test]].filter(([, v]) => v).map(([k, v]) => `  - ${k}: ${v}`), ...(s.more || [])].join('\n'); };
const mark = (j) => (j.state === 'done' ? '✔ ' : j.state === 'failed' ? '✘ ' : '');
// What has not happened yet is not written: a part with nothing in it does not appear. Each field is a paragraph: two lines together are joined in one by a Markdown viewer.
function render(p) {
  const field = (k, v) => (v ? `\n**${k}:** ${v}` : null), section = (k, l) => (l?.length ? `\n**${k}**\n${l.map((x) => (/^\s*- /.test(x) ? x : `- ${x}`)).join('\n')}` : null);
  return `${[`# ${p.id} · ${p.title || 'sin título'}`, field('Por', p.by), field('Lo que se pide', p.asked), field('De qué va', p.about), field('Objetivo', p.goal), field('No cambia', p.keeps), field('Se cumple cuando', p.doneWhen), field('Riesgo', p.risk),
    ...(p.subtasks.length ? [] : [(p.what || p.where || p.done) && '\n', p.what && `- Qué se hace: ${p.what}`, p.where && `- Dónde: ${p.where}`, p.done && `- Listo cuando: ${p.done}`]),
    p.result ? `\n**Resultado:** ${/^hecho/i.test(p.result) ? '✔' : /^(?:bloqueado|retirada)/i.test(p.result) ? '✘' : '▶'} ${p.result.replace(/^[✔✘▶]\s*/, '')}` : null, field('Qué cambió', p.changed),
    section('Tareas', p.subtasks.map(subLine)), section('Decisiones', p.decisions.map((d) => `${d.kind === 'ask' ? 'Necesito que elijas' : 'Decidí'}: ${d.text}`)), section('Dependencias', p.deps),
    section('Lo que revisó el juez', p.points.map((j) => `${mark(j)}**${j.id}** · ${j.text}${j.evidence ? ` — ${j.evidence}` : ''}`)), section('Evidencia', p.evidence), section('Aprendido', p.learned), section('Sigue', p.next), section('Receta', p.recipe),
    section('Commits', p.commits), section('Archivos', p.files), section('Tus mensajes', p.messages), ...p.notes.map(([k, v]) => `\n**${k}**\n${v}`)].filter((x) => x !== null && x !== undefined && x !== '').join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

// What the reader does not know stays as it was written, under *Notas*.
function keepLoose(p) {
  if (p.loose.length) p.notes = [...p.notes.filter(([k]) => k !== 'Notas'), ['Notas', [...new Set([...p.notes.filter(([k]) => k === 'Notas').flatMap(([, v]) => v.split('\n')), ...p.loose])].join('\n')]];
  p.loose = [];
  return p;
}
// Writes the order of a task from what it already said: `texts` the agent's own (the plan, its progress), `reply` its close, `prompts` the user's words. What an earlier turn or session wrote stays; only
// what these texts say again changes. A task with no plan leaves its ask and its result. → { file, sha, text }
export function writeOrder(dir, { id, level = 1, prompts = [], texts = [], reply = '', files = [], commits = [], deps = [], result = null, by = '', images = [], at = Date.now() }) {
  const file = orderFile(dir, id), n = numberOf(id);
  if (!file) return null;
  const was = read(file), before = was ? keepLoose(readPlan(was, n, true)) : null, p = readPlan([before ? render(before) : '', ...texts, reply].filter(Boolean).join('\n\n'), n);
  const letter = String(id).match(/T\d+([a-z])$/)?.[1];
  if (letter && before) goOn(p, before, `T${n}${letter}`, reply);
  if (before) p.notes = before.notes; else p.notes = p.notes.filter(([k]) => /^(?:encontrado|documentaci[oó]n)$/.test(fold(k)));
  const words = prompts.map((t) => maskSecrets(String(t).replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, '[pegado]').replace(/\s+/g, ' ').trim()).slice(0, 20000)).filter(Boolean); // whole (docs/adr/0106)
  p.messages = [...new Set([...(before?.messages || []), ...words.map((t) => `«${t}»`)])];
  if (!p.asked && words.length) p.asked = `«${words[0].slice(0, 300)}»`;
  if (!was && !p.title && !p.asked && !words.length && !p.subtasks.length) return null; // nothing was said yet
  if (!p.title) p.title = (words[0] || '').split(/[.\n](?:\s|$)|:?\s+\d+[.)]\s/)[0].slice(0, 80);
  if (by) p.by = !before?.by || before.by.split(' → ').at(-1) === by ? before?.by || by : `${before.by} → ${by}`; // who did each part, in order
  if (files.length) p.files = [...new Set([...(before?.files || []), ...files.map((f) => String(f).replace(/\\/g, '/'))])].slice(0, 80);
  if (deps.length) { const name = (l) => l.match(/`([^`]+)`/)?.[1], fresh = new Set(deps.map(name)); p.deps = [...(p.deps || []).filter((l) => !fresh.has(name(l))), ...deps]; } // what was found of each package it added (docs/adr/0114)
  if (commits.length) p.commits = [...new Set([...(before?.commits || []), ...commits.map((c) => `\`${String(c).slice(0, 10)}\``)])];
  // a task with steps left is not finished, whatever its close says
  p.result = result === 'hecho' && p.subtasks.some((s) => s.state !== 'done') ? `parcial (faltan ${p.subtasks.filter((s) => s.state !== 'done').map((s) => s.id).join(', ')})` : result ? (p.result && p.result.startsWith(result) ? p.result : result) : before?.result;
  if (!p.result) delete p.result;
  const joined = result ? joinLetters(file, p) : [];
  try { const kept = keepImages(file, images, at); if (kept.length) p.notes = [...p.notes.filter(([k]) => k !== 'Imágenes'), ['Imágenes', kept.map((f) => `- ${f}`).join('\n')]]; } catch {} // a help for who takes the task up: never in the way of the order
  const text = maskSecrets(render(p));
  if (/^hecho/i.test(p.result || '')) dropStep(dir, id);
  if (text !== was) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); }
  for (const f of joined) fs.rmSync(f, { force: true });
  return { file, sha: sha(text), text };
}
// The images the user sent in the task, beside its order so another session or agent has them too; on this machine, like the order, and for a month. The same one is kept once. → their names
const IMAGE_DAYS = 30, IMAGES = 8, IMAGE_MAX = 8 * 1024 * 1024, KIND = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
function keepImages(file, images, at) {
  const dir = path.dirname(file), stem = path.basename(file, '.md'), mine = new RegExp(`^${stem}-(\\d+)\\.(?:png|jpg|webp|gif)$`);
  let names = []; try { names = fs.readdirSync(dir); } catch {}
  const own = names.filter((f) => mine.test(f)).sort((a, b) => a.match(mine)[1] - b.match(mine)[1]);
  if (!images.length) return own;
  const sizes = new Map(own.map((f) => [f, fs.statSync(path.join(dir, f)).size]));
  for (const { type, data } of images) {
    const size = Buffer.byteLength(data, 'base64');
    if (!KIND[type] || size > IMAGE_MAX || own.length >= IMAGES) continue;
    const bytes = Buffer.from(data, 'base64');
    if (own.some((f) => sizes.get(f) === bytes.length && fs.readFileSync(path.join(dir, f)).equals(bytes))) continue;
    if (!own.length) for (const f of names) if (/-T\d+-\d+\.(?:png|jpg|webp|gif)$/.test(f) && at - fs.statSync(path.join(dir, f)).mtimeMs > IMAGE_DAYS * 86400000) fs.rmSync(path.join(dir, f), { force: true });
    const name = `${stem}-${own.length + 1}.${KIND[type]}`;
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), bytes); own.push(name); sizes.set(name, bytes.length);
  }
  return own;
}
// A correction closes in the order of its task (T5b in T5): what it changed, proved and taught goes after what was there, and said again it takes its own place.
function goOn(p, before, name, reply) {
  const own = readPlan(reply, Number(name.match(/\d+/)[0]));
  if (own.changed && before.changed) p.changed = [...before.changed.split('\n').filter((l) => !l.startsWith(`- ${name}: `)), `- ${name}: ${own.changed.replace(/\n[-*][ \t]+/g, '; ')}`].join('\n');
  for (const k of ['evidence', 'learned']) if (own[k]?.length && before[k]?.length) p[k] = [...new Set([...before[k], ...own[k]])];
}
// The agent may open the order of a correction with its letter: it is the one of its task. Its plan goes there as a note, and the file leaves.
function joinLetters(file, p) {
  const dir = path.dirname(file), stem = path.basename(file, '.md');
  let names = []; try { names = fs.readdirSync(dir).filter((f) => f.startsWith(stem) && /^[a-z]\.md$/.test(f.slice(stem.length))); } catch {}
  for (const f of names) {
    const q = readPlan(read(path.join(dir, f)), numberOf(stem), true), lines = [q.goal && `Objetivo: ${q.goal}`, q.what && `Qué se hace: ${q.what}`, q.done && `Listo cuando: ${q.done}`, ...q.loose].filter(Boolean).map((l) => `- ${String(l).replace(/^[-*][ \t]+/, '')}`);
    if (lines.length) p.notes.push([`Corrección T${numberOf(stem)}${f.slice(stem.length, -3)}${q.title ? `, ${q.title}` : ''}`, lines.join('\n')]);
  }
  return names.map((f) => path.join(dir, f));
}
// The user said the task is done: the order says so, with what was still open left as it is.
export function confirmOrder(dir, id) {
  const file = orderFile(dir, id), was = file && read(file);
  if (!was) return;
  const p = keepLoose(readPlan(was, numberOf(id), true));
  p.result = 'hecho (confirmado por ti)'; dropStep(dir, id);
  try { fs.writeFileSync(file, render(p)); } catch {}
}
// The task was taken back (docs/adr/0113): its order stays, and says so.
export function withdrawOrder(dir, id, why) {
  const file = orderFile(dir, id), was = file && read(file);
  if (!was) return;
  const p = keepLoose(readPlan(was, numberOf(id), true));
  p.result = `retirada el ${why}`; dropStep(dir, id);
  try { fs.writeFileSync(file, render(p)); } catch {}
}
// A correction opened its own order and closed as the follow-up of its task: one task, one order. Its subtasks take the next free numbers there, as added ones; its decisions,
// files and words go with them. `texts`: what the agent said, for the state of its subtasks. → true when there was one to join
export function joinOrder(dir, from, to, texts = []) {
  const a = orderFile(dir, from), b = orderFile(dir, to), n = numberOf(from), m = numberOf(to), was = a && read(a);
  if (!was || !b || a === b) return false;
  const old = keepLoose(readPlan(was, n, true)), q = readPlan([render(old), ...texts].join('\n\n'), n), p = keepLoose(readPlan(read(b), m, true));
  let k = Math.max(0, ...p.subtasks.map((s) => Number(s.id.split('.')[1])));
  const ids = new Map(q.subtasks.map((s) => [s.id, `T${m}.${++k}`]));
  p.subtasks.push(...q.subtasks.map((s) => ({ ...s, id: ids.get(s.id), added: true, ...(s.after ? { after: ids.get(s.after) || s.after } : {}) })));
  if (!p.title) p.title = q.title;
  if (!q.subtasks.length && (q.goal || q.what)) old.notes.push(['Corrección', `- ${[q.title, q.goal || q.what].filter(Boolean).join(': ')}`]);
  p.decisions.push(...q.decisions.filter((d) => !p.decisions.some((x) => x.text === d.text)));
  p.notes.push(...old.notes);
  p.files = [...new Set([...(p.files || []), ...(old.files || [])])];
  p.messages = [...new Set([...(p.messages || []), ...(/^«/.test(old.asked || '') ? [old.asked] : []), ...(old.messages || [])])];
  try { fs.writeFileSync(`${b}.tmp`, render(p)); fs.renameSync(`${b}.tmp`, b); fs.rmSync(a); } catch { return false; }
  dropStep(dir, from);
  return true;
}
// What serves to repeat a task the user gave as good (docs/adr/0107), written once in its order and again only when it changed.
export function keepRecipe(dir, id, lines) {
  const file = orderFile(dir, id), was = file && read(file);
  if (!was) return;
  const p = keepLoose(readPlan(was, numberOf(id), true));
  if (JSON.stringify(p.recipe) === JSON.stringify(lines)) return;
  p.recipe = lines;
  fs.writeFileSync(file, render(p));
}
// The order as it is on disk, and whether somebody changed it since its record kept its hash.
export const orderText = (dir, id) => { const text = read(orderFile(dir, id) || ''); return { text, changed: (was) => sha(text) !== was }; };

// The orders with something left, newest first. → [{ id, file, title, next, done, total, waiting, at }]
export function openOrders(dir) {
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'orders')); } catch { return []; }
  return names.flatMap((name) => {
    const m = name.match(NAME), file = path.join(dir, 'orders', name);
    if (!m) return [];
    const text = read(file), p = readPlan(text, Number(m[2].slice(1))), left = p.subtasks.find((s) => s.state !== 'done');
    if (/^retirada/i.test(p.result || '')) return [];
    if (/^hecho/i.test(p.result || '') && (!left || /confirmado por ti/.test(p.result))) return [];
    let at = 0; try { at = fs.statSync(file).mtimeMs; } catch {}
    return [{ id: `${m[1]} · ${m[2]}`, file, title: p.title, next: left ? `${left.id} · ${left.title}`.replace(/ · $/, '') : '', waiting: left?.state === 'waiting', done: p.subtasks.filter((s) => s.state === 'done').length, total: p.subtasks.length, at }];
  }).sort((a, b) => b.at - a.at);
}

// The plans 2.0.24 kept in .waymark/plans/ → .waymark/orders/, byte for byte; the original leaves only once the copy reads the same. → the names moved
export function adoptPlans(dir) {
  const from = path.join(dir, 'plans'), to = path.join(dir, 'orders');
  let names = [];
  try { names = fs.readdirSync(from).filter((n) => NAME.test(n)); } catch { return []; }
  return names.filter((n) => {
    const a = path.join(from, n), b = path.join(to, n.replace(/^(\d{4}-\d{2}-\d{2}-T\d+)[a-z]\.md$/, '$1.md'));
    try {
      const body = fs.readFileSync(a), st = fs.statSync(a);
      if (!fs.existsSync(b)) { fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(b, body); fs.utimesSync(b, st.atime, st.mtime); }
      if (!fs.readFileSync(b).equals(body)) return false;
      fs.rmSync(a);
      return true;
    } catch { return false; }
  });
}

// Whether this project keeps its orders in the repository, as the user said once: the line `Orders shared:` of memory.md → Conventions. → 'yes' | 'no' | null (never asked)
const SHARED = /^[ \t]*-[ \t]*Orders shared:[ \t]*(yes|no)\b[^\n]*$/im;
export const sharePref = (memoryFile) => read(memoryFile).match(SHARED)?.[1].toLowerCase() || null;
export function setShare(memoryFile, value, why = '') {
  const text = read(memoryFile), line = `- Orders shared: ${value} (the user, ${new Date().toLocaleDateString('sv')}${why ? `: «${why.replace(/\s+/g, ' ').trim().slice(0, 80)}»` : ''})`, at = text.match(/^## Conventions[^\n]*\n/m);
  if (!text) return false;
  fs.writeFileSync(memoryFile, SHARED.test(text) ? text.replace(SHARED, line) : at ? `${text.slice(0, at.index + at[0].length)}${line}\n${text.slice(at.index + at[0].length)}` : `${text.trimEnd()}\n\n## Conventions\n${line}\n`);
  return true;
}
// "comparte las órdenes" / "deja de compartirlas" → 'yes' | 'no' | null
const ORDER = String.raw`(?:las?\s+)?(?:[oó]rden(?:es)?(?:\s+de\s+trabajo)?|work\s+orders?)`, WHOLE = String.raw`(?:\s+(?:con\s+el\s+proyecto|en\s+(?:este|el)\s+proyecto|with\s+the\s+project))?\s*[.!]*\s*$`;
const SHARE_NO = new RegExp(String.raw`^\s*(?:(?:deja|dej[aá])\s+de\s+compartir(?:las|\s+${ORDER})|no\s+(?:compartas\s+(?:m[aá]s\s+)?${ORDER}|las\s+compartas(?:\s+m[aá]s)?)|stop\s+sharing\s+(?:the\s+)?${ORDER})${WHOLE}`, 'iu');
const SHARE_YES = new RegExp(String.raw`^\s*(?:(?:comparte|compart[ií])\s+${ORDER}|share\s+(?:the\s+)?${ORDER})${WHOLE}`, 'iu');
export const shareSaid = (prompt) => { const t = String(prompt || ''); return SHARE_NO.test(t) ? 'no' : SHARE_YES.test(t) ? 'yes' : null; }; // the whole message, so a project that has orders of its own never sets it
// The answer to the window that asked it (its question names the orders) → { value: 'yes' | 'no' | 'once', chosen } or null.
export function shareAnswer(decisions) {
  const d = (decisions || []).filter((x) => /compart\w*\s+las\s+[oó]rdenes\s+de\s+trabajo|share\s+(?:the\s+)?work\s+orders/i.test(String(x.question))).pop();
  return d?.chosen ? { value: /solo esta|only this/i.test(d.chosen) ? 'once' : /^\s*s[ií]\b|^\s*yes\b/i.test(d.chosen) ? 'yes' : 'no', chosen: String(d.chosen) } : null;
}

// The order as the project may keep it, when the user wants it in the repository: what was asked in the plan's words, what was done, the decisions and the proofs. No literal message, path of
// the machine, commit, cost, or name of another project (`names`: lib/names.mjs).
// A path of a machine: a drive, a share, the home, or an absolute path of a system folder. A route of the app (/api/orders) is none.
const MACHINE = /(?<![\p{L}\p{N}])(?:[A-Za-z]:[\\/](?!\/)|\\\\[\w.-]+\\|~[\\/]|\/(?:Users|home|srv|var|opt|mnt|media|root|tmp|usr|etc|private|Volumes|workspace|[a-z](?=\/(?:Users|[\w.-]+\/[\w.-]+\/)))\/)[^\s`"')]*/gu;
export function cleanCopy(dir, id, { names = [] } = {}) {
  const p = readPlan(orderText(dir, id).text, numberOf(id));
  for (const k of ['messages', 'commits', 'by', 'recipe']) delete p[k]; // the recipe quotes the user
  if (/^«/.test(p.asked || '')) delete p.asked;
  p.notes = [];
  let t = render(p).replace(MACHINE, '…');
  for (const n of names) t = t.replace(new RegExp(n.re.source, `${n.re.flags}g`), 'otro proyecto');
  return t;
}
