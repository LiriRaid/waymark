// Waymark · the plan of a task and its judgement (docs/adr/0086): the open plans in .waymark/plans/, the checkable points J1 … J7 the judgement left, and how the Cierre answers them.
import fs from 'node:fs';
import path from 'node:path';

export const PLAN_FILE = /[\\/]\.waymark[\\/]plans[\\/]([^\\/\s"'`]+)\.md/;
const FRESH_DAYS = 14; // a plan nobody touched in this time is not pointed at any more
const NAME = /^(\d{4}-\d{2}-\d{2})-(T\d+)[a-z]?$/;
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
      else if (last && part.trim()) last.text += ` · ${part.trim()}`;
    }
  }
  return out;
}
export const saidSkip = (text) => String(text || '').replace(/\*\*|__/g, '').match(/^[\s\-*>]*Juicio:\s*(?:omitido\b|no\s*\().{3,}/im)?.[0].trim().slice(0, 160) || null;

// The open plans of a project, newest first. → [{ id, file, next }]: `next` is the first step marked ▶.
export function openPlans(dir, now = Date.now()) {
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'plans')); } catch { return []; }
  return names.flatMap((name) => {
    const m = name.replace(/\.md$/, '').match(NAME), file = path.join(dir, 'plans', name);
    if (!m || !name.endsWith('.md')) return [];
    try {
      const at = fs.statSync(file).mtimeMs;
      if (now - at > FRESH_DAYS * 86400000) return [];
      const next = fs.readFileSync(file, 'utf8').match(/^.*?▶\s*(.+)$/m)?.[1].split(/\s+·\s+/)[0].trim().slice(0, 90) || '';
      return [{ id: `${m[1]} · ${m[2]}`, file, next, at }];
    } catch { return []; }
  }).sort((a, b) => b.at - a.at);
}
export const planLine = (p) => `.waymark/plans/${path.basename(p.file)}${p.next ? ` · ▶ ${p.next}` : ''}`;

// The plans of the tasks the user confirms as done.
export function dropPlans(dir, ids) {
  for (const id of ids) { const m = String(id).match(/^(\d{4}-\d{2}-\d{2}) · (T\d+)/); if (m) try { fs.rmSync(path.join(dir, 'plans', `${m[1]}-${m[2]}.md`), { force: true }); } catch {} }
}
const named = (t) => String(t.input?.file_path || t.input?.command || t.input?.patch || t.input?.input || '');
const WRITES = /(?<![\d&])>|\b(?:tee|set-content|add-content|out-file|sed\s+-i)\b/i;
const wrote = (t) => !/^(?:Read|Grep|Glob)$/.test(t.name) && (t.input?.command === undefined || WRITES.test(String(t.input.command).replace(/\d?>\s*(?:\/dev\/null|\$null|&\d)/g, '')));
// A task closed as done takes the plan it built with it (its points and their answers stay in the record). Two sessions may hold the same number, and a plan may be
// written for a later one, so it leaves only when the task changed files and either wrote in the plan of its own number or answered its points; under another
// number, when it wrote it whole and answered it. → the files removed
export function closePlans(dir, rec, tools) {
  if (rec?.outcome?.result !== 'hecho' || !rec.files?.length) return [];
  const j = rec.observed?.judgement, answered = j?.plan === 'file' && j.points?.length > 0 && j.points.every((p) => p.state !== 'open');
  const own = String(rec.id || '').replace(/[a-z]$/, '').replace(/\s*·\s*/, '-'), gone = new Set();
  for (const t of tools || []) {
    const name = t.error ? null : named(t).match(PLAN_FILE)?.[1];
    if (!name || !NAME.test(name) || !(name.replace(/[a-z]$/, '') === own ? answered || wrote(t) : answered && t.name === 'Write')) continue;
    const file = path.join(dir, 'plans', `${name}.md`);
    if (fs.existsSync(file)) { fs.rmSync(file, { force: true }); gone.add(file); }
  }
  return [...gone];
}

// What the task's judgement shows. `tools` are its calls in order, `texts` what the agent said before the Cierre, `isCode` a call that changed code. The judges are the
// agents launched between the skill and the first code change; `sees` says the agent's transcript shows them; `planText` reads a plan file from disk. A plan this session
// only took up, with its points in it, was judged by the one that wrote it (`earlier`).
// → null with no plan, else { plan, ran, judges, points, skipped?, late?, unseen? }
export function judgementOf({ tools, texts, reply, subtasks, isCode, sees, planText = () => '' }) {
  const uses = tools.filter((t) => !t.error && PLAN_FILE.test(named(t))), onDisk = [...new Set(uses.map((t) => named(t).match(PLAN_FILE)[1]))].map(planText).join('\n');
  const written = uses.map((t) => [t.input.content, t.input.new_string, ...(t.input.edits || []).map((e) => e.new_string), t.input.command, t.input.patch].filter(Boolean).join('\n'));
  const said = [...texts, ...written, onDisk].join('\n'), points = new Map();
  for (const p of pointsOf(said)) if (!points.has(p.id) || (points.get(p.id).state !== 'open' && p.state === 'open')) points.set(p.id, p);
  const skipped = saidSkip(said) || saidSkip(reply);
  if (!written.length && !subtasks && !points.size && !skipped) return null;
  const answers = new Map(pointsOf(reply).filter((p) => p.state !== 'open' && p.text.length > 2).map((p) => [p.id, p]));
  const at = tools.findIndex((t) => t.name === 'Skill' && /(?:^|:)judgement$/.test(String(t.input?.skill || ''))), code = tools.findIndex(isCode), end = code < 0 ? tools.length : code;
  const earlier = at < 0 && uses.length > 0 && !wrote(uses[0]) && (code < 0 || tools.indexOf(uses[0]) < code) && pointsOf(onDisk).length > 0;
  const judges = at < 0 ? 0 : tools.slice(at + 1, end).filter((t) => /^(?:Agent|Task)$/.test(t.name)).length;
  return {
    plan: written.length ? 'file' : 'chat', ran: earlier || (at >= 0 && at < end), judges, ...(earlier ? { earlier: true } : {}), ...(at > end ? { late: true } : {}), ...(sees && at >= 0 && at < end && !judges ? { unseen: true } : {}), ...(skipped ? { skipped } : {}),
    points: [...points.values()].slice(0, 12).map((p) => ({ id: p.id, state: answers.get(p.id)?.state || 'open', text: p.text.slice(0, 160), ...(answers.has(p.id) ? { evidence: answers.get(p.id).text.slice(0, 160) } : {}) })),
  };
}
// What the testigo "Juicio" lacks, from judgementOf.
export function judgementGaps(j) {
  if (!j || j.skipped) return [];
  const out = [], open = j.points.filter((p) => p.state === 'open').map((p) => p.id);
  if (j.late) out.push('the judgement of the plan ran after the first code change: it belongs before it');
  else if (!j.ran) out.push('no judgement of the plan before the first code change: load `judgement` (one judge at L2, two at L3 or on a critical path), or say "Juicio: omitido (<why>)"');
  else if (j.unseen) out.push('`judgement` was loaded and launched no judge before the first code change');
  if (j.ran && !j.points.length) out.push('the judgement left no checkable point (J1 …)');
  if (open.length) out.push(`point(s) of the judgement not answered in the Cierre: ${open.join(', ')} ("Juicio: J1 ✔ <evidence> · J2 ✘ <file:line>")`);
  return out;
}
