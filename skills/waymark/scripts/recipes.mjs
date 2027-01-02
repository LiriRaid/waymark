#!/usr/bin/env node
// Waymark · recipes (docs/adr/0107): a finished task is how the next like one is done. From the project's records: how it was left, its steps, what the user corrected and how
// that was fixed, its proofs. The close writes them in ~/.waymark/recipes/<project>.json; the first prompt of a like task is handed the one that fits, and a kind of task that
// repeats is proposed as a skill, already written. Between projects only the way of doing it travels: no ask, file, path, address or name. Lexical, offline, no model.
//   node recipes.mjs                     the kinds of task that repeat, and what the skills made from them gave
//   node recipes.mjs "<the ask…>"        what would be handed for this ask
//   node recipes.mjs draft <name>        the skill as it would be written
//   node recipes.mjs create <name>       writes it (after the user's yes)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectHome, readTaskRecords, aprendidoOf, maskSecrets } from './provenance.mjs';
import { tokens, gatesOf } from './precedent.mjs';
import { isCorrection, correctionsBy } from './lib/ask.mjs';
import { projectNames } from './lib/names.mjs';
import { read, readJson, writeJson } from './lib/fs.mjs';
import { keepRecipe } from './lib/order.mjs';
import { waymarkHome, slash } from './lib/paths.mjs';

export const RECIPE_CHARS = 1300;
export const IDLE_TASKS = 30; // a skill none of the project's next 30 tasks used is proposed to go
const ALIKE = 0.3;      // two finished tasks of the same kind
const FITS = 0.28;      // an ask and a recipe of this project
const FITS_OTHER = 0.32; // and one of another project: nothing but the words says they are alike
const SAME_FILES = 0.65; // from it up, two tasks are one piece of work going on; below, each has to have changed a file of its own
const KEPT = 200;       // recipes kept of a project, the newest
// The words of talking and of following a plan: they say nothing of the kind of work.
const CHAT = new Set(tokens('mira cosa cosas ahi asi aqui debe solo todo todos toda entonces entiendes otra otro otros revisa cada peor base osea ahora ver demas deberia verdad tal correctamente ejemplo man maje hace haz hacer hacelo sea siguiente tiempo mostrar caso antes nada tiene porfavor bien mal hay hizo quedo vez veo dije decir gusta parte punto puntos plan tarea tareas sesion paso termina terminar falta falto continua hecho listo excelente perfecto gracias nuevo nueva then now thing image background session started').concat(['punto', 'plan']));
const HANDED = /^\s*Background \(from the session/; // an ask another session wrote: what it shares with another is its background, not the kind of work
const clip = (s, n) => { const t = String(s || '').replace(/<[^>]*>|\[Image[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
// A word whose letters were swapped by typing in a hurry has the same key: its first letter and the rest in order.
const keyOf = (w) => (w.length >= 5 && /^[a-z]+$/.test(w) ? w[0] + [...w.slice(1)].sort().join('') : w);
const wordsOf = (text) => [...new Set(tokens(String(text || '').slice(0, 1500).replace(/\[Image[^\]]*\]|https?:\S+/g, ' ')).filter((w) => !/[/.]/.test(w) && !CHAT.has(w)))];
const field = (cierre, name) => String(cierre || '').match(new RegExp(`${name}:\\**[ \\t]*([^\\n]*)`, 'i'))?.[1] || '';
// Each lesson of a close, without its label or its reason; none about the commit, which is no part of the work.
const learnedOf = (r) => aprendidoOf(String(r.cierre || '').replace(/\*\*|__/g, '')).split(/;\s+(?=Decid[ií]:|siguiente:)/).filter((x) => !/^siguiente:/.test(x)).map((x) => clip(x.replace(/^Decid[ií]:\s*/, '').split(/\s*(?:←|<-)/)[0], 160)).filter((x) => x && !/^(?:nada|ninguno|nothing)(?!\p{L})/iu.test(x) && !/(?<!\p{L})(?:commits?|rama|branch|push|PR)(?!\p{L})/iu.test(x));
const fixOf = (r) => clip(field(r.cierre, 'Qu[eé] cambi[oó]'), 220) || learnedOf(r)[0] || '';
const done = (r) => r.outcome?.result === 'hecho';

// ---------- a finished task → its recipe ----------
// The project's tasks, each with its follow-ups (a letter after its number). None from a task left undone, or whose last correction nobody closed.
export function recipesOf(records, home) {
  const rs = records.filter((r) => r.id && !r.kind && r.prompt), chains = new Map(), next = new Map(), last = new Map(), used = new Map();
  for (const r of rs) {
    const id = r.id.replace(/[a-z]$/, ''), key = `${id}\0${r.id === id ? r.session || '' : ''}`, at = r.id === id ? key : [...chains.keys()].reverse().find((k) => k.startsWith(`${id}\0`)) || key;
    (chains.get(at) || chains.set(at, []).get(at)).push(r);
    if (r.session) { const before = last.get(r.session); if (before) next.set(before, r); last.set(r.session, r); }
    if (r.precedent?.recipe && !r.precedent.external) (used.get(r.precedent.task) || used.set(r.precedent.task, []).get(r.precedent.task)).push(r);
  }
  const out = [];
  for (const turns of chains.values()) {
    const first = turns[0], end = turns.at(-1), after = next.get(end), files = [...new Set(turns.flatMap((r) => r.files || []).map((f) => relative(f, home.root)))];
    if (!done(end) || !files.length || turns.some((r) => r.recalled) || (after && isCorrection(after.prompt) && !done(after))) continue;
    const heard = new Set([first.prompt, first.prompts?.[0]]), said = []; // a follow-up carries the messages before it
    for (const r of turns) for (const t of r.prompts?.length ? r.prompts : [r.prompt]) if (!heard.has(t)) { heard.add(t); if (isCorrection(t)) said.push({ said: maskSecrets(clip(t, 200)), fixed: maskSecrets(fixOf(r)) }); }
    if (after && isCorrection(after.prompt)) said.push({ said: maskSecrets(clip(after.prompt, 200)), fixed: maskSecrets(fixOf(after)) });
    const minutes = sum(turns.map((r) => r.observed?.time?.minutes)), learned = [...new Set(turns.flatMap(learnedOf))].map(maskSecrets);
    const uses = (used.get(first.id) || []).filter(done), helped = uses.some((r) => (r.observed?.time?.minutes ?? Infinity) < (minutes || 0) * 0.9 || (said.length > 0 && !(r.prompts || []).slice(1).some(isCorrection)));
    out.push({
      id: first.id, at: end.at, session: first.session || '', project: home.slug, level: first.level ?? null, ask: maskSecrets(clip(first.prompt, 200)),
      words: wordsOf([first.prompt, learned.join(' '), files.map((f) => path.basename(f).split('.')[0].replace(/[-_]/g, ' ')).join(' ')].join(' ')), asks: wordsOf(first.prompt),
      steps: turns.flatMap((r) => r.subtasks || []).filter((s) => s.text).map((s) => maskSecrets(s.text.split(' — ')[0])).slice(0, 8), files: files.slice(0, 12), faults: said.slice(0, 5), learned: learned.slice(0, 3), proof: gatesOf([...turns].reverse().find((r) => gatesOf(r).length) || end).map(maskSecrets),
      minutes, tokens: sum(turns.map((r) => r.evaluation?.tokens)), good: turns.some((r) => r.commits?.length || r.closedLater || r.confirmed) || !!after, ...(uses.length >= 2 && !helped ? { tired: true } : {}),
    });
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-KEPT);
}
const sum = (xs) => { const n = xs.filter((x) => x > 0); return n.length ? n.reduce((a, b) => a + b, 0) : null; };
const relative = (f, root) => { const a = slash(f), r = `${slash(root || '')}/`; return a.toLowerCase().startsWith(r.toLowerCase()) ? a.slice(r.length) : a; };

// ---------- the store ----------
const storeDir = () => path.join(waymarkHome(), 'recipes');
const storeFile = (home) => path.join(storeDir(), `${String(home.slug || path.basename(home.root)).replace(/[^\w.-]+/g, '-')}.json`);
// Writes the project's recipes when they changed, and in the order of each of the newest ones the user gave as good, what serves to repeat it. → the recipes
export function saveRecipes(home, records) {
  const recipes = recipesOf(records, home), file = storeFile(home), text = JSON.stringify({ root: slash(home.root), recipes });
  if (read(file) !== text) { fs.mkdirSync(storeDir(), { recursive: true }); fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); }
  for (const r of recipes.slice(-10)) if (r.good) try { keepRecipe(home.dir, r.id, [`Quedó así: ${r.files.join(', ')}`, ...r.faults.map((f) => `Salió mal: «${f.said}»${f.fixed ? ` → ${f.fixed}` : ''}`), ...r.proof.map((g) => `Se demostró con: \`${g}\``)]); } catch {}
  return recipes;
}
// Every project's recipes on this machine: { mine, others }.
export function loadRecipes(home) {
  const own = slash(home.root).toLowerCase(), out = { mine: [], others: [] };
  let names = [];
  try { names = fs.readdirSync(storeDir()).filter((n) => n.endsWith('.json') && n !== SKILLS); } catch {}
  for (const n of names) { const d = readJson(path.join(storeDir(), n)); if (Array.isArray(d?.recipes)) out[String(d.root).toLowerCase() === own ? 'mine' : 'others'].push(...d.recipes); }
  return out;
}

// ---------- likeness ----------
const inBoth = (a, b) => { const k = new Set(a.map(keyOf)); return b.filter((w) => k.has(keyOf(w))).length; }; // what two tasks learned may be alike by chance: their asks have to be too
// The cosine of two sets of words, a word that many tasks share weighing little. → (a, b) => { score, shared: [word] best first }
function likeness(all) {
  const df = new Map(), keys = new Map(), of = (r) => { if (!keys.has(r)) keys.set(r, new Map(r.words.map((w) => [keyOf(w), w]))); return keys.get(r); };
  for (const r of all) for (const k of of(r).keys()) df.set(k, (df.get(k) || 0) + 1);
  const N = Math.max(all.length, 50), weight = (k) => Math.max(0, Math.log(1 + N / Math.max(1, df.get(k) || 0)) - 1.2) * ((df.get(k) || 0) < 2 ? 0.5 : 1);
  const size = (r) => Math.sqrt([...of(r).keys()].reduce((a, k) => a + weight(k) ** 2, 0)) || 1, sizes = new Map(), sz = (r) => { if (!sizes.has(r)) sizes.set(r, size(r)); return sizes.get(r); };
  return (a, b) => {
    const shared = [...of(a).keys()].filter((k) => of(b).has(k) && weight(k) > 0).sort((x, y) => weight(y) - weight(x));
    return { score: shared.reduce((s, k) => s + weight(k) ** 2, 0) / (sz(a) * sz(b)), shared: shared.map((k) => of(b).get(k)) };
  };
}

// ---------- the hand-over ----------
const ADDRESS = /https?:\/\/\S+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*|(?:[A-Za-z]:)?(?:[\w.@~-]*[\\/])+[\w.@-]+|\b[\w-]+\.[a-z]{2,5}\b|\b\d{5,}\b/giu;
// What may go to another project: the way of doing it, with no address, file, path, code, long number or name of a project.
export const formOnly = (text, names = projectNames()) => names.reduce((t, n) => t.replace(new RegExp(n.re.source, `${n.re.flags}g`), '…'), String(text || '').replace(/`([^`]*)`/g, (q, x) => (/[\p{L}\p{N}]/u.test(x) ? '…' : q)).replace(ADDRESS, '…')).replace(/(?:…\s*)+/g, '… ').trim();

function textOf(r, external) {
  const names = external ? projectNames() : [], form = (t) => (external ? formOnly(t, names) : t), list = (xs, sep = '; ') => xs.map(form).filter((x) => x && x !== '…').join(sep);
  const faults = r.faults.map((f) => (external ? form(f.fixed) : `«${f.said}»${f.fixed ? ` → ${f.fixed}` : ''}`)).filter(Boolean), learned = r.learned.filter((l) => !r.faults.some((f) => f.fixed === l));
  const about = [`L${r.level}`, r.minutes && `${r.minutes} min`, r.good ? 'the user gave it as good' : 'done; the user has not said yet whether it is right'].filter(Boolean).join(', ');
  const head = external ? `Recipe from another of the user's projects (${about}): only the way of doing it, never its code or its names.` : `Recipe ${r.id} (${about}): "${clip(r.ask, 110)}".`;
  const tail = `${external ? ' Follow the forms of this project.' : ' Start from that final code, not from zero: open those files as they are now and follow their form.'} In the plan, one line: "Igual: … · Distinto: … · Nuevo: …"${faults.length ? '; each thing corrected is a point to check before closing' : ''}. If it taught something not asked for here, offer it in one line, never add it without their yes. The code of now rules: where it differs, say so and follow it.`;
  let body = '';
  for (const part of [external ? '' : ` Left in: ${r.files.slice(0, 6).join(', ')}${r.files.length > 6 ? ` +${r.files.length - 6}` : ''}.`, faults.length ? ` ${external ? 'What had to be corrected there' : 'Went wrong'}: ${faults.map((x) => x.replace(/[.\s]+$/, '')).join('; ')}.` : '', r.steps.length ? ` Steps that worked: ${list(r.steps.map((s) => clip(s, 70)))}.` : '', learned.length ? ` Learned: ${list(learned)}.` : '', !external && r.proof.length ? ` Proved by: ${r.proof.join('; ')}.` : '']) {
    const left = RECIPE_CHARS - head.length - tail.length - body.length;
    if (part && left > 60) body += part.length <= left ? part : `${part.slice(0, left - 1)}…`;
  }
  return head + body + tail;
}

// The recipe an ask starts from, this project's first. → { task, score, files, text, chars, recipe, external } or null
export function recipeFor(prompt, home, { session = null, stores = null } = {}) {
  if (process.env.WAYMARK_PRECEDENT === '0' || HANDED.test(String(prompt || ''))) return null;
  const ask = { words: wordsOf(prompt) };
  if (ask.words.length < 3) return null;
  const { mine, others } = stores || loadRecipes(home), all = [...mine, ...others], alike = likeness([...all, ask]);
  for (const [pool, external] of [[mine, false], [others, true]]) {
    const best = pool.filter((r) => !r.tired && (!session || r.session !== session)).map((r) => ({ r, ...alike(ask, r) })).filter((x) => x.score >= (external ? FITS_OTHER : FITS) && x.shared.length >= 3 && inBoth(x.r.asks, ask.words) >= 2).sort((a, b) => b.score - a.score || String(b.r.at).localeCompare(String(a.r.at)))[0];
    if (!best) continue;
    const skill = made().find((s) => s.from.includes(best.r.id) && (external ? s.scope === 'user' : s.scope === 'user' || s.project === best.r.project) && fs.existsSync(skillFile(s.name, s.scope, home)));
    const text = skill ? `The skill "${skill.name}" is for this kind of task, made from ${best.r.id} and others like it: load it beside the department and follow it. The code of now rules.` : textOf(best.r, external);
    return { task: best.r.id, score: Math.round(best.score * 100) / 100, files: external ? [] : best.r.files.map((f) => path.basename(f)), text, chars: text.length, recipe: true, ...(skill ? { skill: skill.name } : {}), ...(external ? { external: true } : {}) };
  }
  return null;
}

// ---------- the kinds of task that repeat ----------
// Finished tasks alike, of different sessions and on other files. → [{ name, scope, ids, recipes, shared }], the most repeated first
export function repeated(recipes) {
  const seen = new Set(), rs = recipes.filter((r) => { const k = `${r.id}\0${r.ask}`; return r.asks.length >= 3 && !HANDED.test(r.ask) && !seen.has(k) && seen.add(k); }), alike = likeness(rs), groups = [];
  const others = (a, b) => { const x = new Set(a.files), both = b.files.filter((f) => x.has(f)).length; return a.project !== b.project || (both < x.size && both < b.files.length && both / (x.size + b.files.length - both) < SAME_FILES); };
  for (const r of rs) {
    let best = null;
    for (const g of groups) { const like = alike(g.recipes[0], r); if (like.score >= ALIKE && like.shared.length >= 3 && inBoth(g.recipes[0].asks, r.asks) >= 3 && g.recipes.every((x) => x.session !== r.session && others(x, r)) && (!best || like.score > best.score)) best = { g, ...like }; }
    if (best) { best.g.recipes.push(r); best.g.shared = best.g.shared ? best.g.shared.filter((w) => best.shared.map(keyOf).includes(keyOf(w))) : best.shared; } else groups.push({ recipes: [r] });
  }
  return groups.filter((g) => g.recipes.length >= 2).map((g) => {
    const projects = new Set(g.recipes.map((r) => r.project)), scope = projects.size > 1 ? 'user' : 'project', said = tokens(g.recipes[0].ask), inAll = (w) => g.recipes.every((r) => r.asks.map(keyOf).includes(keyOf(w))), topic = [...g.shared].sort((a, b) => inAll(b) - inAll(a)).slice(0, 3).sort((a, b) => said.indexOf(a) - said.indexOf(b));
    return { name: [scope === 'project' ? g.recipes[0].project : '', ...topic].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 60), scope, ids: g.recipes.map((r) => r.id), recipes: g.recipes, shared: g.shared };
  }).sort((a, b) => b.ids.length - a.ids.length);
}

// The skill of a kind of task, whole: { name, text }.
export function draft(f) {
  const user = f.scope === 'user', names = user ? projectNames() : [], form = (t) => (user ? formOnly(t, names) : t), uniq = (xs) => [...new Set(xs.map(form).filter((x) => x && x !== '…'))], longest = [...f.recipes].sort((a, b) => b.steps.length - a.steps.length)[0], newest = f.recipes.at(-1);
  const phrases = uniq(f.recipes.map((r) => clip(r.ask, 80).replace(/["«»]/g, ''))).slice(0, 3), only = user ? '' : `${f.recipes[0].project} only. `;
  const pitfalls = uniq(f.recipes.flatMap((r) => [...r.faults.map((x) => x.fixed || (user ? '' : x.said)), ...r.learned]));
  const folders = user ? [] : [...new Set(f.recipes.flatMap((r) => r.files.map((x) => `${path.posix.dirname(x)}/`)))], always = user ? [] : f.recipes[0].files.filter((x) => f.recipes.every((r) => r.files.includes(x)));
  const steps = uniq(longest.steps), part = (title, lines) => (lines.length ? `\n## ${title}\n${lines.join('\n')}\n` : '');
  return { name: f.name, text: `---\nname: ${f.name}\ndescription: "${clip(`${only}Use for a task like: ${phrases.map((p) => `«${p}»`).join(', ')}`, 298)}"\n---\n\n# ${f.name}\n\nMade from ${f.ids.length} finished tasks${user ? '' : `: ${f.ids.join(', ')}`}.\n${
    part('Procedure', (steps.length ? steps : user ? ['Look for the nearest piece already done in this project and follow its form.'] : [`Open the last one done (${newest.files.slice(0, 4).join(', ')}) and follow its form.`]).concat('Say in the plan what is equal, what differs and what is new.').map((s, i) => `${i + 1}. ${s}`))}${
    part('Files', [...folders.slice(0, 6).map((x) => `- in \`${x}\``), ...always.map((x) => `- \`${x}\` changes every time`)])}${
    part('Gates', user ? [] : [...new Set(f.recipes.flatMap((r) => r.proof))].filter((g) => !g.endsWith('…')).slice(0, 3).map((g) => `- \`${g}\``))}${
    part('Pitfalls seen', pitfalls.map((p) => `- ${p}`))}` };
}

const agentsHome = () => process.env.WAYMARK_AGENTS_HOME || os.homedir();
const skillFile = (name, scope, home) => path.join(scope === 'user' ? agentsHome() : home.root, '.agents', 'skills', name, 'SKILL.md');
const SKILLS = 'skills.json';
export const made = () => readJson(path.join(storeDir(), SKILLS), []) || [];
// The skills an ask can load, Waymark's own way of working apart: [text of SKILL.md].
export function skillTexts(home) {
  return [path.join(agentsHome(), '.agents', 'skills'), path.join(home.root, '.agents', 'skills')].flatMap((d) => { try { return fs.readdirSync(d).filter((n) => !/^(?:dept-|waymark$)/.test(n)).map((n) => read(path.join(d, n, 'SKILL.md'))).filter(Boolean); } catch { return []; } });
}
// A skill already answers to these asks: one of its phrases (two words or more) is in half of them, or it was made from them.
export function covered(f, texts) {
  const flat = (s) => tokens(s).join(' '), asks = f.recipes.map((r) => ` ${flat(r.ask)} `);
  return texts.some((t) => { const head = t.match(/^---[\s\S]*?\n---/)?.[0] || ''; return [...head.matchAll(/\\?"([^"\\]{5,120})\\?"|«([^»]{5,120})»/g)].map((m) => flat(String(m[1] || m[2]).replace(/…$/, ''))).some((p) => p.includes(' ') && asks.filter((a) => a.includes(` ${p}`)).length * 2 >= asks.length); });
}
// The kinds of task with no skill yet that this project has a part in.
export function families(home) {
  const { mine, others } = loadRecipes(home), fs_ = repeated([...mine, ...others]).filter((f) => f.recipes.some((r) => mine.includes(r)));
  if (!fs_.length) return [];
  const texts = skillTexts(home), have = new Set(made().map((s) => s.name));
  return fs_.filter((f) => !have.has(f.name) && !covered(f, texts));
}
// Writes the skill, only by the command and after the user's yes; never over one that exists. → its file
export function create(f, home) {
  const file = skillFile(f.name, f.scope, home), dir = path.dirname(file);
  if (fs.existsSync(dir)) throw new Error(`${file} exists: change it by hand`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, draft(f).text);
  writeJson(path.join(storeDir(), SKILLS), [...made().filter((s) => s.name !== f.name), { name: f.name, scope: f.scope, project: home.slug, from: f.ids, at: new Date().toISOString() }]);
  return file;
}

// What a skill gave: the like tasks before it against the ones that used it. → { before, after: { tasks, minutes, tokens, corrections }, retire }
export function measure(skill, records) {
  const rs = records.filter((r) => r.id && !r.kind), mean = (xs) => { const n = xs.filter((x) => x > 0); return n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length * 10) / 10 : null; };
  const base = (r) => r.id.replace(/[a-z]$/, ''), whole = (l, of) => [...new Set(l.map(base))].map((id) => sum(rs.filter((r) => base(r) === id).map(of))); // a task with its follow-ups
  const side = (l) => ({ tasks: new Set(l.map(base)).size, minutes: mean(whole(l, (r) => r.observed?.time?.minutes)), tokens: mean(whole(l, (r) => r.evaluation?.tokens)), corrections: correctionsBy(rs.filter((r) => l.some((x) => base(x) === base(r)))).corrections });
  const used = rs.filter((r) => (r.skills || []).some((s) => String(s?.name || s) === skill.name)), since = rs.filter((r) => String(r.at) > String(skill.at) && !skill.from.includes(r.id));
  return { name: skill.name, before: side(rs.filter((r) => skill.from.includes(r.id))), after: side(used), retire: !used.length && since.length >= IDLE_TASKS };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const home = projectHome(process.cwd()), [verb, ...rest] = process.argv.slice(2), records = readTaskRecords(home);
  saveRecipes(home, records);
  const all = families(home), one = all.find((f) => f.name === rest[0]);
  if (/^(?:draft|create)$/.test(verb || '')) {
    if (!one) { console.log(`recipes: no kind of task named "${rest[0] || ''}"${all.length ? `; there are: ${all.map((f) => f.name).join(', ')}` : ''}`); process.exitCode = 1; }
    else if (verb === 'draft') console.log(`${draft(one).text}\n---\nrecipes (nothing written): show it to the user; on their yes, recipes create ${one.name}`);
    else { try { console.log(`recipes: written ${create(one, home)}; now run sync`); } catch (e) { console.log(`recipes: ${e.message}`); process.exitCode = 1; } }
  } else if (verb) { const p = recipeFor([verb, ...rest].join(' '), home); console.log(p ? `${p.text}\n(likeness ${p.score}, ${p.chars} chars)` : 'no recipe fits this ask'); }
  else {
    const { mine } = loadRecipes(home), side = (s) => `${s.tasks} task(s), ${s.minutes ?? '—'} min, ${s.tokens ?? '—'} tokens, ${s.corrections} correction(s)`;
    console.log([`${mine.length} recipe(s) in this project`, ...all.map((f) => `repeats ${f.ids.length}× (${f.ids.join(', ')}): ${f.name} · ${f.scope === 'user' ? 'in several projects: a skill of the user' : 'a skill of this project'} · recipes draft ${f.name}`),
      ...made().filter((s) => s.project === home.slug).map((s) => { const m = measure(s, records); return `skill ${s.name}: before ${side(m.before)} · with it ${side(m.after)}${m.retire ? ' · nobody used it: propose to remove it' : ''}`; })].join('\n'));
  }
}
