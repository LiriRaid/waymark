// Task IDs for a new task and a follow-up, the start of the current task, and the lines that belong to it.
import fs from 'node:fs';
import path from 'node:path';
import { isPrompt } from '../transcript.mjs';
import { waymarkHome as HOME } from '../lib/paths.mjs';
import { ID, base, localDay } from './ids.mjs';
import { knownRecords } from './records.mjs';
import { projectHome } from './project.mjs';

// Turns that started and never reached the end-of-turn hook: .waymark/open.json, one entry per session, written by the
// per-prompt hook and removed when the turn ends (taskmd.mjs).
export const openFile = (home) => (home?.dir && !home.legacy ? path.join(home.dir, 'open.json') : null);
export const readOpen = (home) => { try { return JSON.parse(fs.readFileSync(openFile(home), 'utf8')) || {}; } catch { return {}; } };

// The turn this session left open (it never reached the end-of-turn hook: interrupted, or waiting on a background agent)
// when its next prompt arrives, or null. Older than SESSION_OPEN_MS it is another day's: not carried over.
const SESSION_OPEN_MS = 6 * 3600000;
export function openTurn(cwd, session, now = new Date()) {
  const o = readOpen(projectHome(cwd))[session || 'unknown'];
  return o && now - Date.parse(o.at || 0) < SESSION_OPEN_MS ? o : null;
}

// Turns that other sessions have open in this project, started within `maxAge` (two hours: an older one was interrupted):
// two sessions on one repo. → [{ session, ...entry }]
// An agent whose turn the end-of-turn hook cannot close (OpenCode's plugin cannot stop the turn at idle) leaves its entry open for good: it counts for
// OPEN_UNCLOSABLE_MS only, so it never raises the notice of "another session has an open turn" for two hours after it ended.
const OPEN_UNCLOSABLE_MS = 10 * 60000;
// A session that was closed or left writes no more: with its transcript still for SILENT_MS it is not running, and naming it would be a false notice.
const SILENT_MS = 20 * 60000;
const alive = (o, now) => { if (!o.transcript) return true; try { return now - fs.statSync(o.transcript).mtimeMs < SILENT_MS; } catch { return false; } };
export function otherOpen(cwd, session, now = new Date(), maxAge = 2 * 3600000) {
  return Object.entries(readOpen(projectHome(cwd))).filter(([k, o]) => k !== (session || 'unknown') && now - Date.parse(o.at || 0) < (o.agent === 'opencode' ? Math.min(maxAge, OPEN_UNCLOSABLE_MS) : maxAge) && alive(o, now)).map(([k, o]) => ({ session: k, ...o }));
}

// The ID for a new task and for a follow-up of the last one; `known` holds every ID already recorded, `committed` the IDs
// only a commit's trailer holds (taken for a new task, yet still free to close: a task commits before its Cierre).
export function taskIds(cwd, now = new Date(), records = knownRecords(cwd)) {
  const day = localDay(now);
  const n = Math.max(0, ...records.map((r) => String(r.id || '').match(ID)).filter((m) => m && m[1] === day).map((m) => Number(m[2])));
  const known = new Set(records.filter((r) => !r.fromCommit).map((r) => r.id).filter(Boolean));
  const committed = new Set(records.filter((r) => r.fromCommit).map((r) => r.id));
  const follow = (id) => {
    const b = base(id);
    for (let c = 98; c <= 122; c++) if (!known.has(`${b}${String.fromCharCode(c)}`)) return `${b}${String.fromCharCode(c)}`; // b … z
    return null;
  };
  const tasks = records.filter((r) => ID.test(String(r.id || ''))); // question records (kind "Q") carry no ID
  const last = tasks.length ? base(tasks[tasks.length - 1].id) : null;
  return { next: `${day} · T${n + 1}`, last, followUp: last ? follow(last) : null, known, committed, follow };
}

// The IDs a turn is judged against: the next one, unless this task was handed an earlier one (open.json): one that crosses midnight, or that goes on with an order left open, keeps its number.
export function handedIds(cwd, session) {
  const ids = taskIds(cwd);
  try { const handed = openTurn(cwd, session)?.next; if (handed && handed !== ids.next && !ids.known.has(handed)) return { ...ids, next: handed }; } catch {}
  return ids;
}

// The plan's steps in an L3 Aprendido ("✔1 · ▶2 · 3"): a step not ticked is still ahead.
export const pendingSteps = (aprendido) => {
  // a plan is the part before the arrow made only of step marks joined by "·": "✔1 · ▶2 · 3". Anything else in it ("✔2 specs · 14 ← cause") is a sentence, not a plan.
  const marks = String(aprendido || '').split('←')[0].split('·').map((s) => s.trim());
  return marks.length > 0 && marks.every((m) => /^[✔▶]?\s*\d+$/.test(m)) && marks.some((m) => /^[✔▶]/.test(m)) && marks.some((m) => !m.startsWith('✔'));
};

// An ID is valid for this turn when it is the next new one, one only a commit's trailer holds (its task closing now), or
// an unused follow-up letter of a recorded task.
export function validId(id, ids) {
  const m = String(id || '').match(ID);
  if (!m || ids.known.has(m[0])) return false;
  if (m[0] === ids.next || ids.committed?.has(m[0])) return true;
  return !!m[3] && [...ids.known, ...(ids.committed || [])].some((k) => base(k) === base(m[0]));
}

// Lines of the current task. With `since` (ms, taskStart): every line after it, so a new task never carries the
// previous one's answers or first change. Without it: from the `prompts`-th last prompt.
export function taskLines(lines, { prompts = 3, since } = {}) {
  if (typeof since === 'number' && since > 0) {
    const i = lines.findIndex((d) => (Date.parse(d.timestamp || '') || 0) > since);
    return i < 0 ? [] : lines.slice(i);
  }
  let seen = 0;
  for (let i = lines.length - 1; i >= 0; i--) if (isPrompt(lines[i]) && ++seen === prompts) return lines.slice(i);
  return lines;
}

// Every file a task changed, from its records and those of its follow-ups: what a follow-up must share.
export function taskFiles(records, id) {
  const b = base(id);
  return b ? records.filter((r) => base(String(r.id || '')) === b).flatMap((r) => r.files || []) : [];
}

// When the current task started (ms), read from the chained log, never from prose: this session's last task record.
// With a follow-up's ID (a letter): after the last record of another task, so the stretch covers its whole task. 0
// when the session has no task record (every line read belongs to the task).
export function taskStart(records, session, id) {
  const own = /[a-z]$/.test(String(id || '').match(ID)?.[0] || '') ? base(id) : null;
  const closes = records.filter((r) => r.session === session && ID.test(String(r.id || '')) && (!own || base(r.id) !== own));
  const closed = Date.parse(closes.pop()?.at || '') || 0;
  if (own) return closed; // a follow-up reaches back to its task's start
  const mark = taskStartMark(session);
  return Math.max(closed, mark ? mark - 1000 : 0); // a second of slack: the prompt's line may be written before the hook runs
}

// The task's start, per session (~/.waymark/.task-starts.json): marked by the per-prompt hook at the task's first prompt
// (a later prompt of the same task keeps it), cleared by the end-of-turn hook when a task closes and when a turn ends
// with no task (a question, L0). Without it a session's first task was read from its last 3 prompts only.
const startsFile = () => path.join(HOME(), '.task-starts.json');
const readStarts = () => { try { return JSON.parse(fs.readFileSync(startsFile(), 'utf8')) || {}; } catch { return {}; } };
const writeStarts = (all) => {
  for (const [k, at] of Object.entries(all)) if (Date.now() - at > 7 * 86400000) delete all[k];
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(startsFile(), JSON.stringify(all));
};
export const taskStartMark = (session) => readStarts()[session || 'unknown'] || 0;
export function markTaskStart(session, now = Date.now()) {
  const all = readStarts(), id = session || 'unknown';
  if (all[id]) return all[id];
  all[id] = now;
  writeStarts(all);
  return now;
}
// The follow-up the task's first prompt was offered (null: none; ~/.waymark/.task-offers.json), so a later prompt of the
// same task (an answer mid-task) keeps it. Read: taskOffer(session) → the offer, or undefined when none was kept. It lives as
// long as the task's start mark: clearTaskStart drops it, so a mark that was never cleared is the only way one outlives its task.
const offersFile = () => path.join(HOME(), '.task-offers.json');
const readOffers = () => { try { return JSON.parse(fs.readFileSync(offersFile(), 'utf8')) || {}; } catch { return {}; } };
const writeOffers = (all) => {
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(offersFile(), JSON.stringify(all));
};
export function taskOffer(session, offer) {
  const all = readOffers(), id = session || 'unknown';
  if (offer === undefined) return all[id] ? all[id].offer : undefined;
  if (all[id] && all[id].offer === offer && Date.now() - all[id].at < 86400000) return offer; // the same offer is already kept: no write
  all[id] = { offer, at: Date.now() };
  for (const [k, v] of Object.entries(all)) if (Date.now() - v.at > 7 * 86400000) delete all[k];
  writeOffers(all);
  return offer;
}
// How many times the end-of-turn hook blocked this task (~/.waymark/.task-blocks.json): the rule is one block per task, then what is missing is recorded in red and
// nothing more stops the turn. It ends with the task's start mark, in clearTaskStart.
const blocksFile = () => path.join(HOME(), '.task-blocks.json');
const readBlocks = () => { try { return JSON.parse(fs.readFileSync(blocksFile(), 'utf8')) || {}; } catch { return {}; } };
const writeBlocks = (all) => {
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 7 * 86400000) delete all[k];
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(blocksFile(), JSON.stringify(all));
};
export const taskBlocks = (session) => readBlocks()[session || 'unknown']?.n || 0;
export function noteTaskBlock(session) {
  const all = readBlocks(), id = session || 'unknown';
  all[id] = { n: (all[id]?.n || 0) + 1, at: Date.now() };
  writeBlocks(all);
  return all[id].n;
}
export function clearTaskStart(session) {
  const all = readStarts(), id = session || 'unknown';
  const blocks = readBlocks();
  if (id in blocks) { delete blocks[id]; writeBlocks(blocks); }
  const offers = readOffers();
  if (id in offers) { delete offers[id]; writeOffers(offers); }
  if (!all[id]) return;
  delete all[id];
  writeStarts(all);
}

// The folder a session's project is read from: the one of its first prompt, kept per session (~/.waymark/.session-cwd.json). A `cd` into a sibling repo moves the
// shell's folder, and with it the project the hooks took: IDs, records and open.json of the wrong repo. A kept folder that is gone is replaced by the current one.
const cwdFile = () => path.join(HOME(), '.session-cwd.json');
const PIN_MS = 12 * 3600000;
export function pinnedCwd(session, cwd, now = Date.now(), { write = true } = {}) {
  if (!session || !cwd) return cwd;
  let all = {};
  try { all = JSON.parse(fs.readFileSync(cwdFile(), 'utf8')) || {}; } catch {}
  const kept = all[session]?.cwd;
  if (kept && fs.existsSync(kept) && (write === false || now - (all[session].at || 0) < PIN_MS)) return kept; // a pin older than a working day is a resumed session's: the current folder replaces it
  if (write === false) return cwd;
  for (const [k, v] of Object.entries(all)) if (now - (v.at || 0) > 7 * 86400000) delete all[k];
  all[session] = { cwd, at: now };
  try { fs.mkdirSync(HOME(), { recursive: true }); fs.writeFileSync(cwdFile(), JSON.stringify(all)); } catch {}
  return cwd;
}

// A task of this session is in progress from its first prompt until its close: the size brake only advises while it lasts
// (rule0-hook.mjs). A task closed parcial or bloqueado is closed: the brake holds between tasks (docs/adr/0016, 0044).
export function taskInProgress(cwd, session) {
  return !!taskStartMark(session);
}
