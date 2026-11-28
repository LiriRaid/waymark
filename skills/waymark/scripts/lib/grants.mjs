// Waymark · the permission to read a sensitive file (docs/adr/0045). The guard blocks `.env*`, keys and credentials; the only way past it is the
// user, and only through the choice window or a line they write: never the agent's own text. The window's question carries `Sensitive allow: <path>`
// and its options are fixed (LABELS); the user's answer, read from the transcript, is written to ~/.waymark/preferences.md as
//   Sensitive allow: <path>                          always (the name of the file, in every project)
//   Sensitive allow: <path> · task <ID> · <time>     until that task closes (the end-of-turn hook removes it)
//   Sensitive allow: <path> · session <id> · <time>  this session, at most a day
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome } from './paths.mjs';

// The options the choice window offers, in the user's language and in English; the first word decides the scope. "No" grants nothing.
export const LABELS = [[/^\s*(solo esta tarea|only this task)/i, 'task'], [/^\s*(esta sesi[oó]n|this session)/i, 'session'], [/^\s*(siempre|always)/i, 'always']];
export const WINDOW = 'Solo esta tarea · Esta sesión · Siempre este nombre de archivo · No';
export const EYES_WINDOW = 'Solo esta tarea · Esta sesión · Siempre este host · No';
const ASKED = /Sensitive allow:\s*([^\s?¿"“”)]+)/;
const ASKED_EYES = /Eyes allow:\s*([^\s?¿"“”)]+)/;
// An answer typed instead of an option that opens with a plain yes is the user's permission for this task; one that opens with no, or with no yes, grants nothing.
const YES = /^\s*(ok|okay|vale|s[ií]|sip|dale|claro|adelante|hazlo|puedes|yes|yep|sure|go ahead)(?![\p{L}\d])/iu; // not \b: it does not see the end of "sí"
const TAKEN_BACK = /^\s*\p{L}+[\s,.;:!-]{0,3}(pero|mejor|aunque|but|actually)\s+(no|not)(?![\p{L}\d])/iu; // "ok, pero no": the yes is withdrawn right after the yes word
const DAY = 86400000;

// The permissions the user gave in the answered choice windows of these lines (decisionsIn): [{ path, scope }].
export function grantsIn(decisions) {
  const out = [];
  for (const d of decisions || []) {
    const asked = String(d.question || '').match(ASKED)?.[1];
    const eyes = String(d.question || '').match(ASKED_EYES)?.[1]; // a host the eyes may open (ADR 0070): the exact host, never a wildcard
    const chosen = String(d.chosen || '');
    const typed = d.labels && !d.labels.includes(chosen) && YES.test(chosen) && !TAKEN_BACK.test(chosen); // the user's own typed answer ("Otra cosa"), never the agent's text
    const scope = LABELS.find(([re]) => re.test(chosen))?.[1] || (typed ? 'task' : undefined);
    if (asked && scope) out.push({ path: asked.replace(/\\/g, '/'), scope });
    else if (eyes && scope && !/[*]/.test(eyes)) out.push({ kind: 'eyes', host: eyes.toLowerCase(), scope });
  }
  return out;
}

const file = () => path.join(waymarkHome(), 'preferences.md');
const entryOf = (g) => (g.kind === 'eyes' ? g.host : g.scope === 'always' ? path.posix.basename(g.path) : g.path);
// The line a grant is kept as, without its time (what two writes of the same grant share).
export const lineOf = (g, { session, taskId }) => `${g.kind === 'eyes' ? 'Eyes' : 'Sensitive'} allow: ${entryOf(g)}${g.scope === 'task' ? ` · task ${taskId}` : g.scope === 'session' ? ` · session ${session}` : ''}`;

// Writes the grants not yet there. → how many lines were added.
export function recordGrants(grants, ctx, now = Date.now()) {
  if (!grants.length) return 0;
  let text = '';
  try { text = fs.readFileSync(file(), 'utf8'); } catch {}
  let added = 0;
  for (const g of grants) {
    const line = lineOf(g, ctx);
    if (text.split('\n').some((l) => l.replace(/^[-*\s]+/, '').startsWith(line))) continue;
    text += `${text && !text.endsWith('\n') ? '\n' : ''}- ${line}${g.scope === 'always' ? '' : ` · ${new Date(now).toISOString()}`}\n`;
    added++;
  }
  if (added) { try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), text); } catch { return 0; } }
  return added;
}

// The entries a `Sensitive allow:` line gives, with their scope read: [{ entry, scope, id?, at? }].
const lineRe = (label) => new RegExp(`^[ \\t]*(?:[-*][ \\t]*)?${label}:[ \\t]*(.+)$`, 'gim');
export function parseAllow(text, label = 'Sensitive allow') {
  const out = [];
  for (const m of String(text || '').matchAll(lineRe(label))) {
    const scoped = m[1].match(/^(.+?)\s·\s(task|session)\s(.+?)(?:\s·\s(\d{4}-\d\d-\d\dT[\d:.]+Z))?\s*$/);
    if (scoped) out.push({ entry: scoped[1].trim().replace(/^[`"']|[`"']$/g, ''), scope: scoped[2], id: scoped[3].trim(), at: scoped[4] ? Date.parse(scoped[4]) : 0 });
    else for (const e of m[1].split(',')) if (e.trim()) out.push({ entry: e.trim().replace(/^[`"']|[`"']$/g, ''), scope: 'always' });
  }
  return out;
}

// The entries that count now: always ones; this session's, if under a day old; a task's, if under a week old (its close removes it, this is the net).
export function activeAllow(text, { session, now = Date.now() } = {}) {
  return parseAllow(text).filter((a) => a.scope === 'always' || (a.scope === 'session' && a.id === session && now - a.at < DAY) || (a.scope === 'task' && now - a.at < 7 * DAY)).map((a) => a.entry);
}

// The hosts the user let the eyes open that count now (ADR 0070): the exact host only, never a domain wildcard.
export function activeEyes(text, { session, now = Date.now() } = {}) {
  return parseAllow(text, 'Eyes allow').filter((a) => a.scope === 'always' || (a.scope === 'session' && a.id === session && now - a.at < DAY) || (a.scope === 'task' && now - a.at < 7 * DAY)).map((a) => a.entry.toLowerCase()).filter((h) => h && !/[*\s]/.test(h) && !h.startsWith('.'));
}
export function eyesAllowed(session, now = Date.now()) {
  try { return activeEyes(fs.readFileSync(file(), 'utf8'), { session, now }); } catch { return []; }
}

// A task closed: its permissions end. Session ones older than a day go too. → how many lines were removed.
export function expireGrants(taskId, now = Date.now()) {
  let text = '';
  try { text = fs.readFileSync(file(), 'utf8'); } catch { return 0; }
  const keep = [];
  let removed = 0;
  for (const l of text.split('\n')) {
    const [a] = [...parseAllow(l), ...parseAllow(l, 'Eyes allow')];
    if (a && ((a.scope === 'task' && a.id === taskId) || (a.scope === 'session' && now - a.at >= DAY))) { removed++; continue; }
    keep.push(l);
  }
  if (removed) { try { fs.writeFileSync(file(), keep.join('\n')); } catch { return 0; } }
  return removed;
}
