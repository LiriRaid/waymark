// Waymark · task records as git notes (docs/adr/0012). A committed task's whole record is a note on its last commit under
// refs/notes/waymark; provenance.jsonl keeps a chained stub with the note's sha256, so an edited or lost note shows up in
// verifyChain. Notes travel when the agent pushes (the end-of-turn hook pushes the notes ref to the same remote while it
// has note commits the remote lacks) or with `waymark.mjs notes push`, and follow a rebased or amended commit
// (repairNotes); a task committed later by another task gets its record as a note too (noteLateCommits). A clone
// brings branches only: the session hook (ensureFetchSpec; in a repo without .waymark/ it also fetches, fetchNotes, and
// rebuilds the memory from git) or `waymark.mjs notes setup` adds a
// fetch refspec into a tracking ref, refs/notes/remotes/<remote>/waymark, so a fetch never overwrites notes not pushed
// yet. The refspec is a glob (waymark*): a remote with no notes yet matches nothing, where an exact refspec would fail
// every `git fetch` with "couldn't find remote ref";
// the session hook merges that ref into the local one (mergeNotes, a conflict keeps the local note).
// Anchors (docs/adr/0025): each close appends one line {m, n, hash, at} to a note on HEAD under refs/notes/waymark-anchor
// (the log's length and its last hash; m names the log, so another clone's anchors are not checked against this one).
// A rewrite of the log, even chained again, no longer matches them; `waymark.mjs forget` leaves a rewrite anchor instead.
// The same refspec glob, push and merge carry them; their notes merge line by line (cat_sort_uniq).
// What has no commit (a question, a task closed without one, a confirmation): its chained log line, whole, is appended
// the same way to a note on HEAD under refs/notes/waymark-log, so a clone or a cleaned project still has it. The same
// refspec, push and line-by-line merge carry it; `waymark.mjs forget` removes its lines (dropLogLines).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { git, gitDirs, refTip, noteTipsOf } from './lib/git.mjs';
import { waymarkHome } from './lib/paths.mjs';

export const NOTES_REF = 'refs/notes/waymark';
export const ANCHOR_REF = 'refs/notes/waymark-anchor';
export const LOG_REF = 'refs/notes/waymark-log';
const REFS = [NOTES_REF, ANCHOR_REF, LOG_REF];
export const noteSha = (text) => crypto.createHash('sha256').update(text).digest('hex');

// Adds the note as the user (git's own identity); only a repo with no identity at all gets waymark's. Never overwrites
// a note already on the commit (`notes add` without -f refuses). → true when written.
export function addNote(cwd, commit, text) {
  if (!commit) return false;
  const add = (ident = []) => git(cwd, [...ident, 'notes', `--ref=${NOTES_REF}`, 'add', '-F', '-', commit], { input: text, encoding: 'utf8' });
  const r = add();
  if (r.status === 0) return true;
  return /identity|who you are|empty ident/i.test(r.stderr || '') && add(['-c', 'user.name=waymark', '-c', 'user.email=waymark@localhost']).status === 0;
}

// A hook asks for the same notes several times (the records, the incidents, the chain), and each git call costs 30-60 ms on
// Windows. So the ref's tip is read from .git's own files (lib/git.mjs; git only where they cannot say), and its notes are read
// (list + cat-file) once per tip: a note written by anyone, this process or another, moves the tip and is read. A tip names a
// notes commit, which never changes, so its notes are also kept on disk (<WAYMARK_HOME>/cache/notes, one file per repo and
// ref, replaced when the tip moves) and the next hook reads none of them again. A caller that reads several refs as one read
// (the task records: notes, log lines, anchors) asks the tips once with noteTips and hands them on.
const cache = new Map(); // `${cwd}\0${ref}\0${tip}` → Map(commit → note text)
// The tips of refs/notes/* → Map(ref → sha), or null when git cannot say.
export function noteTips(cwd) {
  const fromFiles = noteTipsOf(gitDirs(cwd));
  if (fromFiles) return fromFiles;
  const r = git(cwd, ['for-each-ref', '--format=%(objectname) %(refname)', 'refs/notes/'], { encoding: 'utf8' });
  return r.status === 0 ? new Map(r.stdout.trim().split('\n').filter(Boolean).map((l) => l.split(' ').reverse())) : null;
}
// The commit HEAD names, or null when there is none (a repo with no commit yet, no repo).
export const headSha = (cwd) => refSha(cwd, 'HEAD');

const diskFile = (cwd, ref) => { const d = gitDirs(cwd); return d ? path.join(waymarkHome(), 'cache', 'notes', `${crypto.createHash('sha1').update(`${path.resolve(d.common)}\0${ref}`).digest('hex').slice(0, 16)}.json`) : null; };
function diskNotes(cwd, ref, tip) {
  const file = diskFile(cwd, ref);
  if (file) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.tip === tip && Array.isArray(j.notes)) return new Map(j.notes); } catch {} }
  const all = listNotes(cwd, ref);
  if (file && all.size && !all.partial) { // a read git cut short stays in this process only
    try {
      const dir = path.dirname(file), old = Date.now() - 30 * 86400000;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify({ tip, notes: [...all] })); fs.renameSync(`${file}.tmp`, file);
      for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).mtimeMs < old) fs.rmSync(p, { force: true }); } // a repo not read for 30 days
    } catch {}
  }
  return all;
}

// The notes of the ref → Map(commit sha → note text); with `commits`, only theirs. Read once per tip (above), in two git
// calls (list + one cat-file batch), and none while the tip on disk is the same.
export function readNotes(cwd, commits = null, ref = NOTES_REF, tips = undefined) {
  if (String(ref).startsWith('refs/notes/') && tips === undefined) tips = noteTips(cwd); // only refs/notes/* are in the tips
  const tip = tips ? tips.get(ref) || '' : null; // '' = no such ref; null = not known: read it whole
  if (tip === '') return new Map();
  const key = `${cwd}\0${ref}\0${tip}`;
  if (tip && !cache.has(key)) cache.set(key, diskNotes(cwd, ref, tip));
  const all = tip ? cache.get(key) : listNotes(cwd, ref);
  return commits ? new Map(commits.filter((c) => all.has(c)).map((c) => [c, all.get(c)])) : new Map(all);
}

function listNotes(cwd, ref) {
  const out = new Map();
  const list = git(cwd, ['notes', `--ref=${ref}`, 'list'], { encoding: 'utf8' });
  if (list.status !== 0 || !list.stdout.trim()) return out;
  const pairs = list.stdout.trim().split('\n').map((l) => l.trim().split(/\s+/)); // "<note blob> <commit>"
  if (!pairs.length) return out;
  const batch = git(cwd, ['cat-file', '--batch'], { input: pairs.map(([blob]) => blob).join('\n') + '\n' });
  if (batch.status !== 0) return out;
  const buf = batch.stdout;
  let at = 0;
  for (const [, commit] of pairs) {
    const nl = buf.indexOf(10, at);
    if (nl < 0) { out.partial = true; break; }
    const size = Number(buf.subarray(at, nl).toString('utf8').split(' ')[2]); // "<sha> blob <bytes>"
    if (!(size >= 0)) { out.partial = true; break; }
    out.set(commit, buf.subarray(nl + 1, nl + 1 + size).toString('utf8').replace(/\n$/, ''));
    at = nl + 1 + size + 1;
  }
  return out;
}

// Appends one JSON line (or several, given a list) to HEAD's note under `ref`. A repo with no commit yet has nothing to hold it. → true when written.
function appendLine(cwd, ref, entry) {
  if (!headSha(cwd)) return false;
  const add = (ident = []) => git(cwd, [...ident, 'notes', `--ref=${ref}`, 'append', '-F', '-', 'HEAD'], { input: [entry].flat().map((e) => JSON.stringify(e)).join('\n'), encoding: 'utf8' });
  const r = add();
  if (r.status === 0) return true;
  return /identity|who you are|empty ident/i.test(r.stderr || '') && add(['-c', 'user.name=waymark', '-c', 'user.email=waymark@localhost']).status === 0;
}
// Every JSON line of the ref's notes, each with the commit that holds it (the blank lines `notes append` puts between
// them skipped).
function readLines(cwd, ref, tips) {
  const out = [];
  for (const [commit, text] of readNotes(cwd, null, ref, tips)) for (const line of text.split('\n')) { try { const a = JSON.parse(line); if (a && typeof a === 'object') out.push({ ...a, commit }); } catch {} }
  return out;
}
export const addAnchor = (cwd, entry) => appendLine(cwd, ANCHOR_REF, entry);
export const readAnchors = (cwd, tips) => readLines(cwd, ANCHOR_REF, tips);
// A log line with no commit of its own, on HEAD under LOG_REF. → true when written.
export const addLogLine = (cwd, line) => appendLine(cwd, LOG_REF, line);
// Every log line kept in git, without the commit that holds it (the log line as it was chained).
export const readLogLines = (cwd, tips) => readLines(cwd, LOG_REF, tips).map(({ commit, ...line }) => line);

// Removes the LOG_REF lines `drop` matches from every note that holds one (a note left empty is removed). → how many
// lines were removed.
export function dropLogLines(cwd, drop) {
  let removed = 0;
  for (const [commit, text] of readNotes(cwd, null, LOG_REF)) {
    const lines = text.split('\n').filter((l) => l.trim());
    const keep = lines.filter((l) => { try { return !drop(JSON.parse(l)); } catch { return true; } });
    if (keep.length === lines.length) continue;
    const write = (ident = []) => (keep.length
      ? git(cwd, [...ident, 'notes', `--ref=${LOG_REF}`, 'add', '-f', '-F', '-', commit], { input: keep.join('\n\n'), encoding: 'utf8' })
      : git(cwd, [...ident, 'notes', `--ref=${LOG_REF}`, 'remove', commit], { encoding: 'utf8' }));
    let r = write();
    if (r.status !== 0 && /identity|who you are|empty ident/i.test(r.stderr || '')) r = write(['-c', 'user.name=waymark', '-c', 'user.email=waymark@localhost']);
    if (r.status === 0) removed += lines.length - keep.length;
  }
  return removed;
}

// The last 500 commits of HEAD → [{ commit, at, body }], or null when git cannot say: read once per HEAD in a run (the records'
// trailers, repairNotes and noteLateCommits each want it).
const logs = new Map();
// The same log kept on disk by HEAD (a commit never changes, so the log of a HEAD never does): the next hook of the same HEAD runs no `git log` (74 ms on Windows).
// A file that cannot be read or does not match is a miss, never an error.
const logFile = (cwd) => { const d = gitDirs(cwd); return d ? path.join(waymarkHome(), 'cache', 'headlog', `${crypto.createHash('sha1').update(path.resolve(d.gitdir)).digest('hex').slice(0, 16)}.json`) : null; }; // by the worktree's own folder: two worktrees of one repo have two HEADs and would replace each other's file
function diskLog(cwd, head) {
  try { const f = JSON.parse(fs.readFileSync(logFile(cwd), 'utf8')); return f.head === head && Array.isArray(f.log) ? f.log : undefined; } catch { return undefined; }
}
function keepLog(cwd, head, log) {
  const file = logFile(cwd);
  if (!file || !log) return;
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify({ head, log })); fs.renameSync(tmp, file); } catch {}
}
export function headLog(cwd) {
  const head = headSha(cwd);
  if (!head) return null;
  const key = `${path.resolve(cwd)}\0${head}`;
  if (!logs.has(key)) {
    const kept = diskLog(cwd, head);
    if (kept) { logs.set(key, kept); return kept; }
    // --name-only in the same call: the files of each commit follow its message (after \x1e), so a commit that only signs the manifest is known without a process per commit
    const log = git(cwd, ['log', '-n', '500', '--name-only', '--format=%x1d%H%x00%cI%x00%B%x1e', 'HEAD'], { encoding: 'utf8' });
    logs.set(key, log.status !== 0 ? null : log.stdout.split('\x1d').map((chunk) => { const [head = '', names = ''] = chunk.split('\x1e'), [commit, at, body = ''] = head.trim().split('\x00'); return { commit, at, body, files: names.split('\n').map((f) => f.trim()).filter(Boolean) }; }).filter((e) => e.commit));
    keepLog(cwd, head, logs.get(key));
  }
  return logs.get(key);
}

// A note left on a commit the branch no longer has (a rebase or amend rewrote it) is copied to the commit of the branch
// that carries the same "Waymark-Task: <id>" and has no note yet; the old note stays, so the chained stub still matches.
// One git log (the last 500 commits of HEAD) and one notes list. → the task IDs whose note was copied.
export function repairNotes(cwd, records) {
  const stubs = (records || []).filter((r) => r.id && r.note?.commit);
  if (!stubs.length) return [];
  const log = headLog(cwd);
  if (!log) return [];
  const inHead = new Set(), byTask = new Map();
  for (const { commit, body } of log) {
    inHead.add(commit);
    for (const m of body.matchAll(/^Waymark-Task:\s*(.+?)\s*$/gm)) if (!byTask.has(m[1])) byTask.set(m[1], commit); // newest first
  }
  const notes = readNotes(cwd), copied = [];
  for (const r of stubs) {
    const now = byTask.get(r.id);
    if (inHead.has(r.note.commit) || !now || now === r.note.commit || notes.has(now) || !notes.has(r.note.commit)) continue;
    const copy = (ident = []) => git(cwd, [...ident, 'notes', `--ref=${NOTES_REF}`, 'copy', r.note.commit, now], { encoding: 'utf8' });
    let c = copy();
    if (c.status !== 0 && /identity|who you are|empty ident/i.test(c.stderr || '')) c = copy(['-c', 'user.name=waymark', '-c', 'user.email=waymark@localhost']);
    if (c.status === 0) copied.push(r.id);
  }
  return copied;
}

// A task recorded with no commit (its record whole in the log) whose work a later task committed with its trailer
// "Waymark-Task: <id>": the record, with that commit, becomes the commit's note, so it travels with the repo. The chained
// line stays as it is (verifyChain only checks stubs). One git log (the last 500 commits of HEAD) and one notes list,
// only when such a record exists. → the task IDs whose record became a note.
export function noteLateCommits(cwd, records) {
  const loose = (records || []).filter((r) => r.id && !r.kind && !r.note && !(r.commits || []).length);
  if (!loose.length) return [];
  const log = headLog(cwd);
  if (!log) return [];
  const byTask = new Map();
  for (const { commit, body } of log) {
    for (const m of body.matchAll(/^\s*Waymark-Task:\s*(.+?)\s*$/gim)) if (!byTask.has(m[1])) byTask.set(m[1], commit); // newest first
  }
  const notes = readNotes(cwd), added = [];
  for (const r of loose) {
    const commit = byTask.get(r.id);
    if (!commit || notes.has(commit)) continue;
    const { prev, hash, ...record } = r;
    if (addNote(cwd, commit, JSON.stringify({ ...record, commits: [commit] }))) { notes.set(commit, ''); added.push(r.id); }
  }
  return added;
}

// The remote the notes go to when none is named: the one the current branch tracks, else origin, else the only remote the repository has, else origin
// (a clone made with `git clone -o upstream`, or a fork whose own remote is not called origin, has no `origin`).
// keyed by .git/config's text and HEAD's: a remote added or a branch switched is asked again. A config that includes another file, or a
// worktree's own config, is not memoized: git is asked each time, as before.
const remotes = new Map();
export function defaultRemote(cwd) {
  const d = gitDirs(cwd);
  let key = null;
  try {
    const config = fs.readFileSync(path.join(d.common, 'config'), 'utf8');
    if (!/^\s*\[include/im.test(config) && !fs.existsSync(path.join(d.gitdir, 'config.worktree'))) key = `${path.resolve(cwd)}\0${config}\0${fs.readFileSync(path.join(d.gitdir, 'HEAD'), 'utf8')}`;
  } catch {}
  if (key && remotes.has(key)) return remotes.get(key);
  const name = askRemote(cwd);
  if (key) remotes.set(key, name);
  return name;
}
function askRemote(cwd) {
  const g = (args) => git(cwd, args, { encoding: 'utf8' }).stdout?.trim() || '';
  const branch = g(['symbolic-ref', '--short', '-q', 'HEAD']), tracked = branch ? g(['config', '--get', `branch.${branch}.remote`]) : '';
  if (tracked && tracked !== '.') return tracked;
  const all = g(['remote']).split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  return all.includes('origin') || all.length !== 1 ? 'origin' : all[0];
}

// Pushes the notes refs to a remote (default: defaultRemote) and moves the tracking refs to what was pushed (git does it only
// with the fetch refspec), so unpushedNotes knows without network that the remote has them. → { ok, output }
// quiet: no credential prompt and a shorter wait, for the push the hook makes at a close (notes-remote.mjs).
export function pushNotes(cwd, remote = defaultRemote(cwd), { timeout = 60000, quiet = false } = {}) {
  const refs = REFS.map((ref) => [ref, refSha(cwd, ref)]).filter(([, sha]) => sha);
  if (!refs.length) return { ok: true, output: 'no notes' };
  const env = quiet ? { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } : process.env;
  const r = git(cwd, ['push', remote, ...refs.map(([ref]) => `${ref}:${ref}`)], { encoding: 'utf8', timeout, env });
  if (r.status === 0) for (const [ref, sha] of refs) git(cwd, ['update-ref', trackRef(remote, ref), sha]);
  return { ok: r.status === 0, output: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

// Fetches the notes refs into the tracking refs with a time limit and no prompt (a credential prompt would wait for
// nobody). A remote with no notes yet answers "couldn't find remote ref": that is no failure. → { ok, output }
export function fetchNotes(cwd, remote = defaultRemote(cwd), timeout = 60000) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  const f = git(cwd, ['fetch', remote, fetchSpec(remote)], { encoding: 'utf8', timeout, env });
  const output = `${f.stdout || ''}${f.stderr || ''}`.trim() || (f.error ? `${f.error.code || f.error.message}` : '');
  return { ok: f.status === 0 || /couldn't find remote ref/i.test(output), output };
}

// The remote's notes as last fetched or pushed: a ref of their own, never the local one.
export const trackRef = (remote = 'origin', ref = NOTES_REF) => `refs/notes/remotes/${remote}/${ref.replace(/^refs\/notes\//, '')}`;
const fetchSpec = (remote) => `+${NOTES_REF}*:${trackRef(remote)}*`;
// The command that takes that refspec out of .git/config again (git 2.30+), for the user to run after their yes: the remote's notes stop coming back.
export const unsetFetchSpecCmd = (remote = 'origin') => `git config --fixed-value --unset remote.${remote}.fetch "${fetchSpec(remote)}"`;
const exactSpec = (remote) => `+${NOTES_REF}:${trackRef(remote)}`; // 2.0.3's: it breaks fetch while the remote has no notes
const refSha = (cwd, ref) => { const tip = refTip(gitDirs(cwd), ref); if (tip !== undefined) return tip; const r = git(cwd, ['rev-parse', '-q', '--verify', ref], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
export const hasNotes = (cwd) => REFS.some((ref) => !!refSha(cwd, ref));
export const hasRemote = (cwd, remote = defaultRemote(cwd)) => git(cwd, ['remote', 'get-url', remote], { encoding: 'utf8' }).status === 0;
export const hasFetchSpec = (cwd, remote = defaultRemote(cwd)) => git(cwd, ['config', '--get-all', `remote.${remote}.fetch`], { encoding: 'utf8' }).stdout?.split('\n').some((l) => l.trim() === fetchSpec(remote)) || false;

// Joins the remote's notes (the tracking ref) into the local ref when the remote has note commits the local lacks.
// A note both sides wrote on the same commit keeps the local one (strategy ours: its stub in the log hashes it).
// → true when merged.
// The anchors and the log lines merge line by line (cat_sort_uniq): both sides' lines on one commit are kept.
export function mergeNotes(cwd, remote = defaultRemote(cwd)) {
  let merged = false;
  for (const [ref, strategy] of [[NOTES_REF, 'ours'], [ANCHOR_REF, 'cat_sort_uniq'], [LOG_REF, 'cat_sort_uniq']]) {
    const theirs = refSha(cwd, trackRef(remote, ref));
    if (!theirs) continue;
    const ours = refSha(cwd, ref);
    if (ours && (ours === theirs || git(cwd, ['merge-base', '--is-ancestor', theirs, ours]).status === 0)) continue;
    const merge = (ident = []) => git(cwd, [...ident, 'notes', `--ref=${ref}`, 'merge', '-q', '-s', strategy, trackRef(remote, ref)], { encoding: 'utf8' });
    let r = merge();
    if (r.status !== 0 && /identity|who you are|empty ident/i.test(r.stderr || '')) r = merge(['-c', 'user.name=waymark', '-c', 'user.email=waymark@localhost']);
    if (r.status === 0) merged = true;
  }
  return merged;
}

// Note commits of the local refs (task notes, anchors and log lines) the remote lacks (against the tracking refs, no network). → a
// count, 0 with no local notes, or null when it cannot be known (no tracking ref yet).
export function unpushedNotes(cwd, remote = defaultRemote(cwd)) {
  let total = 0;
  for (const ref of REFS) {
    if (!refSha(cwd, ref)) continue;
    if (!refSha(cwd, trackRef(remote, ref))) return null;
    const r = git(cwd, ['rev-list', '--count', `${trackRef(remote, ref)}..${ref}`], { encoding: 'utf8' });
    if (r.status !== 0) return null;
    total += Number(r.stdout.trim());
  }
  return total;
}
// The hook pushes the notes after a push it saw when the remote may lack some (unknown counts as lacking).
export const shouldPushNotes = (cwd, remote = defaultRemote(cwd)) => { const n = unpushedNotes(cwd, remote); return n === null || n > 0; };

// The fetch refspec, added once to .git/config (no network); an exact one from 2.0.3 is replaced. → true when added.
export function ensureFetchSpec(cwd, remote = defaultRemote(cwd)) {
  if (!hasRemote(cwd, remote) || hasFetchSpec(cwd, remote)) return false;
  git(cwd, ['config', '--fixed-value', '--unset-all', `remote.${remote}.fetch`, exactSpec(remote)]);
  return git(cwd, ['config', '--add', `remote.${remote}.fetch`, fetchSpec(remote)]).status === 0;
}

// `waymark.mjs notes setup`: the fetch refspec (ensureFetchSpec), a fetch of the notes and the merge. → { ok, added, merged, output }
export function notesSetup(cwd, remote = defaultRemote(cwd)) {
  if (!hasRemote(cwd, remote)) return { ok: false, added: false, merged: false, output: `no remote ${remote}` };
  const added = ensureFetchSpec(cwd, remote);
  if (!hasFetchSpec(cwd, remote)) return { ok: false, added: false, merged: false, output: 'git config failed' };
  // a remote with no notes yet: the refspec stays for when it has them
  const { ok, output } = fetchNotes(cwd, remote);
  if (!ok) return { ok: false, added, merged: false, output };
  return { ok: true, added, merged: mergeNotes(cwd, remote), output };
}
