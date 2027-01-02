#!/usr/bin/env node
// Waymark · the pre-tool link of the chain (docs/adr/0001–0005, 0008, 0079). Registered by install-hooks.mjs as a pre-tool hook (Claude Code:
// PreToolUse; another agent: same script with `--agent <name>`). Runs locally (0 tokens unless it speaks). It does two things and blocks nothing:
// - permission(): what only the user can allow (a secret's file, another repository, a push, a pull request, the gh account, a migration by hand, a
//   move between layers, a new site) is asked with the agent's own prompt; a yes runs the same call and is kept (lib/asks.mjs). An agent with no
//   such prompt (Codex, Cursor…) is told to ask in its choice window, the only way there to stop and ask.
// - advice(): what is not a permission (a change with nothing decided yet, a question that became a change, a commit with no trailer) goes to the
//   agent as context and the call runs.
// Memory and scratch files are exempt; L0 skipped. Remove the hook from the agent's settings to disable it.
import fs from 'node:fs';
import { readStdin } from './lib/stdin.mjs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { currentTurn, routedLevel, ownerCall, routedDept, inheritedRoute, openTaskRoute, caminoSaid, decidedSaid, readTurns, readTail, sessionTools, isPrompt, promptText, asksIn } from './transcript.mjs';
import { orderFile, readPlan } from './lib/order.mjs';
import { riskOf, openPlans } from './lib/plan.mjs';
import { spokenHosts } from './lib/browse.mjs';
import { singleRound, RUNS_EGO, eyesRefusal, requestRefs, memoryHosts } from './eyes.mjs';
import { findSecrets, maskSecrets } from './provenance/secrets.mjs';
import { loadKnownValues, clearKnownValues } from './lib/known.mjs';
import { spawnSync } from 'node:child_process';
import { changesProject, shellSkeleton, shellRuns, scriptWriteTargets } from './runs.mjs';
import { markOpen, ensureLocal, pinnedCwd, taskLines, taskStart, decisionsIn, askedChoice, addRepoSnapshot, projectHome, readRecords, taskIds, handedIds, validId, taskFiles, openTurn, logHookError, PROBE_OK } from './provenance.mjs';
import { agentFrom, parseHook, answer } from './agents/index.mjs';
import { recordSpend, readQuota } from './statusline.mjs';
import { norm, exemptPath, repoOf, nameIn, repoNamedIn, confirmedRepos, waymarkHome, WAYMARK_CMD } from './lib/paths.mjs';
import { prepareState } from './lib/card.mjs';
import { projectNames, othersOf, namesIn, sourcesIn, creditAllowed, sourceNames } from './lib/names.mjs';
import { countWindow, irreversible, NO_WINDOW, onErrand, readErrand } from './lib/errand.mjs';
import { addedBy, depAllowed, factsOf, judge, keyOf, lookLine, manifest, newsOf, notePending, pendingOf, sameJob, sayDep } from './lib/deps.mjs';
import { startLook } from './deps.mjs';
export { onErrand }; // moved to lib/errand.mjs; kept for existing importers
import { exactPoint, GOES_ON, lineOf, noteStep, readStep } from './lib/step.mjs';
export { confirmedRepos };
import { inRoot } from './copy.mjs';
import { census, groupOf, judgeMove } from './convention.mjs';
import { loadRisk, isSensitive, isCritical, allowPattern } from './lib/risk.mjs';
import { readJson } from './lib/fs.mjs';
import { addDenied } from './lib/denied.mjs';
import { commandSensitive, expandHome } from './lib/guard.mjs';
import { grantsIn, recordGrants, WINDOW, EYES_WINDOW, eyesAllowed } from './lib/grants.mjs';
import { PACKED, readPacked, packedFiles, packedAny, procDelivered } from './lib/packed.mjs';
import { tagLatency } from './lib/latency.mjs';
import { keepAsk, settleAsks, allowedRepos, fileGranted } from './lib/asks.mjs';
export { PACKED, packedFiles, procDelivered }; // moved to lib/packed.mjs; kept for existing importers


// Files the routine itself writes (memory, learnings, scratch) never need the opener; the rule lives in lib/paths.mjs.
const exempt = (file, root = '') => exemptPath(file, root);

// What a change with nothing decided yet is told, once per prompt (state keyed by session + prompt uuid), never for L0 or exempt files: context for the
// agent, never a stop. A turn routed Q that edits a project file is told to re-route, or every check and the record would be skipped.
export function checkDecision(target, lines, session = 'unknown', stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.decision-gate.json'), cwd = process.cwd()) {
  // target: a file path (an edit) or { command } (a shell command that changes files: git checkout --, sed -i, rm, >).
  if (target && typeof target === 'object') { if (!changesProject(target.command)) return null; }
  else if (!target || exempt(target, cwd)) return null;
  const turn = currentTurn(lines);
  // a reply that continues the open task is that task's: a Q line on it is gated at the task's level, not as a question
  const said = routedLevel(turn.texts, turn.tools), level = (said === 'Q' && openTaskRoute(lines)?.level) || said || inheritedRoute(lines)?.level || 0, q = level === 'Q';
  if (!turn.found || !level) return null;
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  const once = (suffix) => { // true the first time per prompt; false after, or when the state cannot be kept
    const key = `${session}:${turn.uuid || turn.prompt.slice(0, 80)}:${suffix}`;
    if (seen[key]) return false;
    for (const [k, at] of Object.entries(seen)) if (Date.now() - at > 7 * 86400000) delete seen[k];
    seen[key] = Date.now();
    try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); return true; } catch { return false; }
  };
  if (q) return !once('q') ? null : 'Waymark: this turn was routed as a question (Q) and is changing project files: it is a task now. Re-route with a tool call, the owner dept-* skill with args "L<n>" (e.g. Skill dept-frontend, args "L2"); a routing line written mid-turn is not persisted. The change goes on.';
  if ((level === 1 && caminoSaid(turn)) || decidedSaid(turn)) return null; // the way is said, for the user to refute (Rule 0)
  // The task starts after this session's last close: the previous task's question never counts for it.
  let records = [];
  try { records = readRecords(projectHome(cwd).log); } catch {}
  if (level === 1 || askedChoice(taskLines(lines, { since: taskStart(records, session) })) || !once('decide')) return null;
  return `Waymark: this L${level} task is changing files and has said no decision yet. Take the option you would recommend and say it in one line the user can refute: "Decidí: <what> ← <why>". Ask in your choice window only what is the user's: it cannot be undone, it leaves the machine, it changes behavior they did not ask to change, or no option is clearly better. The change goes on.`;
}

// A git commit the shell runs, read on the command's skeleton (heredoc and here-string bodies blanked): a file written
// through a heredoc that mentions `git commit` is no commit. The message and its trailer are read on the whole command.
// `git` must start the command (after ; && | or a subshell, env assignments allowed) and only its global options may stand
// before `commit`: `git config --get commit.gpgsign`, `git -c commit.gpgsign=false status` and `echo git commit` are no commit.
// Text in quotes is blanked too (a search for "x|git commit" commits nothing), except what a shell is handed to run (`bash -c "git commit …"`).
const COMMIT = String.raw`(?:[A-Za-z_]\w*=\S*\s+)*git(?:\s+(?:-c\s+(?:"[^"]*"|'[^']*'|\S+)|-C\s+(?:"[^"]*"|'[^']*'|\S+)|--[\w-]+(?:=\S+)?))*\s+commit(?![\w-])`;
const COMMITS_NOW = new RegExp(String.raw`(?:^|[;&|(]\s*|\n\s*)${COMMIT}`), COMMITS_IN_SHELL = new RegExp(String.raw`\b(?:ba|z|da)?sh(?:\.exe)?\s+(?:-\w+\s+)*-\w*c\s+(["'])(?:(?!\1)[\s\S])*?(?<![^\s;&|("'])${COMMIT}`);
export const isCommit = (command) => COMMITS_NOW.test(shellSkeleton(command)) || COMMITS_IN_SHELL.test(shellSkeleton(command, { quotes: false }));
// The folder a commit runs in: a `cd` before it or `git -C <dir>`, else the call's own.
function commitDir(command, cwd) {
  const at = shellRuns(command).find((p) => /\bgit\b[^\n]*\scommit\b/.test(p.text)), dir = at?.text.match(/\bgit\s+(?:-c\s+\S+\s+)*-C\s+["']?([^"'\s]+)/)?.[1] || at?.cd;
  return dir ? path.resolve(cwd, unixPath(String(dir).replace(/^["']|["']$/g, ''))) : cwd;
}

// Another project of the user named in this one (docs/adr/0093): said when a file is written, once per file and session, and again at the commit or the pull
// request that would carry it out, with its line. Advice only: the call goes on, and the user may allow the name. → the advice, or null.
const SOURCE_TAIL = 16 * 1024 * 1024; // how much of the session is read for the repositories it looked at; only at a commit or a pull request
const OUT_TEXT = /\bgh(?:\.exe)?\s+(?:pr|issue|release)\s+(?:create|edit|comment)\b/;
export function checkNames(c, hook, stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.names-gate.json'), after = false) { // after: the call ran already (an agent whose context comes with the tool's result), so the commit is read from HEAD
  const cwd = hook.cwd || process.cwd(), command = c?.command, commits = command !== undefined && isCommit(command);
  if (command !== undefined ? !commits && !OUT_TEXT.test(command) : !c?.files?.length) return null;
  const all = projectNames();
  if (!all.length) return null;
  const others = (dir) => { const h = projectHome(dir); let memory = ''; try { memory = fs.readFileSync(h.memory, 'utf8'); } catch {} return othersOf(h.root || dir, memory, all); };
  const RULE = 'A file, commit or pull request never names another project of the user, nor its path or client: describe it ("se tomó como referencia un proyecto ya trabajado"), unless the user allowed the name in their words. In the chat you may name it.';
  if (command === undefined) {
    const file = c.files.find((f) => !exempt(f, cwd));
    if (!file) return null;
    const { old_string, file_path, notebook_path, path: _, ...input } = hook.tool_input || {};
    const text = JSON.stringify(input, (k, v) => (/^(?:old_?str(?:ing)?|oldText|old_text|file_?path|filePath)$/i.test(k) ? undefined : v)).replace(/\\[nrt]/g, ' ');
    if (!all.some((n) => n.re.test(text))) return null; // the common edit reads no more than the list
    const found = namesIn(text, others(path.dirname(path.resolve(cwd, file))));
    if (!found.length) return null;
    const key = `${hook.session_id || 'unknown'}:${norm(path.resolve(cwd, file))}`;
    let seen = {};
    try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
    if (seen[key]) return null;
    for (const [k, at] of Object.entries(seen)) if (Date.now() - at > 7 * 86400000) delete seen[k];
    seen[key] = Date.now();
    try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return null; }
    return `Waymark: this change to ${path.basename(file)} names another project of the user (${found.map((n) => n.name).join(', ')}). ${RULE} The change goes on; correct it now.`;
  }
  const dir = commits ? commitDir(command, cwd) : cwd, names = others(dir), where = [];
  const say = (text, at) => { for (const n of namesIn(text, names)) if (where.length < 8) where.push(`${at} (${n.name})`); };
  if (commits) for (const { file, line, text } of committedLines(command, dir, after)) say(text, `${file}:${line}`);
  say(String(command).slice(Math.max(0, String(command).search(commits ? /\bcommit\b/ : OUT_TEXT))), commits ? 'the message' : 'the text');
  return where.length ? `Waymark: this ${commits ? 'commit' : 'text'} names another project of the user: ${[...new Set(where)].join(', ')}. ${RULE} It goes through${commits ? '; correct the line and amend the commit (git commit --amend) before it is pushed' : '; edit it now'}.` : null;
}
// The repository the user asked to look at, named by a commit or a pull request (docs/adr/0108). Its idea is written this project's way and its name stays in
// the chat, unless the user's words allow it. Quiet for what has to be named: the project's own remote, a dependency, a name the project already uses.
const MANIFEST = /(?:^|\/)(?:package(?:-lock)?\.json|[\w.-]*lock[\w.-]*|pnpm-workspace\.yaml|requirements[\w.-]*\.txt|pyproject\.toml|go\.(?:mod|sum)|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle(?:\.kts)?|[\w.-]+\.csproj|pubspec\.yaml|\.gitmodules)$/i;
export function checkSource(c, hook, lines, after = false) {
  const command = c?.command, commits = command !== undefined && isCommit(command);
  if (command === undefined || (!commits && !OUT_TEXT.test(command))) return null;
  const all = lines(), asks = asksIn(all), slugs = sourcesIn(asks, sessionTools(all).map((t) => t.input?.command).filter(Boolean));
  if (!slugs.length || creditAllowed(asks)) return null;
  const cwd = hook.cwd || process.cwd(), dir = commits ? commitDir(command, cwd) : cwd, git = (...a) => { const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8', timeout: 5000 }); return r.status === 0 ? r.stdout : ''; };
  const remotes = git('remote', '-v').toLowerCase();
  let names = sourceNames(slugs.filter((s) => !remotes.includes(s.toLowerCase())));
  if (!names.length) return null;
  const added = commits ? committedLines(command, dir, after) : [], deps = added.filter((l) => MANIFEST.test(l.file)).map((l) => l.text).join('\n');
  const text = String(command).slice(Math.max(0, String(command).search(commits ? /\bcommit\b/ : OUT_TEXT)));
  const at = [...added.filter((l) => !MANIFEST.test(l.file)).map((l) => [`${l.file}:${l.line}`, l.text]), [commits ? 'the message' : 'the text', text]];
  names = names.filter((n) => at.some(([, t]) => n.re.test(t)) && !n.re.test(deps) && !(n.bare && git('grep', '-liwF', '-e', n.bare, after ? 'HEAD~1' : 'HEAD')));
  const where = [...new Set(names.flatMap((n) => at.filter(([, t]) => n.re.test(t)).map(([w]) => `${w} (${n.name})`)))].slice(0, 8);
  return where.length ? `Waymark: this ${commits ? 'commit' : 'text'} names the repository that was looked at for an idea: ${where.join(', ')}. The idea is written this project's way and its source is not named or linked in code, documents, commits or pull requests, unless the user allows it in their words; tell it in the chat. If code was copied as it is, stop: say its license and what it obliges to cite, and the user decides. It goes through${commits ? '; correct it and amend the commit (git commit --amend) before it is pushed' : '; edit it now'}.` : null;
}
// The lines a commit adds → [{ file, line, text }]: what is staged, and with `git add` or `-a` in the same command what they will stage, a new file included.
function committedLines(command, dir, after = false) {
  const git = (...a) => { const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8', timeout: 5000, maxBuffer: 32 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ''; };
  const out = [], diff = (text) => {
    let file = '', line = 0;
    for (const l of text.split('\n')) {
      if (l.startsWith('+++ ')) { file = l.slice(4).replace(/^b\//, '').replace(/\t$/, ''); out.push({ file, line: 1, text: file }); } else if (l.startsWith('@@')) line = Number(l.match(/\+(\d+)/)?.[1]) || 1;
      else if (l.startsWith('+')) out.push({ file, line: line++, text: l.slice(1) });
    }
  };
  const FORM = ['-U0', '--no-color', '--no-ext-diff', '--no-renames'];
  if (after) { diff(git('show', '--format=', ...FORM, 'HEAD')); return out; }
  diff(git('diff', '--cached', ...FORM));
  const runs = shellRuns(command), adds = runs.filter((p) => /\bgit\b[^\n]*\sadd\b/.test(p.text)), all = runs.some((p) => /\sadd\s+(?:-A\b|--all\b|-u\b|\.(?:\s|$))/.test(p.text)) || runs.some((p) => /\scommit\b[^\n]*\s-[a-z]*a/.test(p.text));
  if (!all && !adds.length) return out;
  const named = all ? [] : adds.flatMap((p) => p.text.split(/\sadd\s+/)[1]?.match(/"[^"]*"|'[^']*'|\S+/g) || []).filter((w) => !w.startsWith('-')).map((w) => w.replace(/^["']|["']$/g, ''));
  if (!all && !named.length) return out;
  diff(git('diff', ...FORM, '--', ...named));
  if (!adds.length) return out;
  for (const f of git('ls-files', '-o', '--exclude-standard', '-z', '--', ...named).split('\0').filter(Boolean).slice(0, 200)) {
    out.push({ file: f, line: 1, text: f });
    try { const p = path.join(dir, f); if (fs.statSync(p).size < 512 * 1024) fs.readFileSync(p, 'utf8').split('\n').forEach((text, i) => out.push({ file: f, line: i + 1, text })); } catch {}
  }
  return out;
}

// Commit trailer: a "Waymark-Task: <id>" the end-of-turn hook would record under another ID (a follow-up letter whose
// task shares no staged file, or an ID never offered) is denied with the right one, so a commit and its record carry
// the same ID. A recorded task's ID passes (its work committed by a later task); nothing staged yet → no evidence, no
// denial. → the denial reason, or null.
export function checkTrailer(command, cwd = process.cwd(), session = 'unknown') {
  const id = String(command || '').match(/Waymark-Task:\s*(20\d\d-\d\d-\d\d · T\d+[a-z]?)/)?.[1];
  if (!id || !isCommit(command)) return null;
  const ids = handedIds(cwd, session);
  try { if (openTurn(cwd, session)?.goesOn && openTurn(cwd, session).followUp === id) return null; } catch {}
  if (ids.known.has(id)) return null;
  const home = projectHome(cwd);
  const staged = spawnSync('git', ['diff', '--cached', '--name-only'], { cwd: home.root, encoding: 'utf8', timeout: 5000 });
  const files = staged.status === 0 ? staged.stdout.split('\n').filter(Boolean).map((f) => norm(path.resolve(home.root, f))) : [];
  if (!files.length) return null;
  const parent = id.replace(/[a-z]$/, '');
  let why = validId(id, ids) ? null : 'was never offered for this task';
  if (!why && id !== parent) {
    const own = new Set(taskFiles(readRecords(home.log), id).map(norm));
    if (!files.some((f) => own.has(f))) why = `is a follow-up of ${parent}, but none of the staged files is one ${parent} changed`;
  }
  return why ? `Waymark: the trailer "Waymark-Task: ${id}" ${why}, so the end-of-turn hook would record this task as ${ids.next} and the commit would disagree with its record. Commit with "Waymark-Task: ${ids.next}" and use the same ID in the Cierre heading.` : null;
}

// A commit whose message carries no "Waymark-Task:" leaves its task's record unlinked: denied once per session and task
// ID, with the ID to add; sent again without it, it goes through (the user may not want a trailer in that repo). Not
// judged: --amend --no-edit (no message written) and -F <file> (a message the hook cannot see). → the reason, or null.
export function missingTrailer(command, session = 'unknown', cwd = process.cwd(), stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.trailer-gate.json')) {
  const c = String(command || '');
  if (!isCommit(c) || /Waymark-Task:/.test(c) || /--amend\b[\s\S]*--no-edit|--no-edit[\s\S]*--amend/.test(c)) return null;
  if (/(?:\s-F|\s--file)[\s=]+(?!-(?:\s|$))\S/.test(c)) return null;
  const at = shellRuns(c).find((p) => /\bgit\b[^\n]*\scommit\b/.test(p.text)), dir = at?.text.match(/\bgit\s+(?:-c\s+\S+\s+)*-C\s+["']?([^"'\s]+)/)?.[1] || at?.cd;
  if (dir && !exemptPath(cwd) && exemptPath(/^(?:\/|[A-Za-z]:)/.test(dir) ? dir : path.resolve(cwd, dir))) return null; // a copy in a temporary folder is no commit of the task
  const ids = handedIds(cwd, session), key = `${session || 'unknown'}:${ids.next}`;
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  if (seen[key]) return null;
  for (const [k, at] of Object.entries(seen)) if (Date.now() - at > 7 * 86400000) delete seen[k];
  seen[key] = Date.now();
  if (stateFile) try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return null; }
  let follow = ids.followUp;
  try { const o = openTurn(cwd, session); if (o && 'followUp' in o) follow = o.followUp; } catch {} // the follow-up this ask was offered, if any
  return `Waymark: this commit has no "Waymark-Task: <task ID>" in its message, so the task's record and the commit stay unlinked. Add it as the message's last paragraph, next to Co-Authored-By: "Waymark-Task: ${ids.next}"${follow ? ` (or "${follow}" when it continues ${follow.replace(/[a-z]$/, '')})` : ''}, and use the same ID in the Cierre heading. Sent again without it, the commit goes through.`;
}

// Sensitive-path guard (docs/adr/0027): a read or an edit of a secret-bearing path (routine.json `risk.sensitive`: .env*, ~/.ssh,
// ~/.aws, ~/.config/gcloud, keys) is denied, except what `risk.allow` and the user's `Sensitive allow:` line in
// ~/.waymark/preferences.md name. It acts where the agent's hook runs before the tool: Claude Code's Read, Edit and Write,
// every agent's edit tools, and a shell command whose arguments (or redirect target) name such a path that exists, also through a glob,
// a flag's value, an attached redirect, a revision (`git show HEAD:.env`) or another shell (`bash -c`; lib/guard.mjs).
// It does not stop what a command only reaches by searching (`grep -r KEY .`, `find`, a script that reads the file): the end-of-turn
// hook detects what got through (detectGuarded) and records it.
export { commandSensitive }; // the reading of a shell command lives in lib/guard.mjs, shared with the end-of-turn detection
// `lines` (optional) reads the session's transcript: when the guard would deny, the user may have answered the permission window since (lib/grants.mjs);
// their answer, read there, is written as a `Sensitive allow:` line with its scope and the call is judged again. Nothing the agent writes grants anything.
export function checkSensitive(c, cwd, session = 'unknown', lines = null, asked = false) { // asked: the agent's own prompt puts it to the user, so the record says asked, not stopped
  if (!c) return null;
  let root = cwd;
  try { root = projectHome(cwd).root; } catch {}
  const paths = c.reads || c.files || [];
  const look = () => { const cfg = loadRisk(root, { session }); return c.command !== undefined ? commandSensitive(c.command, cwd, cfg) : paths.map((f) => path.resolve(cwd, expandHome(f))).find((f) => isSensitive(f, cfg)); };
  let hit = look();
  if (hit && lines) {
    try { if (recordGrants(grantsIn(decisionsIn(lines())), { session, taskId: taskIds(cwd).next })) hit = look(); } catch (e) { logHookError('tool-hook grants', e); }
  }
  if (!hit) return null;
  try { addDenied(session, { tool: c.command !== undefined ? 'shell' : c.reads ? 'read' : 'edit', path: String(hit).replace(/\\/g, '/'), ...(asked ? { asked: true } : {}) }); } catch {}
  const named = String(hit).replace(/\\/g, '/');
  return `Waymark: ${named} is a sensitive path (secrets, keys or credentials): reading or editing it needs the user's permission. Their own message that names the file and allows it is enough (then run the call again); else ask them in a choice window whose question contains "Sensitive allow: ${named}" and whose options are exactly: ${WINDOW}. Their answer allows it (for this task, this session or always); or they write the line "Sensitive allow: ${named}" in ~/.waymark/preferences.md (or "allow" in the project's .waymark/risk.json). Do not look for another way to read it, and never write down what you read.${ENV_FILE.test(path.basename(named)) ? ' To find a port, a URL or the names of the variables, read the project\'s .env.example instead: it holds no values.' : ''}`;
}
// Every sensitive path a call names, the first one included: the guard stops at the first, so each one found is set aside and the call is read again.
function sensitiveFiles(c, cwd, session, first) {
  let root = cwd;
  try { root = projectHome(cwd).root; } catch {}
  const cfg = loadRisk(root, { session }), out = [];
  for (let hit = first; hit && out.length < 10;) {
    hit = String(hit).replace(/\\/g, '/');
    out.push(hit);
    cfg.allow = [...cfg.allow, allowPattern(hit)];
    hit = c.command !== undefined ? commandSensitive(c.command, cwd, cfg) : (c.reads || c.files || []).map((f) => path.resolve(cwd, expandHome(f))).find((f) => isSensitive(f, cfg));
  }
  return out;
}
const ENV_FILE = /^\.env(?:\.|$)/i; // a project's .env file, the one whose ports and URLs the agent comes looking for

// → the denial reason, or null.
// A junction or symbolic link to a node_modules (mklink /J, New-Item -ItemType Junction|SymbolicLink, ln -s): the package manager of the
// copy can purge the repo's modules through it, which deleted a project's own dependencies. A clean copy installs from the store.
const LINK = /\bmklink\b[^\n]*\/[JD]\b|New-Item\b[^\n|;]*-ItemType\s+(?:Junction|SymbolicLink)|\bln\s+-[a-z]*s[a-z]*\b|\bln\s+[^\n;&|]*--symbolic\b|\bsymlinkSync\s*\(/i; // a script's fs.symlinkSync too
export function checkLink(command) {
  const text = String(command || '');
  return LINK.test(text) && /node_modules/i.test(text)
    ? 'Waymark: a junction or link to a node_modules is denied: the clean copy\'s package manager can purge the repo\'s own modules through it. Make the copy with `waymark.mjs copy HEAD` (a short folder Waymark owns; it prints the install step, which installs from the store with no network) and remove it with `waymark.mjs copy --remove <path>`.'
    : null;
}

// The user's accounts and pull requests are the user's (docs/adr/0046): switching the gh account is denied always; opening or merging a pull
// request only when the task's own words ask for one. Waymark reads `git config user.email` and `gh auth status` when it needs to know
// whose they are, and never writes either anywhere.
// after an env assignment, `command`, `sudo`, PowerShell's `&`, the .exe, inside another shell (`bash -c "…"`, `cmd /c "…"`, `pwsh -Command '…'`), and past
// gh's global flags (`gh --hostname x auth switch`, `gh -R a/b pr create`)
const GH_START = String.raw`(?:^|[;&|(]\s*|\n\s*|(?:-c|\/c|-Command)\s+["']?)(?:(?:[A-Za-z_]\w*=\S*|&|command|sudo|env|exec)\s+)*gh(?:\.exe)?\s+(?:-{1,2}[\w-]+(?:=\S+|\s+(?!auth\b|pr\b|api\b)[^\s-]\S*)?\s+)*`;
const GH_AUTH = new RegExp(`${GH_START}auth\\s+(?:switch|login|logout|refresh|setup-git)\\b`);
const GH_PR = new RegExp(`${GH_START}pr\\s+(create|merge|ready)\\b`);
// the same through the REST API: a POST, PUT or PATCH to a repository's pulls opens, updates or merges one
const GH_API_PR = new RegExp(`${GH_START}api\\b(?=[^\\n;&|]*(?:-X|--method)[ =]?(?:POST|PUT|PATCH)\\b)(?=[^\\n;&|]*\\/pulls\\b)([^\\n;&|]*)`);
// What the request says about a pull request, with what it denies left out ("no abras el PR").
const asking = (text, words) => new RegExp(String.raw`\b(?:${words})\b`, 'i').test(String(text).replace(/\b(?:no|sin|nunca|don't|do not|never)\b[^.\n]{0,30}\b(?:pull requests?|PRs?|merge)\b/gi, ' '));
// The project's rule of who opens pull requests (Conventions: "PRs: the user" or "Pull requests: the agent, when asked"), never an account. → the line, or null.
// "PRs: the user", "Push: el usuario": the rule gives the step to the user (the project's own words, in English or Spanish).
const USER_RULE = /:\s*(?:(?:the|el)\s+)?(?:user|usuario)\b/i;
const prRule = (memory) => String(memory || '').replace(/<!--[\s\S]*?-->/g, '').match(/^[ \t]*[-*]?[ \t]*((?:PRs?|Pull requests?):[ \t]*[^\n]+)$/im)?.[1]?.trim() || null;
export function checkGh(command, asked = '', memory = '') {
  const sk = shellSkeleton(command, { quotes: false });
  if (GH_AUTH.test(sk)) return 'Waymark: changing the gh account (auth switch, login, logout, refresh, setup-git) is the user\'s: it decides which of their accounts every later command uses, and it is not undone by switching back. Read which one is active with `gh auth status` and tell the user if it is not the one the task needs; never write the account or an address anywhere.';
  const api = sk.match(GH_API_PR)?.[1];
  const pr = sk.match(GH_PR)?.[1] || (api !== undefined ? (/\/merge\b/.test(api) ? 'merge' : 'create') : undefined), rule = prRule(memory);
  if (pr && rule && USER_RULE.test(rule)) return `Waymark: this project's Conventions say "${rule.slice(0, 80)}": opening or merging a pull request here is the user's, even when the request names it. Leave the branch pushed if they said so and tell them it is ready; the rule changes only where it is written (.waymark/memory.md → Conventions).`;
  // opening one needs the words "pull request" or "PR"; merging one also takes "merge" ("resuelve el conflicto de merge" opens nothing)
  if (pr && !asking(asked, pr === 'merge' ? 'pull requests?|PRs?|merge|mergea\\w*|fusiona\\w*' : 'pull requests?|PRs?')) return 'Waymark: opening or merging a pull request is the user\'s (they open and merge every one), and this task\'s request does not ask for one. Leave the branch pushed if they said so and tell them it is ready; if they do want it opened, they say so in the request.';
  return null;
}

// What leaves the machine is the user's to publish: a `git push` (with or without a tag or a force) and a `gh release` are denied when the project's
// Conventions say "Push: the user" (the line the user wrote, read like the PRs rule above), and on a turn routed Q that continues no task: a question never publishes.
// Read on the skeleton, so a message or a heredoc that mentions the words is no push.
const GIT_PUSH = /(?:^|[;&|(]\s*|\n\s*)(?:(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)|&|command|sudo|env|exec)\s+)*git(?:\.exe)?(?:\s+(?:-c\s+\S+|-C\s+\S+|--[\w-]+(?:=\S+)?))*\s+push(?![\w-])/;
const GH_RELEASE = new RegExp(`${GH_START}release\\s+(?:create|upload|delete|edit)\\b`);
const pushRule = (memory) => String(memory || '').replace(/<!--[\s\S]*?-->/g, '').match(/^[ \t]*[-*]?[ \t]*(Push:[ \t]*[^\n]+)$/im)?.[1]?.trim() || null;
export function checkPush(command, memory = '', question = false) {
  const sk = shellSkeleton(command, { quotes: false });
  if (!GIT_PUSH.test(sk) && !GH_RELEASE.test(sk)) return null;
  const rule = pushRule(memory);
  if (rule && USER_RULE.test(rule)) return `Waymark: this project's Conventions say "${rule.slice(0, 80)}": publishing is the user's, even when the request names it. Leave the work committed here, say what is ready to push and tell them; the rule changes only where it is written (.waymark/memory.md → Conventions).`;
  if (question) return 'Waymark: this turn is routed as a question (Q) and a question never publishes: nothing leaves the machine from it. If the user asked for the push, say so in a routed task (invoke the owner dept-* skill with args "L<n>"), or leave it to them.';
  return null;
}

// A repository the task's request does not name (docs/adr/0046): the Pedido line lists the repos it touches (`Repos: a, b`), and the user\'s answer in the
// choice window that names one counts too. Editing another is denied once per task and repo, asking the user first.
export function namedRepos(lines) {
  const text = [];
  for (const d of lines || []) {
    if (d.type === 'assistant' && !d.isSidechain) for (const c of d.message?.content || []) if (c.type === 'text') for (const m of String(c.text).replace(/\*\*|__/g, '').matchAll(/(?:^|·)[ \t]*(?:[-*]\s*)?Repos?:[ \t]*([^\n·]+)/gim)) text.push(m[1]);
    const r = d.toolUseResult;
    if (d.type === 'user' && r && Array.isArray(r.questions) && r.answers) text.push(...Object.values(r.answers).map(String));
    if (d.type === 'user' && !d.isSidechain && typeof d.message?.content === 'string') text.push(d.message.content);
  }
  return text.join('\n').toLowerCase();
}
// What the user chose in the choice window, and nothing else of the conversation: the only text a role word ("API") may stand in for a repo's folder name.
const windowAnswers = (lines) => (lines || []).flatMap((d) => (d.type === 'user' && d.toolUseResult && Array.isArray(d.toolUseResult.questions) && d.toolUseResult.answers ? Object.values(d.toolUseResult.answers).map(String) : [])).join('\n');
export function checkRepo(root, cwdRoot, lines, session, stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.repo-gate.json'), confirmed = []) {
  if (!root || norm(root) === norm(cwdRoot) || path.basename(root).length < 2 || inRoot(root)) return null; // Waymark's own clean copies are no repository of the user's
  if (Array.isArray(confirmed) && confirmed.includes(path.basename(root).toLowerCase())) return null; // the user confirmed it as a related project: no denial
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  const key = `${session}:${norm(root)}`; // once per session and repo: what the user said about the job (the repo, in their request or their answer) holds for its next tasks
  if (seen[key]) return null; // asked or named once; the same repo again goes through
  const named = nameIn(path.basename(root), namedRepos(lines)) || repoNamedIn(path.basename(root), windowAnswers(lines));
  for (const [k, at] of Object.entries(seen)) if (Date.now() - at > 7 * 86400000) delete seen[k];
  seen[key] = Date.now();
  if (stateFile) try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return null; }
  if (named) return null;
  return `Waymark: this change is in ${path.basename(root)}, a repository the task's request does not name (the session works in ${path.basename(cwdRoot)}). Ask the user in your choice window whether to change it, then name it in the Pedido line ("Repos: <each repo this task touches>"). Sent again after that, it goes through.`;
}

// A project that migrates with its own script (its Conventions: "Migrations: <command>") has the migration made and run by it: a migration file
// written by hand under a migrations folder is denied once per file, naming the script.
const MIGRATION_DIR = /(?:^|[\\/])(?:db[\\/]migrate|migrations?|prisma[\\/]migrations|alembic[\\/]versions|database[\\/]migrations)[\\/]/i;
export function checkMigration(file, memory, session, stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.migration-gate.json')) {
  const script = String(memory || '').replace(/<!--[\s\S]*?-->/g, '').match(/^[ \t]*[-*]?[ \t]*Migrations?:[ \t]*(.+)$/im)?.[1]?.trim();
  if (!script || !MIGRATION_DIR.test(String(file)) || fs.existsSync(file)) return null; // a new file only; an edit of one is not the case
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  const key = `${session}:${norm(file)}`;
  if (seen[key]) return null;
  seen[key] = Date.now();
  if (stateFile) try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return null; }
  return `Waymark: this project migrates with its own script (Conventions: "Migrations: ${script.slice(0, 120)}"), and this writes a migration file by hand. Use the script to make it and to run it; if it cannot do what the task needs, say so in your choice window and write it by hand only if the user chooses that.`;
}

// A move of pieces between layers (shared, core, features) is a structural change (decision 11, docs/adr/0043): `git mv`, `mv` or Move-Item of
// MASS_MOVE files or more out of one layer into another is denied once per task and pair of layers, with the follows/CONTRADICTS line of the
// project's own convention, so the user decides it in its own window. The census runs only when a command moves something.
const MOVE = /^(git\s+mv|mv|Move-Item|move)\s/i, MASS_MOVE = 3;
const unixPath = (w) => String(w).replace(/^\/([a-z])\//i, '$1:/');
function filesUnder(abs, cap = 2000) {
  const base = path.basename(abs);
  if (/[*?]/.test(base)) { // a glob in the last segment, as the shell would expand it
    const re = new RegExp(`^${base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
    try { return fs.readdirSync(path.dirname(abs)).filter((n) => re.test(n)).flatMap((n) => filesUnder(path.join(path.dirname(abs), n), cap)); } catch { return []; }
  }
  let st; try { st = fs.statSync(abs); } catch { return []; }
  if (st.isFile()) return [abs];
  const out = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (out.length >= cap) return; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(p); } };
  try { walk(abs); } catch {}
  return out;
}
// → [{ files: [abs], to: abs }] for each move in the command (sources expanded to the files they hold).
export function layerMoves(command, cwd = process.cwd()) {
  const out = [];
  for (const p of shellRuns(command)) {
    const text = String(p.text).trim(), m = text.match(MOVE);
    if (!m) continue;
    const dir = path.resolve(cwd, unixPath(String(p.cd || '.').replace(/^["']|["']$/g, '')));
    const words = [...text.slice(m[0].length).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g)].map((w) => w[1] ?? w[2] ?? w[3]);
    let to = null;
    const from = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/^(-Destination|-t|--target-directory)$/i.test(w)) { to = words[++i]; continue; }
      if (/^--target-directory=/.test(w)) { to = w.split('=')[1]; continue; }
      if (/^-(Path|LiteralPath)$/i.test(w)) { from.push(...String(words[++i] || '').split(',')); continue; }
      if (/^-/.test(w) || /^[<>&|]/.test(w)) continue;
      from.push(...w.split(','));
    }
    if (!to) to = from.pop();
    if (!to || !from.length) continue;
    out.push({ files: from.filter(Boolean).flatMap((s) => filesUnder(path.resolve(dir, unixPath(s)))), to: path.resolve(dir, unixPath(to)) });
  }
  return out;
}
export function checkMove(command, cwd, session, task = '', stateFile = path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.move-gate.json')) {
  const moves = layerMoves(command, cwd);
  if (!moves.some((m) => m.files.length)) return null;
  const root = projectHome(cwd).root;
  if (!root) return null;
  const conv = census(root), rel = (f) => path.relative(root, f).replace(/\\/g, '/');
  const pairs = new Map();
  for (const m of moves) for (const f of m.files) {
    const from = rel(f), to = rel(m.to);
    if (from.startsWith('..') || to.startsWith('..')) continue;
    const gf = groupOf(conv, from), gt = groupOf(conv, to);
    if (gf === gt) continue;
    const key = `${gf}→${gt}`, at = pairs.get(key) || { gf, gt, from: path.posix.dirname(from), to, n: 0, style: 0 };
    at.n++; if (/\.(s?css|less|sass|styl)$/i.test(f)) at.style++;
    pairs.set(key, at);
  }
  const big = [...pairs.values()].filter((p) => p.n >= MASS_MOVE).sort((a, b) => b.n - a.n)[0];
  if (!big) return null;
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
  const key = `${session}:${task}:${norm(root)}:${big.gf}→${big.gt}`;
  if (seen[key]) return null;
  seen[key] = Date.now();
  if (stateFile) try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return null; }
  const v = judgeMove(conv, big.style === big.n ? 'style' : 'ui', big.from, big.to);
  return `Waymark: this moves ${big.n} files from ${big.from} (${big.gf}) to ${big.to} (${big.gt}): a structural change. It was not run. Ask it apart, in its own choice window (never inside "recommended on everything"), showing what moves (from where to where, how many files), the convention the repo holds and this line: ${v.line}.${v.verdict === 'contradicts' ? ' The recommended option is not to move.' : ''} Run it again only after the user's answer.`;
}

// An ego-browser script, with the files it imports by file:/// URL, checked before it runs (docs/adr/0047): the local dev server and the design
// link the user wrote in the request are the only hosts; a profile-wide clear and a typed password never run. → the deny reason, or null.
// The design link is the user's for the whole job: the hosts of the links they wrote are kept per session (a small file, read and written only on an ego call), so a
// later task of the same job, whose own prompts do not repeat the link, still may look at it.
const EYES_HOSTS = () => path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.eyes-hosts.json');
function sessionHosts(session, written, file = EYES_HOSTS()) {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const kept = new Set([...(all[session]?.hosts || []), ...written]);
  if (written.some((h) => !(all[session]?.hosts || []).includes(h))) {
    for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 7 * 86400000) delete all[k];
    all[session] = { at: Date.now(), hosts: [...kept] };
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all)); } catch {}
  }
  return [...kept];
}
function checkEyes(command, turns, session = 'unknown', memory = '', cwd = process.cwd(), known = []) { // known: hosts of this script already on the list to ask
  const files = [...String(command).matchAll(/file:\/\/\/?([^'"\s)]+)/g)].map((m) => { try { return fs.readFileSync(decodeURI(m[1]), 'utf8'); } catch { return ''; } });
  const script = [command, ...files].join('\n'), all = turns();
  const hosts = () => [...sessionHosts(session, requestRefs(all.filter(isPrompt)).hosts), ...memoryHosts(memory), ...eyesAllowed(session), ...spokenHosts({ texts: all.filter(isPrompt).map(promptText), decisions: decisionsIn(all), script }), ...known];
  let why = eyesRefusal(script, hosts());
  // a host nobody allowed is asked, never an error (ADR 0070): the user's answer in the window, read from the transcript, is kept and the call is judged again
  if (why && /^it opens /.test(why)) {
    try { if (recordGrants(grantsIn(decisionsIn(all)), { session, taskId: taskIds(cwd).next })) why = eyesRefusal(script, hosts()); } catch (e) { logHookError('tool-hook eyes grants', e); }
  }
  const host = why?.match(/^it opens (\S+?),/)?.[1];
  if (host) return `Waymark: this ego-browser script was not run yet: ${why}. Ask the user in a choice window whose question contains "Eyes allow: ${host}" and whose options are exactly: ${EYES_WINDOW}. Their answer lets it open that exact host (this task, this session or always) and you run the script again; a tab already open, the design link of Conventions and what the user named or asked to go and look at open by themselves.`;
  return why ? `Waymark: this ego-browser script was not run: ${why}. The eyes look at the app as the user, already signed in (docs/adr/0047).` : null;
}

// A mem_save or mem_update that would keep a secret (docs/adr/0045): a strong format, a value named like a secret, or a value of the project's
// .env files or of a sensitive file the user allowed. Denied before engram keeps it, naming the kind and the line, never the value.
function checkMemorySave(text, cwd, session) {
  loadKnownValues(projectHome(cwd).root, { session });
  try {
    const hits = findSecrets(text);
    if (!hits.length && maskSecrets(text) !== text) hits.push({ kind: 'un valor con nombre de secreto', line: 0 });
    return hits.length ? `Waymark: this memory was not saved: it holds a secret (${[...new Set(hits.map((h) => `${h.kind}${h.line ? `, line ${h.line}` : ''}`))].slice(0, 3).join(' · ')}). Save it again without the value: name where it lives (the file, the variable), never what it is.` : null;
  } finally { clearKnownValues(); }
}

// What the agent's prompt says to the user, by kind of permission: what is about to happen, and how long a yes lasts.
const short = (v, n = 160) => String(v).replace(/\s+/g, ' ').trim().slice(0, n);
const ASK = {
  dep: (list) => `Waymark · Se va a añadir ${list.length > 1 ? 'paquetes que conviene mirar' : 'un paquete que conviene mirar'}: ${list.map(({ d, j }) => sayDep(d, j)).join(' · ')}. ¿Lo añades igual?`,
  recall: (p) => `Waymark · Se va a retirar ${p ? `${p.ids.map((i) => i.split(' · ').at(-1)).join(' y ')} (${p.title}): ${p.commits} commit(s), ${p.files} archivo(s)` : 'una tarea'}. Es un commit nuevo que la deshace; la historia no se toca. ¿Lo permites?`,
  sensitive: (file) => `Waymark · El agente quiere usar ${file}, que guarda claves o credenciales. Si aceptas, vale para este archivo en esta sesión. Para que no se pregunte más, escribe "Sensitive allow: ${path.posix.basename(file)}" en ~/.waymark/preferences.md.`,
  unread: () => 'Waymark · No se pudo comprobar si este comando toca claves o credenciales. ¿Lo dejas correr?',
  secret: () => 'Waymark · La memoria que se va a guardar contiene un valor secreto. Lo normal es rechazarla y que el agente guarde solo dónde está. ¿La guardas así?',
  link: () => 'Waymark · Se va a crear un enlace a un node_modules: el gestor de paquetes de la copia podría borrar los módulos del repositorio a través de él. ¿Lo permites?',
  account: () => 'Waymark · Se va a cambiar la cuenta activa de gh; los comandos siguientes usarán otra cuenta. ¿Lo permites?',
  share: () => 'Waymark · Se va a contar a Waymark cómo te ha ido, con tu cuenta de GitHub y a la vista de todos (es público). Lee antes el texto que te enseñó tu agente: sale ese y nada más. ¿Lo permites?',
  pr: () => 'Waymark · Se va a abrir, actualizar o mezclar un pull request. ¿Lo permites?',
  push: () => 'Waymark · Se va a publicar fuera de este equipo (git push o gh release). ¿Lo permites?',
  host: (host) => `Waymark · El agente quiere abrir ${host} en tu navegador, con tu sesión. Si aceptas, vale para ese sitio en esta sesión.`,
  eyes: () => 'Waymark · El script del navegador borra datos del perfil o escribe en un campo de contraseña. ¿Lo permites?',
  repo: (repo, own) => `Waymark · El agente quiere cambiar ${repo}, otro repositorio (la sesión trabaja en ${own}). Si aceptas, queda guardado y no se vuelve a preguntar en este proyecto.`,
  move: (text) => `Waymark · Es un cambio de estructura: ${short(text.match(/this moves (.*?): a structural change/)?.[1] || 'mueve archivos entre capas')}.${/CONTRADICTS/.test(text) ? ' Contradice la convención del proyecto.' : ''} ¿Lo permites?`,
  migration: (file) => `Waymark · Se va a escribir a mano la migración ${path.basename(String(file))}, y este proyecto las crea con su propio comando. ¿Lo permites?`,
};
// An agent with no prompt of its own gives the permission in the words of the user: their request, or a yes in a choice window about it.
const NO = /(?<![\p{L}])(?:no|nunca|sin|not|never|don't)(?![\p{L}])/iu;
// `order`: the request asks for it ("haz push"), not only names it ("revisa el PR 12"); `about`: what the window's question is about.
const saidYes = (lines, order, about) => lines.filter(isPrompt).some((d) => String(promptText(d)).split(/[\n.;!?]/).some((s) => order.test(s) && !NO.test(s)))
  || decisionsIn(lines).some((d) => about.test(`${d.question} ${d.chosen}`) && !NO.test(String(d.chosen)));

// What of this call only the user can allow → { text, ask, grants } or null. A yes runs the whole call, so the prompt names every permission in it, never only the
// first; an agent that asks in its choice window hears them one at a time, since its call is judged again. text: for an agent that must ask in its choice window; ask: for the user, in
// the agent's own prompt; grants: what a yes keeps.
const SHARES = /\b(?:waymark(?:\.mjs)?["']?\s+share|share\.mjs["']?)\b[^\n;&|]*(?:--send\b|\salways\b)/i;
// The user has just said yes to that text: the reply before their yes shows it (its title at least), and `share` sends only the text its code belongs to.
function yesToShown(command, turns) {
  if (!/--send\b/.test(command) || /\salways\b/i.test(command)) return false;
  const lines = turns(), at = lines.findLastIndex(isPrompt), yes = at >= 0 && promptText(lines[at]);
  if (!yes || !/^\s*(?:s[ií]|yes|ok(?:ay)?|vale|dale|claro|adelante|env[ií]al[oae]s?|m[aá]ndal[oae]s?|send\s+it)(?:[\s,.;!]+(?:s[ií]|por\s+favor|please|dale|env[ií]al[oae]s?|m[aá]ndal[oae]s?|as[ií]|tal\s+cual|send\s+it|as\s+is))*[\s.!]*$/iu.test(yes)) return false;
  const before = lines.slice(0, at), from = before.findLastIndex(isPrompt);
  return before.slice(from + 1).some((d) => d.type === 'assistant' && !d.isSidechain && [].concat(d.message?.content || []).some((x) => x.type === 'text' && /\[(?:pattern|bug|idea|question)\] \S/.test(x.text)));
}
const RECALLS = /\b(?:waymark(?:\.mjs)?["']?\s+recall|recall\.mjs["']?)(?!\w)[^\n]*\s--(?:apply|fix)\b/i;
// A package that should not go in as it is (docs/adr/0114): one that does not exist, that imitates another or with a grave fault. Read from what is on this machine, so nothing waits.
// With nobody there, that call is set aside; an agent with no prompt is told and it runs.
function depsAsk(c, hook, session) {
  const bad = addedBy(c, hook.tool_input || {}, hook.cwd || process.cwd()).filter((d) => !depAllowed(session, d)).map((d) => { const f = d.own ? d : factsOf(d) || d; return { d: f, j: judge(f), asked: d }; }).filter(({ j }) => j.level === 'bad');
  return bad.length ? { soft: !onErrand(session), text: `Waymark: ${bad.map(({ d, j }) => sayDep(d, j)).join(' · ')}. Tell the user plainly and take the alternative, or none, unless they choose it.`, ask: ASK.dep(bad), grant: { kind: 'dep', deps: bad.map((b) => b.asked) } } : null;
}
// What is told of the packages a call adds: what the project already has for the same work, that nobody has looked at one yet (a process of its own does it now), and, at a
// later call, what was found.
function depsAdvice(hook, agent) {
  const c = agent.call(hook), cwd = hook.cwd || process.cwd(), session = hook.session_id, out = [newsOf(session)], added = c ? addedBy(c, hook.tool_input || {}, cwd) : [];
  if (added.length) {
    const root = projectHome(pinnedCwd(session, cwd, Date.now(), { write: false })).root, seen = new Set((pendingOf(session)?.list || []).map(keyOf)), fresh = added.filter((d) => !seen.has(keyOf(d)));
    if (fresh.length) {
      const unknown = fresh.filter((d) => !d.own && !factsOf(d)), have = [cwd, root].map((d) => { try { return [...manifest('package.json', fs.readFileSync(path.join(d, 'package.json'), 'utf8')).deps.keys()]; } catch { return []; } }).flat();
      for (const d of fresh) { const same = d.eco === 'npm' && sameJob(d.eco, d.name, have); if (same) out.push(`Waymark: this project already has ${same}, which does the work of ${d.name}: use it, or say in one line why it does not serve ("Decidí: ${d.name} ← <why>").`); }
      notePending(session, fresh.map((d) => (unknown.includes(d) ? d : { ...d, told: judge(d.own ? d : factsOf(d)).level === 'good' })), root);
      if (unknown.length) { out.push(lookLine(unknown)); if (!process.env.WAYMARK_NO_REFRESH) startLook(session); }
    }
  }
  return out.filter(Boolean).join('\n\n');
}
export function permission(hook, agent) {
  const c = agent.call(hook), cwd = hook.cwd || process.cwd(), session = hook.session_id;
  if (!c) return null;
  const project = pinnedCwd(session, cwd, Date.now(), { write: false }); // the session's project (its first prompt's folder), read only: the shell's folder still resolves relative paths
  if (c.memory !== undefined) { const text = checkMemorySave(c.memory, cwd, session); return text && { text, ask: ASK.secret(), grants: [] }; }
  let kept = null;
  const turns = () => { if (kept) return kept; let since = 0; try { since = taskStart(readRecords(projectHome(project).log), session); } catch {} return (kept = readTurns((b) => agent.read(hook, b), 3, undefined, undefined, since)); }; // back to the task's start, so a task of many prompts keeps its first decision in view
  const asks = !!agent.asks && !onErrand(session), once = asks ? null : undefined; // where the prompt asks, nothing is kept as "asked once": a refused call is asked again
  if (asks) try { settleAsks(session, (file) => (file ? readTail(file, 2 * 1024 * 1024) : agent.read(hook, 2 * 1024 * 1024)), () => ({ taskId: taskIds(cwd).next })); } catch (e) { logHookError('tool-hook asks', e); }
  const words = () => turns().filter(isPrompt).map(promptText);
  // hard: it cannot be undone or it leaves the machine (a secret, a push, a pull request, the account). Where the agent cannot ask, only that one call is set aside and the rest of
  // the work goes on; anything else is told and runs (docs/adr/0095). One hard permission is enough there: the call comes back to be judged again.
  const need = [], enough = (p) => { need.push(p); return !asks && !p.soft; };
  const all = () => (need.length ? !asks ? (({ text }, soft) => ({ text, ask: need[0].ask, grants: [], ...(soft ? { soft } : {}) }))(need.find((p) => !p.soft) || { text: need.map((p) => p.text).join('\n') }, need.every((p) => p.soft)) : { text: need[0].text, ask: need.length === 1 ? need[0].ask : `Waymark · Este comando necesita ${need.length} permisos, y un sí los da todos:\n${need.map((p) => `- ${p.ask.replace(/^Waymark · /, '')}`).join('\n')}`, grants: need.map((p) => p.grant).filter(Boolean) } : null);
  try {
    const text = checkSensitive(c, cwd, session, turns, asks), first = text?.match(/^Waymark: (.+?) is a sensitive path/)?.[1];
    if (text) for (const file of sensitiveFiles(c, cwd, session, first)) if (!fileGranted(words(), file) && enough({ text: text.replaceAll(first, file), ask: ASK.sensitive(file), grant: { kind: 'sensitive', path: file } })) return all();
  } catch (e) { // the guard that cannot judge a command asks: letting it through would let a command with a bracket in it read what the guard protects
    logHookError('tool-hook guard', e);
    return { text: `Waymark: the sensitive-path guard could not read this call (${String(e?.message || e).slice(0, 100)}), so it was not run. Rephrase it (one command, no pattern text in brackets) and run it again; the cause is in ~/.waymark/hook-errors.log.`, ask: ASK.unread(), grants: [] };
  }
  const withNote = (p) => ({ ...p, text: p.text + agent.note(SKILLS_DIR) });
  const memory = () => { try { return fs.readFileSync(projectHome(project).memory, 'utf8'); } catch { return ''; } }; // what the user wrote in the project's memory.md: its design hosts, its related repositories, who pushes
  const own = projectHome(project).root, related = () => [...confirmedRepos(memory()), ...allowedRepos(own)];
  const repoAsk = (root, lines) => { const text = checkRepo(root, own, lines, session, once, related()); return text && withNote({ soft: true, text, ask: ASK.repo(path.basename(root), path.basename(own)), grant: { kind: 'repo', project: own, repo: path.basename(root) } }); };
  if (c.command !== undefined) {
    const errand = asks ? null : readErrand(session), what = errand && irreversible(c.command, errand.said); // nobody is there to undo it (docs/adr/0110)
    if (what) return { text: `Waymark: the user is not there and this command ${what}: it cannot be undone, or it leaves the machine, and their words did not allow it. Leave it ready, with the exact command, under "Te espera".`, ask: '', grants: [] };
    if (SHARES.test(c.command) && !yesToShown(c.command, turns) && enough({ text: 'Waymark: this tells Waymark how the work went, in public and with the user\'s GitHub account (or sets it to be told by itself): it is theirs to allow, after reading the exact text that `share` prints. Show it to them and ask.', ask: ASK.share() })) return all();
    if (RECALLS.test(c.command) && (asks || !saidYes(turns(), /\b(?:quit|retir|reviert|revert|deshac|desh[aá]|elimin|undo)/i, /retir|recall|quit/i)) && enough({ text: 'Waymark: taking a task back is the user\'s to allow: show them what `recall` printed (what it touched, what is built on it, what git does not undo) and ask.', ask: ASK.recall(readJson(path.join(projectHome(project).dir || '', 'recall.json'), null)?.plan) })) return all();
    { const p = depsAsk(c, hook, session); if (p && enough(p)) return all(); }
    const link = checkLink(c.command);
    if (link && (asks || !saidYes(turns(), /(?:enlaza|enlace|link)\b.*node_modules/i, /node_modules/i)) && enough({ soft: true, text: link, ask: ASK.link() })) return all();
    if (/\bgh(?:\.exe)?\s/.test(c.command)) { // the user's account and pull requests, and the project's rule of who opens them
      const text = checkGh(c.command, words().join('\n'), memory()), account = /changing the gh account/.test(text || '');
      if (text && (asks || !saidYes(turns(), account ? /(?:cambia|usa|switch)\b.*(?:gh|github)/i : /(?:abre|abr[ií]|crea|haz|hace|mergea|mezcla|open|create|merge)\b.*(?:\bPRs?\b|pull requests?)/i, account ? /\bgh auth\b|cuenta de (?:gh|github)|gh(?:ithub)? account/i : /\bPRs?\b|pull requests?/i)) && enough({ text, ask: account ? ASK.account() : ASK.pr() })) return all();
    }
    if (/\bpush\b|\brelease\b/.test(c.command)) { // what leaves the machine from a question, or against the project's "Push: the user"
      const lines = turns(), turn = currentTurn(lines);
      const text = checkPush(c.command, memory(), routedLevel(turn.texts, turn.tools) === 'Q' && !openTaskRoute(lines));
      if (text && (asks || !saidYes(lines, /(?:haz|hace|hac[eé]|sube|do|run)\b.*\bpush\b|\bpushea|publica/i, /\bpush\b|publica|\brelease\b/i)) && enough({ text, ask: ASK.push() })) return all();
    }
    if (RUNS_EGO.test(c.command)) { // the user's browser profile and the hosts the eyes may open
      const seen = [];
      for (let text; seen.length < 10 && (text = checkEyes(c.command, turns, session, memory(), project, seen));) {
        const host = text.match(/it opens (\S+?), which/)?.[1];
        if (enough(host ? { soft: true, text, ask: ASK.host(host), grant: { kind: 'eyes', host } } : { text, ask: ASK.eyes() })) return all();
        if (!host) break; // what the script does, not where it goes: said once
        seen.push(host);
      }
    }
    if (!changesProject(c.command)) return all();
    if (/(?:^|[;&|(\s])(?:mv|move|Move-Item)\s/i.test(c.command)) { // a census that cannot run asks nothing
      const taskKey = () => { try { return String(taskStart(readRecords(projectHome(project).log), session)); } catch { return ''; } };
      let move = null;
      try { move = checkMove(c.command, cwd, session, taskKey(), once); } catch (e) { logHookError('tool-hook move', e); }
      if (move && enough(withNote({ soft: true, text: move, ask: ASK.move(move) }))) return all();
    }
    for (const d of commandRepos(c.command, cwd)) { const p = repoAsk(repoOf(d), turns()); if (p && !need.some((x) => x.ask === p.ask) && enough(p)) return all(); }
    return all();
  }
  { const p = depsAsk(c, hook, session); if (p && enough(p)) return all(); }
  for (const f of (c.files || []).filter((x) => !exempt(x, cwd))) {
    const p = repoAsk(repoOf(f), turns());
    if (p && !need.some((x) => x.ask === p.ask) && enough(p)) return all();
    const text = checkMigration(f, memory(), session, once);
    if (text && enough(withNote({ soft: true, text, ask: ASK.migration(f) }))) return all();
  }
  return all();
}
export const gate = (hook, agent) => permission(hook, agent)?.text ?? null;

// What a change is told without being stopped: that nothing is decided yet, or that a question became a change. → the context, or ''.
export function advice(hook, agent) {
  const c = agent.call(hook), cwd = hook.cwd || process.cwd(), session = hook.session_id;
  const files = (c?.files || []).filter((f) => !exempt(f, cwd));
  if (c?.command !== undefined ? !changesProject(c.command) : !files.length) return '';
  const project = pinnedCwd(session, cwd, Date.now(), { write: false });
  let since = 0;
  try { since = taskStart(readRecords(projectHome(project).log), session); } catch {}
  const lines = readTurns((b) => agent.read(hook, b), 3, undefined, undefined, since);
  const text = checkDecision(c.command !== undefined ? { command: c.command } : files[0], lines, session, undefined, project);
  return text ? text + agent.note(SKILLS_DIR) : '';
}
// A task about to change a delicate file (routine.json risk: permissions, payments, migrations, deployment) is told before the change, once: its risk is named now and never decided at
// the end (docs/adr/0095, 0101). Not when the plan in its order already names one. → the advice, or ''.
export function delicateAdvice(hook, agent, stateFile = path.join(waymarkHome(), '.delicate.json')) {
  const c = agent.call(hook), cwd = hook.cwd || process.cwd();
  const files = c?.command !== undefined ? (changesProject(c.command) ? commandFiles(c.command, cwd) : []) : c?.files || [];
  const cfg = loadRisk(cwd), // the folder's own limits: read before anything that needs git
     hot = files.find((f) => !exempt(f, cwd) && !/\.(?:spec|test)\.|_spec\.rb$|_test\./.test(f) && isCritical(f, cfg));
  if (!hot) return '';
  const session = hook.session_id || 'unknown', project = pinnedCwd(session, cwd, Date.now(), { write: false });
  let since = 0;
  try { since = taskStart(readRecords(projectHome(project).log), session); } catch {}
  const level = Number(routeOf(hook, agent, since).level);
  if (!(level >= 1)) return '';
  const seen = readJson(stateFile, {}), key = `${session}:${since}`;
  if (seen[key]) return '';
  try { if (riskOf(orderRead(orderOfTurn(project, session)?.file || ''))) return ''; } catch {}
  for (const [k, at] of Object.entries(seen)) if (Date.now() - at > 7 * 86400000) delete seen[k];
  seen[key] = Date.now();
  try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(seen)); } catch { return ''; }
  return `Waymark: this L${level} is about to change ${path.basename(hot)}, a delicate file (permissions, payments, data or deployment). If it changes how it behaves, name it now in one line, "Riesgo: <what, for whom>", and have the plan judged (judgement: ${level === 3 ? 'two judges' : 'one judge'}); if it does not, go on. The change goes on.`;
}
// What the task still owes, told when the agent checks its work after changing code: the same reading the end of the turn makes (stop-hook.mjs owedNow), while there is still
// time to do it. A list already said is not said again, and three are the most a task hears. → the text, or ''.
export async function owedAdvice(hook, agent, stateFile = path.join(waymarkHome(), '.owed.json')) {
  const command = agent.call(hook)?.command;
  if (command === undefined || !(isCommit(command) || shellRuns(command).some((p) => p.gate || p.test || p.build))) return '';
  const { owedNow } = await import('./stop-hook.mjs');
  const owed = owedNow(hook, agent, command);
  if (!owed?.items.length) return '';
  const all = readJson(stateFile, {}), session = hook.session_id || 'unknown', st = all[session]?.since === owed.since ? all[session] : { since: owed.since, said: [] }, key = owed.items.map((x) => x.id).join();
  if (st.said.includes(key) || st.said.length >= 3) return '';
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 7 * 86400000) delete all[k];
  all[session] = { ...st, said: [...st.said, key], at: Date.now() };
  try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(all)); } catch { return ''; }
  return `Waymark: before its Cierre this L${owed.level} task still owes, besides what you are running now:\n${owed.items.map((x) => `- ${x.text}`).join('\n')}\nDo them in this turn, after your last change; what cannot be done is said with its reason ("Tests: no (<why>)", "Build: no (<why>)", "Ojos: no (<why>)").`;
}
// The third round of ego in a row with one action each: the agent is told once how to chain them (docs/adr/0087). Read only at such a round.
export function walkAdvice(hook, agent) {
  const now = agent.call(hook)?.command;
  if (now === undefined || !RUNS_EGO.test(now) || !singleRound(now)) return '';
  const rounds = currentTurn(readTurns((b) => agent.read(hook, b))).tools.map((t) => String(t.input?.command || '')).filter((c) => RUNS_EGO.test(c));
  if (rounds.at(-1) === now) rounds.pop(); // the transcript may hold this same call already
  const streak = rounds.length - 1 - rounds.findLastIndex((c) => !singleRound(c));
  return streak !== 2 ? '' : `Waymark: three rounds in a row with one action each; every one costs you a run and a reading. To see a whole site: await tour(page, { dir }), from the same file, visits every link and tab by itself. To do steps you can already name, chain them in one round, inside a frame too (targets by text or role): const { walk } = await import('file:///${SKILLS_DIR.replace(/\\/g, '/')}/browser-verify/scripts/walk.mjs'); await walk(page, [{ name, click: 'text=…' }, { name, at: [x, y] }, …], { dir }). Both wait by themselves, capture each step and print its new text; open the captures only for what must be seen, all in one response.`;
}
// A call set aside where nobody can answer it now: the agent cannot ask (Codex, Cursor…) or the user left it an errand (docs/adr/0095). Only this call waits; the work goes on.
const aside = (text) => `${text}\nOnly this call was set aside; nothing else stops. Write it down for the user as pending, with your recommendation, and go on with everything that does not depend on it.`;
const goesOn = (text) => `${text}\nThis is told, not stopped: the call runs. If the user has not asked for it, say it in your reply and how to undo it.`;
const SKILLS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Recordar by the hook (docs/adr/0015): the first edit of each project file in a task gets that file's `pack` (what
// earlier tasks did there) as context, so the routine never depends on the agent remembering it. Claude Code and Codex
// take it before the tool runs; OpenCode and Gemini CLI with the tool's result (their after-tool hook). The files
// handed over are kept per session and task (packed state), and the end-of-turn hook reads them for the testigo.
// The files a shell command names, resolved against the `cd` before them in the same command: arguments that are
// existing files and redirect targets (a new file too, when its folder exists). Heredoc bodies name nothing. → paths.
export function commandFiles(command, cwd = process.cwd()) {
  const out = new Set();
  for (const p of shellRuns(command)) {
    const dir = path.resolve(cwd, String(p.cd || '.').replace(/^["']|["']$/g, '').replace(/^\/([a-z])\//i, '$1:/'));
    const words = [...String(p.text).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    for (const w of words.slice(1)) {
      if (!w || /^-|^[<>&|]|=/.test(w)) continue;
      const abs = path.resolve(dir, w);
      try { if (fs.statSync(abs).isFile()) out.add(abs); } catch {}
    }
    for (const m of String(p.text).matchAll(/(?<![0-9&>=-])>{1,2}\s*(?:"([^"]*)"|'([^']*)'|([^\s"'&|;<>]+))/g)) {
      const abs = path.resolve(dir, m[1] ?? m[2] ?? m[3]);
      if (fs.existsSync(path.dirname(abs))) out.add(abs);
    }
  }
  // the files a script run from a heredoc or -e writes (python, node): their names are in its body, which the parts above blank
  for (const f of scriptWriteTargets(command)) { const abs = path.resolve(cwd, f); if (fs.existsSync(path.dirname(abs))) out.add(abs); }
  return [...out];
}

// Other repos a shell command works in: a `cd <dir>` before a part, or `git -C <dir>`; only folders inside a git repo
// other than the session's. → their folders.
export function commandRepos(command, cwd = process.cwd()) {
  const top = (dir) => { const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', timeout: 5000 }); return r.status === 0 ? norm(r.stdout.trim()) : null; };
  const dirs = new Set();
  for (const p of shellRuns(command)) {
    if (p.cd) dirs.add(path.resolve(cwd, String(p.cd).replace(/^["']|["']$/g, '').replace(/^\/([a-z])\//i, '$1:/')));
    const c = String(p.text).match(/\bgit\s+-C\s+(?:"([^"]+)"|'([^']+)'|(\S+))/);
    if (c) dirs.add(path.resolve(cwd, c[1] ?? c[2] ?? c[3]));
  }
  if (!dirs.size) return []; // the common command names no other folder: no git process to ask which repo this one is
  const own = top(cwd);
  return [...dirs].filter((d) => { try { if (!fs.statSync(d).isDirectory()) return false; } catch { return false; } const t = top(d); return t && t !== own; });
}

// The owner department of the task: the last dept-* skill invoked in the session (null: no transcript, or none invoked). The calls are read
// through the agent's own adapter (its rollout, chat or journal as the core's lines): a transcript that is not Claude Code's .jsonl holds no
// Skill call of its own, so reading it raw would find no department and the procedures would never be handed over there.
// The department the task is routed to comes first: the line "Waymark → L<n> · dept-X" of the turn, or a re-route by Skill call with args. A session
// that loaded dept-frontend and now routes a backend task by the line alone owns a backend task, not a frontend one. The line is not in the transcript
// for a second or two after it is written, so until it shows the last department the session invoked stands in (the next edit hands the right one).
// The task's route as the transcript shows it: the owner department and the declared level (null when none).
// The route is read back to the task's start (the same reach as the gate): a task whose routing line sits under megabytes of screenshots and tool output is not
// routed from a tail alone. `kept`: the route this task's state already holds, so a long transcript is read once per task, not once per edit.
function routeOf(hook, agent, since = 0, kept = null) {
  if (!hook.transcript_path) return { dept: null, level: null };
  try {
    const read = (s) => readTurns((b) => agent.read(hook, b), 1, 512 * 1024, undefined, s);
    let lines = read(0), turn = currentTurn(lines); // the tail first: a re-route inside the task shows there and wins over the route kept
    if (kept && (kept.level || kept.dept) && !routedLevel(turn.texts, turn.tools) && !routedDept(turn.texts, turn.tools) && !inheritedRoute(lines)) return { dept: kept.dept || null, level: kept.level || null };
    if (since && !routedLevel(turn.texts, turn.tools) && !routedDept(turn.texts, turn.tools)) { lines = read(since); turn = currentTurn(lines); } // not there: back to the task's start
    const inherited = inheritedRoute(lines); // a later prompt of the task keeps the route of the one before
    const level = routedLevel(turn.texts, turn.tools) || inherited?.level || null;
    const routed = routedDept(turn.texts, turn.tools) || inherited?.dept;
    if (routed) return { dept: routed, level };
    const calls = sessionTools(lines).filter((t) => t.name === 'Skill' && /^dept-/.test(String(t.input?.skill || '')));
    return { dept: ownerCall(calls.map((t) => String(t.input.skill))).at(-1) || null, level };
  } catch { return { dept: null, level: null }; }
}
const ownerDept = (hook, agent) => routeOf(hook, agent).dept;

// Procedures by the hook (docs/adr/0027): at the task's first change the owner department's procedures.md goes in as
// context, once per task and department, so the agent spends no response reading it. The delivery is kept with the packed
// state and the procedure testigo counts it as read; with no hook before the tool the agent reads the file as before.
const procedureText = (dept) => { try { return fs.readFileSync(path.join(SKILLS_DIR, dept, 'procedures.md'), 'utf8'); } catch { return null; } };
// The department a call loads: a Skill call (`dept-x`, or `waymark:dept-x` as a plugin), or a read of its SKILL.md by a read tool or a shell
// command (the agents that load a skill by reading it). → 'dept-x' or null.
const DEPT_SKILL = /(?:^|[\\/])(dept-[a-z-]+)[\\/]SKILL\.md\b/i;
export function deptLoaded(c) {
  if (!c) return null;
  if (c.skill !== undefined) return String(c.skill).match(/^(?:[\w-]+:)?(dept-[a-z-]+)$/)?.[1] || null;
  for (const r of c.reads || []) { const m = String(r).match(DEPT_SKILL); if (m) return m[1]; }
  if (c.command !== undefined && !changesProject(c.command)) return String(c.command).match(DEPT_SKILL)?.[1] || null;
  return null;
}

// The procedures of a department loaded after the task's first change (the Stop asked for it), once per task: no edit may follow to carry
// them, so they go in at the load, kept as late (the testigo records it, never blocks on it). Before any change nothing goes in here: the
// first edit hands them, and a turn that changes nothing is handed nothing.
function handOnLoad(dept, session, since, file) {
  const all = readPacked(file), st = all[session]?.since === since ? all[session] : null;
  if (!st) return null; // no change happened in this task yet: the first one hands them (a change by shell that named no file leaves a state with no files)
  const procsDone = procDelivered(session, since, file);
  const text = procsDone.has(dept) ? null : procedureText(dept);
  if (!text) return null;
  all[session] = { ...st, at: Date.now(), procs: [...procsDone, dept], kept: [...new Set([...(st.kept || []), dept])], late: [...(st.late || []), dept], deliveries: [...(st.deliveries || []), { dept, by: 'load', late: true, at: Date.now() }].slice(-8) };
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all)); } catch { return null; }
  return fitted([{ dept, text, file: path.join(SKILLS_DIR, dept, 'procedures.md').replace(/\\/g, '/') }], openTurn(process.cwd(), session)?.prompt || '');
}

// The plan is written in the task's work order before the first change, and the hook shows it to the user (docs/adr/0099): the long text an agent writes between two calls may reach
// neither the user nor the transcript (the 5.6 models leave a one-line summary of it). Said when the department loads, and again at the first change of a task that has none.
const planForm = (level, t) => (Number(level) >= 2
  ? `# ${t} · <title>\n\n**Lo que se pide:** <…>\n\n**Objetivo:** <…>\n\n**No cambia:** <…>\n\n**Riesgo:** <data, security, a contract others use, concurrency, deploy, payments or untested behavior: which, for whom | ninguno ← why>\n\n**Tareas**\n- [ ] **${t}.1 · <title>**\n  - Dónde: <files>\n  - Listo cuando: <what can be checked>\n- [ ] **${t}.2 · <title>**\n  - …`
  : `# ${t} · <title>\n\n**Objetivo:** <…>\n\n- Qué se hace: <…>\n- Dónde: <files>\n- Listo cuando: <what can be checked>\n- Riesgo: <only if there is one: which, for whom>`);
// The order this turn's task writes in, and whether it has its plan. → { file, t, planned } or null
function orderOfTurn(cwd, session) {
  const home = projectHome(cwd);
  if (!home.dir || home.legacy) return null;
  const ids = handedIds(cwd, session), o = openTurn(cwd, session), id = o?.goesOn && o.followUp ? o.followUp : ids.next, file = orderFile(home.dir, id), t = String(id).match(/T\d+/)?.[0];
  return file && { file: file.replace(/\\/g, '/'), t, planned: !!o?.goesOn || hasPlan(orderRead(file), t) };
}
const orderRead = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const hasPlan = (text, t) => { const p = readPlan(text, Number(String(t).slice(1))); return !!(p.goal || p.subtasks.length); };
// The short path (docs/adr/0104): what a small change needs is three or four responses; everything else it used to do is the hook's, or is asked for.
const shortPath = (o) => `Waymark: the short path of an L1, about four responses. 1) Read the change and its test together. 2) In one same response: the plan in ${o.file} (a new file), and the test with its run: it fails. 3) The change, then the affected tests and the gate. 4) The Cierre. The hook makes the memory and hands procedures.md with your first change: open neither. No other Waymark command, no browser unless asked, no window but for the user's decision. In the user's language:\n${planForm(1, o.t)}`;
const planAhead = (level, o) => Number(level) === 1 ? shortPath(o) : `Waymark: the plan comes before the work. Once you have read the code, write it in ${o.file} with your edit tool, before the first change and in the same response if you can; the hook shows it to the user (the text you write between calls may not reach them). In the user's language:\n${planForm(level, o.t)}`;
const planMissing = (level, file, t) => `Waymark: you began to change files and this task has no plan yet, so the user has seen none. Put it now in ${file} (the hook opened it with the ask: read it, then write it whole); the change goes on:\n${planForm(level, t)}`;
// The plan the agent is writing in an order, for the user. → the text or ''
function planShown(hook, agent, after) {
  const wd = hook.cwd || process.cwd(), f = (agent.call(hook)?.files || []).map((x) => path.resolve(wd, x)).find((x) => /[\\/]\.waymark[\\/]orders[\\/][^\\/]+\.md$/.test(x));
  if (!f) return '';
  const text = String(after ? orderRead(f) : hook.tool_input?.content || ''), t = path.basename(f).match(/T\d+/)?.[0];
  return t && hasPlan(text, t) ? `Waymark · plan de ${t}\n${text.replace(/^#+[ \t]*T\d+[ \t]*·[ \t]*/, '').replace(/\*\*/g, '').trim().slice(0, 3500)}` : '';
}

// The last real step of the task, kept as it happens (docs/adr/0109): a change with its line, or a check. Only for a task with its work order; a read is no step.
// Near the usage limit the agent is told, once, to finish the subtask in hand. → what it is told, or ''
const NEAR_LIMIT = 90;
function keepStep(hook, agent) {
  const c = agent.call(hook);
  if (!c || (!c.files?.length && c.command === undefined)) return '';
  const runs = c.command === undefined ? [] : shellRuns(c.command), check = runs.some((p) => p.test || p.gate || p.build), changes = c.command !== undefined && changesProject(c.command);
  if (c.command !== undefined && !check && !changes) return '';
  const wd = hook.cwd || process.cwd(), cwd = pinnedCwd(hook.session_id, wd, Date.now(), { write: false }), home = projectHome(cwd), o = home.dir && !home.legacy ? openTurn(cwd, hook.session_id) : null;
  if (!o || o.choices) return '';
  const id = o.goesOn && o.followUp ? o.followUp : o.next, order = orderFile(home.dir, id);
  if (!order || !fs.existsSync(order)) return '';
  const i = hook.tool_input || {}, root = `${norm(home.root)}/`, files = (c.files || (changes ? commandFiles(c.command, wd) : [])).map((f) => path.resolve(wd, f)).filter((f) => norm(f).startsWith(root) && !/\/\.waymark\//.test(norm(f)))
    .map((f) => { const line = lineOf(f, i.old_string || i.edits?.[0]?.old_string || ''); return { file: path.relative(home.root, f).replace(/\\/g, '/'), ...(line ? { line } : {}) }; });
  if (!files.length && !check && c.files) return '';
  let warned, told = '';
  if (agent.name === 'claude') try { const q = readQuota().latest, five = q?.five; if (five?.pct >= NEAR_LIMIT && five.resetsAt * 1000 > Date.now() && Date.now() - q.at < 1800000 && readStep(home.dir, id)?.warned !== five.resetsAt) { warned = five.resetsAt; told = `Waymark: the usage window is at ${Math.round(five.pct)} %. Finish the subtask in hand with its test and mark it in the order; do not open another${onErrand(hook.session_id) ? ' until the delivery says what is done up to here' : ' before saying it to the user'}. If the session is cut, "continúa" goes on from this exact point, here or in another agent.`; } } catch {}
  noteStep(home.dir, id, { agent: agent.name, session: hook.session_id, files, ...(changes && !c.files && !check ? { command: c.command } : {}), ...(check ? { check: c.command } : {}), ...(warned ? { warned } : {}) });
  return told;
}
// The user chose which of the cut tasks goes on, in the window: the turn takes its number and the agent its exact point.
function chosenCut(hook, agent) {
  const cwd = pinnedCwd(hook.session_id, hook.cwd || process.cwd(), Date.now(), { write: false }), o = openTurn(cwd, hook.session_id);
  if (!o?.choices?.length) return '';
  const said = decisionsIn(agent.read(hook)).map((d) => String(d.chosen || '').match(/\bT(\d+)/)?.[1]).filter(Boolean).pop(), id = said && o.choices.find((x) => x.endsWith(` · T${said}`));
  if (!id) return '';
  const home = projectHome(cwd), order = openPlans(home.dir).find((x) => x.id === id), ids = taskIds(cwd), again = ids.known.has(id);
  if (!order || !markOpen(cwd, hook.session_id, o.prompt, new Date(), agent.name, again ? ids.follow(id) : null, o.transcript || null, { quick: readRecords(home.log), next: again ? ids.next : id, goesOn: true })) return '';
  return `Waymark: the user chose ${id}. Its number is this task's${again ? ` (close it as ${ids.follow(id)})` : ''}; its order is ${order.file.replace(/\\/g, '/')}. ${GOES_ON}\n${exactPoint(home, order, readRecords(home.log))}`;
}

// What a hook hands over reaches the model whole only under 10,000 characters: over it, Claude Code keeps it in a file and shows the first 2 KB (68 of 371 deliveries
// in 30 days, docs/adr/0102). So the procedures give way: the sections nearest to the ask go in whole and the others are named with their lines.
export const CONTEXT_CAP = 9600;
export function fitted(parts, words = '', cap = CONTEXT_CAP) {
  const at = parts.findIndex((p) => p?.dept), p = parts[at];
  const join = (procs) => parts.map((x, i) => (i === at ? procs : x)).filter(Boolean).join('\n\n');
  if (!p) return join('');
  const whole = join(`Waymark procedures of ${p.dept} (${p.dept}/procedures.md, handed over by the hook: it counts as read, no need to open the file):\n${p.text}`);
  if (whole.length <= cap) return whole;
  const lines = p.text.replace(/\n$/, '').split('\n'), starts = lines.flatMap((l, i) => (/^###? /.test(l) ? [i] : []));
  const secs = starts.map((s, k) => { const to = k + 1 < starts.length ? starts[k + 1] : lines.length, text = lines.slice(s, to).join('\n').trimEnd(); return { name: lines[s].replace(/^#+\s*/, ''), from: s + 1, to, text }; });
  const wanted = new Set((String(words).toLowerCase().match(/[\p{L}\p{N}]{4,}|\d+/gu) || []).map((w) => w.slice(0, 6)));
  const near = (s) => { const has = (t) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]{4,}|\d+/gu) || []).map((w) => w.slice(0, 6)).filter((w) => wanted.has(w))).size; return has(s.name) * 5 + has(s.text); };
  const row = (s) => `- ${s.name} · lines ${s.from}-${s.to}`, open = `Waymark procedures of ${p.dept}, handed over by the hook: the sections nearest to this task. The others are in ${p.file}, at these lines; read the one your task needs before you change its files:`;
  let room = cap - join(open).length - secs.reduce((a, s) => a + row(s).length + 1, 0) - 2;
  const fits = new Set();
  for (const s of [...secs].sort((a, b) => near(b) - near(a) || a.from - b.from)) if (s.text.length + 1 <= room) { fits.add(s); room -= s.text.length + 1; }
  return join([open, ...secs.filter((s) => !fits.has(s)).map(row), ...secs.filter((s) => fits.has(s)).map((s) => s.text)].join('\n'));
}
export async function packContext(hook, agent, file = PACKED(), taken = 0) {
  const c0 = agent.call(hook), cwd = hook.cwd || process.cwd();
  const loaded = deptLoaded(c0);
  if (loaded) {
    const h = projectHome(cwd);
    let recs = [];
    if (h.dir && !h.legacy) try { recs = readRecords(h.log); } catch {}
    const session = hook.session_id || 'unknown', since = taskStart(recs, session), begun = readPacked(file)[session]?.since === since;
    if (begun) return h.dir && !h.legacy ? handOnLoad(loaded, session, since, file) : null;
    const said = String(hook.tool_input?.args || '').match(/\b(?:Q|L([0-3]))\b/), level = Number(said ? said[1] : routeOf(hook, agent, since).level) || 0; // the call says it ("L2"): its message may not be on disk yet
    if (level < 1) return null;
    const o = orderOfTurn(cwd, session);
    return o && !o.planned ? planAhead(level, o) : null;
  }
  // a shell command that changes files: the files it names (what it will change is known only after it runs)
  // a shell change names the files it can (a script, a variable, a new folder may name none): the procedures go in all the same, before it runs
  const c = c0?.command !== undefined ? (changesProject(c0.command) ? { files: commandFiles(c0.command, cwd), shell: true } : null) : c0;
  const home = projectHome(cwd);
  if (!home.dir || home.legacy) return null; // a project with Waymark's memory
  // Each file's own repo: the session's project, or another repo it edits (a front's session fixing the API). Not
  // Waymark's or engram's memory, and not a folder that is no repo (scratch, temp).
  const root = norm(home.root);
  const repoOf = (abs) => {
    if (norm(abs).startsWith(`${root}/`)) return home.root;
    const h = projectHome(path.dirname(abs));
    return h.dir && !h.legacy && (fs.existsSync(path.join(h.root, '.git')) || fs.existsSync(h.memory)) ? h.root : null;
  };
  const files = (c?.files || []).map((f) => path.resolve(cwd, f)).filter((p) => !/\/\.(waymark|engram)\//.test(norm(p)) && repoOf(p));
  if (!files.length && !c?.shell) return null;
  let records = [];
  try { records = readRecords(home.log); } catch {}
  const session = hook.session_id || 'unknown', since = taskStart(records, session);
  if (!fs.existsSync(home.memory) && Number(routeOf(hook, agent, since).level) >= 1) try { const { bornMemory } = await import('./lib/bootstrap.mjs'); await bornMemory(home, ensureLocal); } catch (e) { logHookError('tool-hook memory', e); }
  const done = packedFiles(session, since, file), fresh = files.filter((f) => !done.has(norm(f)));
  const state = readPacked(file)[session], route = routeOf(hook, agent, since, state?.since === since ? state.route : null), dept = route.dept, procsDone = procDelivered(session, since, file);
  const procText = dept && !procsDone.has(dept) ? procedureText(dept) : null;
  // a change by shell that names no file and has no owner to hand yet still leaves the task's state, so a department that loads after it is handed its procedures at the load
  if (!fresh.length && !procText && !(c?.shell && !packedAny(session, since, file))) return null;
  const { pack } = await import('./pack.mjs');
  const byRepo = new Map();
  for (const f of fresh) { const r = repoOf(f); byRepo.set(r, [...(byRepo.get(r) || []), f]); }
  const text = fresh.length ? [...byRepo].map(([r, list]) => pack(r, list)).join('\n') : '';
  const all = readPacked(file);
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 7 * 86400000) delete all[k];
  const prev = all[session]?.since === since ? all[session] : null; // what this task's state already holds
  // with the first change of a task: L1 gets its short flow, L2+ the whole list, once while the conversation holds it (an L2 with screens has all that one without asks for)
  const starts = fresh.length && !done.size && Number(route.level) >= 1, flow = `${route.level}${fresh.some((f) => UI_FILE.test(f)) ? 'u' : ''}`, flows = all[session]?.flows || [];
  const owed = !starts ? '' : flows.includes(flow) || flows.includes(`${flow}u`) ? sameClose(route.level) : owedAtClose(fresh, Number(route.level));
  all[session] = { since, at: Date.now(), flows: [...new Set([...flows, ...(starts ? [flow] : [])])], files: [...done, ...fresh.map(norm)], procs: [...procsDone, ...(procText ? [dept] : [])], ...(route.level || route.dept ? { route } : {}), late: prev?.late || [],
    kept: [...new Set([...(all[session]?.kept || []), ...(procText ? [dept] : [])])], first: prev?.first || { dept: route.dept || null, at: Date.now() }, deliveries: [...(prev?.deliveries || []), ...(procText ? [{ dept, by: 'edit', at: Date.now() }] : [])].slice(-8) }; // the route at the first change and each delivery (docs/adr/0065)
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all)); } catch { return null; }
  const memory = fresh.length ? `Waymark memory for the file${fresh.length > 1 ? 's' : ''} you are changing (the project memory, handed over by the hook; earlier tasks there, newest first):\n${text}` : '';
  const procs = procText ? { dept, text: procText, file: path.join(SKILLS_DIR, dept, 'procedures.md').replace(/\\/g, '/') } : '';
  let noPlan = '';
  // an L1 writes its order in the same response as the change, a new file nobody opens before; the one it goes on with is already there
  const goesOn = Number(route.level) === 1 && (() => { const f = orderFile(home.dir, openTurn(cwd, session)?.followUp || ''); return !!f && fs.existsSync(f); })();
  if (fresh.length && !prev && (Number(route.level) >= 2 || goesOn)) try { const { openOrder } = await import('./stop-hook.mjs'), o = openOrder(hook, agent, fresh), p = o && readPlan(o.text, Number(path.basename(o.file).match(/T(\d+)/)[1])); if (p && !goesOn && !p.goal && !p.subtasks.length) noPlan = planMissing(route.level, o.file.replace(/\\/g, '/'), p.id); } catch (e) { logHookError('tool-hook order', e); } // the task's work order opens with its plan (docs/adr/0100)
  // the first change of a task whose owner nobody loaded: said now, while the procedures can still guide it
  const noDept = !dept && !prev && Number(route.level) >= 1 ? 'Waymark: no department was loaded for this task: load the owner dept-* skill now (its procedures are handed over with it); the change goes on.' : '';
  // the project's card (docs/adr/0096): the first code change of a project nobody prepared, or whose manifest is another since. Files only, no process.
  let card = '';
  if (fresh.some((f) => !/\.(?:md|mdx|txt|json|ya?ml)$/i.test(f)) && !done.size && Number(route.level) >= 2) try { // an L1 runs the test of what it changed; the project is prepared by its first larger task
    const state = prepareState(home.root, fs.readFileSync(home.memory, 'utf8'));
    if (state !== 'ok') card = `Waymark: ${state === 'missing' ? 'this project has no verified commands yet' : 'the manifest or the lockfile changed since this project was prepared'}: run ${WAYMARK_CMD} prepare once, in the background if its suite or its build is long. It finds the typecheck, lint, tests and build of the version it uses, runs each once, and writes in memory.md what works, how long it takes and what already fails; no later task finds it out again. A proof this project cannot give has its equivalent (waymark/stacks/generic.md → Legacy repos).`;
  } catch {}
  return fitted([noPlan, memory, procs, noDept, card, owed], `${openTurn(cwd, session)?.prompt || ''} ${files.map((f) => path.basename(f)).join(' ')}`, CONTEXT_CAP - taken) || null;
}

// What the close of an L2+ task asks, handed once with the first change (the level is the agent's to declare, so not earlier): the Cierre is then written last and
// no turn is spent on a list the hook already knew. A styles or template file adds the look at the screen.
const UI_FILE = /\.(?:html?|css|scss|sass|less|vue|svelte|jsx|tsx)$|\.component\./i;
// The way of working of each level (docs/adr/0071), handed with the first change: L1 is one task with its related tests; L2 and L3 are a parent task whose subtasks
// (T<n>.1, T<n>.2) run one at a time, each with its specs seen red in one run before its code; the whole suite only at the end of an L3 or when something shared changed; the commits are
// suggested by function and made on the user's yes, never a push or a pull request.
const COMMITS_L1 = 'End with "Commits sugeridos:" in the Cierre, with no window: one "- <type(scope): message> — <files>" line per finished function (Conventional Commits, with its tests and its documentation, every changed file in one), and ask in the last line whether you make them; on the user\'s "sí" you do, each with the trailer "Waymark-Task: <task ID>" next to Co-Authored-By. Never stage secrets or files you did not change, and never push nor open a pull request (the user does).';
const COMMITS = 'End with "Commits sugeridos:" in the Cierre: one "- <type(scope): message> — <files>" line per finished function (Conventional Commits, one commit per function, with its tests and its documentation in that same commit, what was added in the middle in its own, every changed file in one), and ask the user in the choice window which to make; you make only the accepted ones, each with the trailer "Waymark-Task: <task ID>" next to Co-Authored-By, never stage secrets or files you did not change, and never push nor open a pull request (the user does).';
const FEW = 'Each response reads the whole context again, so few and full ones: read together what you need (of a long file its map first, `W map <file>`, then the lines you need), make the edits of a task in one response, as small edits, never by rewriting a file or with a long script in the shell, and write no text between calls: it may not reach the user. The plan goes in the work order; the decisions and the finished subtasks, in the Cierre.';
const flowText = (level) => (Number(level) === 1
  ? `At L1 the close asks for: one task, no subtasks; write the test first; in one command or two, see it fail, make the change, see it pass. At the end the affected tests (the ones of what changed and of what uses it: \`W affected\` names them), never the whole suite, and the gate of the touched files. ${FEW} ${COMMITS_L1}`
  : `Way of working at L${level}: this is a parent task. Write the plan before the first change in the task's work order (waymark/templates/plan.template.md): the parent task, then a box a line for each subtask, "- [ ] **T<n>.1 · <title>**" (T<n> is this task's number), and build them one at a time; each one done is said "- [x] **T<n>.1 · <title>** — <proof>", and the Cierre repeats that same list. ${FEW} Do not explore again what the plan's *Encontrado* holds. Each task: RED, its specs written together and run once (only the related tests, in the foreground); GREEN, its code and the same run; REFACTOR only if there is something to clean. The whole suite runs ${Number(level) === 3 ? 'at the end, once, because a change may have hurt a feature it did not touch (L3)' : 'only when something shared changed (configuration, dependencies, the schema, permissions, a piece used in many places); else the affected tests, which `W affected` names'}, in one command per repository with the typecheck and the build. The points the judgement left are answered in the Cierre, one a line: "- ✔ **J1** · <point> — <evidence>". ${COMMITS}`);
const sameClose = (level) => `Waymark: the way of working and what the close asks for are the same as the earlier L${level} of this session, handed over above: ${Number(level) === 1 ? 'the related tests first, the gate of the touched files,' : 'the plan in its work order before the first change, each subtask with its tests seen red, the gate after the last change,'} the commits suggested by function, and the Cierre last.`;
export function owedAtClose(files, level = 2) {
  if (Number(level) <= 1) return flowText(1);
  const flow = flowText(level);
  const items = ['the project gate after your last change (typecheck, lint of the touched files; the full gate and the build once, at the very end)', 'a spec next to the code you change, run before the code it tests',
    'code-review once, only for a risk you can name (the plan\'s "Riesgo:" line, or a delicate path), when the whole task is complete, in the foreground (a background run defers the turn), with the points J1 … to answer; after its fixes, look again only at what they changed and what uses it; with no risk its tests prove it', 'every decision said: "Decidí: <what> ← <why>"', ...(files.some((f) => UI_FILE.test(f)) ? ['eyes: look at what you built in the browser (ego first; without it your own browser panel, then the project\'s Playwright, then `W look`), one line per element of a screenshot, in one pass at the end: one script that measures every element and tries the operation; a look before that only for a doubt that stops you. With ego, ONE space for the whole task, closed by you when it is complete; the session is the user\'s: never type credentials, and if a page asks for a login stop and tell them'] : []), 'the Cierre with the same list of tasks, each box with its proof'];
  return `At L2 and above the close also asks for: ${items.join(' · ')}. Order: the code and its spec (run in the foreground), then, if it is due, code-review (apply the findings with a clear fix, list every one to the user as "Decidí: <applied | left> <file:line> ← <why>", and ask only the ones that are theirs, before the Cierre), then the final gate, the build of every repo you changed${files.some((f) => UI_FILE.test(f)) ? ' and the eyes on the final code' : ''}, and write the one Cierre last, only when all of it is done (a Cierre is never "parcial"; what the user finds later is a follow-up T<n>b). A step only the user can do (restart the API after a change it must load, sign in to the ego tab) is asked and waited for in the same turn, with no Cierre; a migration is asked in the choice window and on a yes you run it. A user message that arrives mid-task is answered in one line and the work goes on, with what it adds in its place (a line more in a subtask that is left, or a box of its own marked "(añadido)"): it is not the end.\n${flow}`;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const agent = agentFrom();
  let input = '', done = false, trailerAdvice = '', softAdvice = '';
  const run = async () => {
    if (done) return;
    done = true;
    try {
      const hook = parseHook(input, agent);
      if (!hook) return; // Claude Code's hook run by Cursor: Cursor's own hook does the work
      tagLatency(hook, hook.cwd);
      const after = /^(PostToolUse|AfterTool)$/.test(hook.hook_event_name || '');
      if (hook.waymark_probe) { process.stdout.write(PROBE_OK); return; } // waymark.mjs check: this hook runs from where it is registered
      // a session with no status line (the desktop app): what it spent so far, so a rise read mid-turn is split with it
      if (agent.name === 'claude') try { recordSpend(hook.session_id, hook.transcript_path); } catch (e) { logHookError('tool-hook spend', e); }
      // the first file of .waymark/ is about to be written: the folder goes out of git before it exists (docs/adr/0098). An agent whose hook runs after gets it right after the write
      try {
        const c0 = agent.call(hook), wd = hook.cwd || process.cwd();
        if ((c0?.files || []).some((f) => /[\\/]\.waymark[\\/]/.test(path.resolve(wd, f))) || /\.waymark[\\/]/.test(c0?.command || '')) { const h = projectHome(wd); if (h.dir && !h.legacy && !fs.existsSync(path.join(h.dir, 'README.md')) && !norm(h.dir).startsWith(norm(waymarkHome()))) ensureLocal(h); }
      } catch (e) { logHookError('tool-hook local', e); }
      if (!after && hook.tool_name === 'AskUserQuestion') { if (onErrand(hook.session_id)) { countWindow(hook.session_id); answer(agent, agent.out.deny(NO_WINDOW)); } return; }
      if (!after) {
        const asked = permission(hook, agent);
        // a shell change in another repo: its snapshot before the command runs, so the close sees what it changed there; also when a yes is what will run it
        const c = agent.call(hook);
        if ((!asked || agent.asks) && c?.command !== undefined && changesProject(c.command)) for (const d of commandRepos(c.command, hook.cwd || process.cwd())) addRepoSnapshot(hook.session_id, d);
        const waits = asked && agent.asks && !onErrand(hook.session_id);
        if (waits) { for (const g of asked.grants) keepAsk(hook.session_id, hook.tool_use_id, g, agent.sidechain?.(hook)); answer(agent, agent.out.ask(asked.ask)); return; }
        if (asked && !asked.soft) { answer(agent, agent.out.deny(aside(asked.text))); return; }
        if (asked) softAdvice = goesOn(asked.text);
        // a commit whose message lacks the task's trailer, or names an ID never offered, is told how to write it; the commit itself goes through (ADR 0067)
        try { const c0 = agent.call(hook); if (c0?.command !== undefined && agent.preContext) { const project = pinnedCwd(hook.session_id, hook.cwd || process.cwd(), Date.now(), { write: false }); trailerAdvice = checkTrailer(c0.command, project, hook.session_id) || missingTrailer(c0.command, hook.session_id, project) || ''; trailerAdvice = trailerAdvice.replace(/ Sent again without it, the commit goes through./, ''); } } catch (e) { logHookError('tool-hook trailer', e); }
      }
      if (after || agent.preContext) {
        // the per-prompt reminder an agent kept for the turn's first tool result (Cursor), then the pack
        let told = '';
        let cut = '';
        if (!after || !agent.preContext) try { cut = chosenCut(hook, agent); } catch (e) { logHookError('tool-hook chosen', e); }
        try { told = advice(hook, agent); } catch (e) { logHookError('tool-hook advice', e); }
        if (cut) told = [cut, told].filter(Boolean).join('\n\n');
        let chain = '';
        if (!after) try { chain = walkAdvice(hook, agent); } catch (e) { logHookError('tool-hook walk', e); }
        let named = '';
        if (!after || !agent.preContext) try { named = checkNames(agent.call(hook), hook, undefined, after) || ''; named = [named, checkSource(agent.call(hook), hook, () => agent.read(hook, SOURCE_TAIL), after)].filter(Boolean).join('\n\n'); } catch (e) { logHookError('tool-hook names', e); }
        let delicate = '', owed = '', deps = '';
        try { deps = depsAdvice(hook, agent); } catch (e) { logHookError('tool-hook deps', e); }
        try { delicate = delicateAdvice(hook, agent); } catch (e) { logHookError('tool-hook delicate', e); }
        try { owed = await owedAdvice(hook, agent); } catch (e) { logHookError('tool-hook owed', e); }
        const first = [after ? agent.takePrompt?.(hook) : '', told, deps, delicate, chain, named, softAdvice, trailerAdvice, owed].filter(Boolean).join('\n\n');
        const pack = await packContext(hook, agent, undefined, first.length + 2);
        let near = '';
        if (!after || !agent.preContext) try { near = keepStep(hook, agent); } catch (e) { logHookError('tool-hook step', e); } // once the order of the task exists
        const text = [first, near, pack].filter(Boolean).join('\n\n');
        let shown = '';
        try { shown = planShown(hook, agent, after); } catch (e) { logHookError('tool-hook plan', e); }
        if (text || shown) { answer(agent, { ...(text ? agent.out.context(after ? 'PostToolUse' : 'PreToolUse', text) : {}), ...(shown ? agent.out.notice(shown) : {}) }); return; }
      }
      if (agent.out.pass) answer(agent, agent.out.pass(hook.hook_event_name));
    } catch (e) { logHookError('tool-hook', e); }
  };
  readStdin((text) => { input = text; run(); });
}
