#!/usr/bin/env node
// Waymark · end-of-turn record and evaluation, the last link of the chain. Registered by install-hooks.mjs as an
// end-of-turn hook (Claude Code: Stop; another agent: same script with `--agent <name>`, docs/adr/0008).
// Runs locally (0 model tokens unless it blocks). Supply chain of the agent's work (docs/adr/0001–0005):
// - What can be observed is COMPUTED from the transcript and git, never declared by the agent (memory, procedure,
//   gates after the last change with time and failure, tests, browser, code-review, docs, branches, time, tokens).
// - The agent writes only `## Cierre · <task ID>`: Resultado · Evidencia · Aprendido. The decision is the user's
//   answer in the choice window, recorded as is with its position (before / after the task's first change).
// - What blocks (once, decision "block") and what is only recorded and scored is defined in ONE place: the catalog of
//   testigos waymark/routine.json (docs/adr/0006, 0012). Each testigo has its claim, the levels and the condition where it
//   applies; this file judges it by executing (tool calls, git, a re-run through testigos.mjs), never by reading prose.
//   The instructions block quotes each block claim (tests check it).
// - Then the record is written with an automatic evaluation (routine ✔/✘, score, tokens, estimated quota): as a git
//   note on the task's commit with a chained stub in <project>/.waymark/provenance.jsonl, or whole in that file when
//   the task has no commit (docs/adr/0007, 0012). The hook writes the task's Work in progress line from the Cierre's
//   Aprendido (≤200 characters), regenerates tasks.md, and the user sees a one-line summary (systemMessage, 0 model
//   tokens). The record names the agent that did the work.
// - A turn routed Q (analysis only, no change) in a project with memory gets a short record {kind: "Q"} with no task ID:
//   it leaves a trace without taking a T<n>, with what it answered and the skills it ran (tasks.md lists the last five).
//   A turn that launched an agent or skill in the background is recorded when its notification ends it.
// It never blocks twice in a row (stop_hook_active). Remove it from the agent's settings to disable it.
import fs from 'node:fs';
import { readStdin } from './lib/stdin.mjs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { git, topOf, addedPaths } from './lib/git.mjs';
import { CIERRE, sessionStart, unclosedDeferral, taskNotifications, taskLevel, contextSpan, externalStop, modelsOf, pendingBackground, subagentUsage, withSubagents, currentTurn, routedLevel, ownerCall, routedDept, inheritedRoute, openTaskRoute, caminoSaid, decidedIn, readTurns, isPrompt, closingQuestions, promptText, asksIn, imagesIn, sessionTools, readSomething, turnUsage, turnLinks, costByCall, sessionState, plainRoute } from './transcript.mjs';
import { forCommit } from './lib/unversioned.mjs';
import { appNotice } from './provenance/title.mjs';
import { estimate, appendPair } from './calibrate.mjs';
import { takePrecedent, keepPrecedent, usedOf } from './precedent.mjs';
import { measure, clearStart, recordSpend, watched } from './statusline.mjs';
import { agentFrom, parseHook, answer } from './agents/index.mjs';
import { SIGN_IN_GAP, RUNS_EGO, readsEgoSkill, eyesProvider, hasPanel, asksEyes, eyesDue, observeEyes, memoryHosts, eyesGaps, eyesDir, referenceGaps, requestRefs } from './eyes.mjs';
import { projectKind } from './report.mjs';
import { FILE_WRITES, namedInScript, changesProject, outsideProject, mutatesFiles, shellTargets, slash, shellSkeleton, shellRuns, splitAtChange, copyPaths, inCopy as inCopyCmd, apart as apartCmd, OWN_SUITE, WAYMARK_SUITE, TEST_SCRIPT } from './runs.mjs';
import { base as idBase } from './provenance/ids.mjs';
import { markOpen, handedIds, pinnedCwd, taskBlocks, noteTaskBlock, pendingSteps, ID, RECORD_V2, v2Fields, pedidoItems, unanswered, pedidoAnswers, askedGaps, optionsLint, windowCheck, pinnedRules, taskIds, validId, taskLines, taskStart, taskFiles, decisionsIn, appendRecord, openTurn, turnInputs, commitsFor, saveSnapshot, projectHome, refreshTasks, ensureLocal, closeOpen, readRecords, maskSecrets, recordedDecisions, deepMask, verifyChain, anchorsFor, readNotes, writeTaskLine, writeRelay, readTaskRecords, gitNote, aprendidoOf, turnChanged, markPaused, clearTaskStart, taskStartMark, logHookError, gitError, PROBE_OK } from './provenance.mjs';
import { subtasksOf, commitsSuggested, outsideCommits, subagentsRule } from './lib/flow.mjs';
export { subtasksOf, commitsSuggested };
import { rerunGate, secretSources, secretHits, buildNone, testsBroken } from './testigos.mjs';
import { stackOf, syncIdentity, copyInstall, relatedRun } from './stack.mjs';
import { closeCopies } from './copy.mjs';
import { spokenHosts } from './lib/browse.mjs';
import { legacyStack } from './runtime.mjs';
import { pushNotes, noteLateCommits, shouldPushNotes, unpushedNotes, defaultRemote } from './notes.mjs';
import { startPushNotes, pushPref } from './notes-remote.mjs';
import { saveLearned, saveQuestion, engramInput } from './engram.mjs';
import { softCapLine } from './rule0-hook.mjs';
import { noteGrowth } from './lib/growth.mjs';
import { pointsOf } from './lib/ask.mjs';
import { noDeps } from './lib/declared.mjs';
import { packedFiles, packedAny, procDelivered, procLate, procHistory } from './lib/packed.mjs';
import { tagLatency } from './lib/latency.mjs';
import { commitSignatures } from './verify.mjs';
import { deniedSince } from './lib/denied.mjs';
import { detectGuarded, guardedLine } from './lib/guard.mjs';
import { expireGrants } from './lib/grants.mjs';
import { loadKnownValues } from './lib/known.mjs';
import { learn } from './learn.mjs';
import { healthNote } from './lib/health.mjs';
import { norm, real, exemptPath, repoOf as nearestRepo, nameIn, repoNamedIn, confirmedRepos, waymarkHome, WAYMARK_CMD } from './lib/paths.mjs';
import { loadRisk, reviewRisk, raisedBy, editedLines } from './lib/risk.mjs';
import { PLAN_FILE, judgementOf, judgementDue, judgementGaps } from './lib/plan.mjs';
import { depRow, depsOfTask, isManifest, pendingOf } from './lib/deps.mjs';
import { startLook } from './deps.mjs';
import { askDue, asked, askText, refreshPatternsDue, setMode, shareAnswered, startPatterns, takeNews } from './share.mjs';
import { deliveryDue, deliveryFile, deliveryGaps, finishDelivery, readErrand } from './lib/errand.mjs';
import { canon, writeOrder, joinOrder, adoptPlans, orderFile, sharePref, setShare, shareAnswer } from './lib/order.mjs';
import { closeNotice, NEW_SESSION } from './lib/notice.mjs';
export { closeNotice, NEW_SESSION };
import { docDrift, saidNoDocs, excusedBy } from './lib/drift.mjs';
import { importGraph, testsOf, affectedTests, sharedWhy, secondSpec, TEST_FILE } from './lib/affected.mjs';
import { baselineFiles, noTests } from './lib/card.mjs';
import { commentOnlyEdit } from './lib/comments.mjs';

let projectRoot = ''; // the folder the turn's agent works in (cierreGaps sets it), so a checkout under a scratch place still counts
const exempt = (file) => exemptPath(file, projectRoot);
const NO_DEPS = 'no (aquí no se puede: las dependencias no están instaladas)';
const EDITS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
const UI = /\.(html|css|scss|sass|less|tsx|jsx|vue|svelte|astro)$|\.component\.ts$/i;
const NOT_CODE = /\.(md|mdx|txt|json|ya?ml|toml|ini|env|lock|csv|svg|png|jpe?g|gif|example|sample|dist)$|(?:^|[\\/])\.(?:git(?:ignore|attributes|keep)|editorconfig|nvmrc|npmrc|prettierignore|eslintignore|dockerignore)$/i; // a repository's own dotfiles run nothing; .env.example, .env.sample, config.dist: placeholders, not code
// An edit that only touches comments owes no gate, spec or build (lib/comments.mjs): not a code change for those testigos.
const codeEdit = (t) => EDITS.test(t.name) && !exempt(fileOf(t)) && !NOT_CODE.test(fileOf(t)) && !commentOnlyEdit(t);
// a test case: it()/test() (it.each, test.only…), RSpec's `it "…"`, Python's def test_, Go's func TestX(
const CASES = /\b(?:it|test)(?:\.\w+)*\s*\(|^\s*it\s+['"]|\bdef test_\w+|\bfunc Test\w+\(/gm;
const SPEC = /\.(spec|test)\.[cm]?[jt]sx?$|_spec\.rb$|_test\.(go|py)$|^test_.*\.py$/i;
const MEMORY_FILE = /[\\/]\.waymark[\\/](projects[\\/][^\\/]+\.md|memory\.md)$/i; // <project>/.waymark/memory.md or the pre-0007 ~/.waymark/projects/<slug>.md (tasks.md is generated)
// A command's output that shows a failure, read only when its exit is not the gate's or the test's own (a pipe, a `;`).
// Only the tools' own summary lines, never a count anywhere (a test titled "reports 2 errors" passes); eslint's
// "✖ N problems" counts only with errors in it, since warnings alone exit 0.
const DOUBT =/(?<![\p{L}])(?:no estoy segur[oa]|me qued[oó] la duda|tengo (?:la )?duda|supuse|asum[ií]|no pude confirmar|not sure|assumed)(?![\p{L}])/iu; // the Cierre says it guessed
const FAIL_OUT = /error TS\d+|error\[E\d+\]|npm ERR!|ELIFECYCLE|Command failed with exit code|^SyntaxError:|Found [1-9]\d* errors?\b|✖ [1-9]\d* problems? \([1-9]\d* errors?|^\s*[1-9]\d* failing\b|ℹ fail [1-9]|Tests?:\s+[1-9]\d* failed|^\s*Tests\s+[1-9]\d* failed|Test Files\s+[1-9]\d* failed|Failed to resolve import|ERR_MODULE_NOT_FOUND|Cannot find module '/im; // vitest prints "Tests  N failed" (two spaces); a spec red because its import does not resolve is a red
const FAIL_LINE = /^\s*(?:FAIL|×|✗)\s+\S/m; // vitest's " FAIL  file > case" and "× case", ava's and tap's "✗ case", case-sensitive: a log line "fail to connect" is no test failure
// The test runner itself did not start (its package is missing, as in a clean copy with no install): the environment failed, not the spec. An import of
// the code under test that does not resolve is still a red (FAIL_OUT).
const RUNNER_MISSING = /Cannot find (?:module|package) '(?:[^']*[\\/])?node_modules[\\/](?:@?vitest|@?jest|mocha|karma|ts-node|jasmine)\b[^']*'|Cannot find (?:module|package) '(?:@?vitest|@?jest|mocha|karma|ts-node|jasmine)(?:[\\/][^']*)?'/i;
const failOut = (text) => FAIL_OUT.test(text) || FAIL_LINE.test(text);
// The part of a chained command whose own tool printed the failure: tsc's "error TS", eslint's "✖ N problems", a test runner's summary. The exit of a
// line such as `prisma status | tail; eslint x.ts | tail` is no part's, and blaming the whole line sent the agent to the wrong command.
const SIGNATURES = [[/error TS\d+|Found [1-9]\d* errors?\b/, /\b(tsc|vue-tsc|svelte-check|ng|nest)\b/], [/✖ [1-9]\d* problems?/, /\b(eslint|biome|oxlint|stylelint)\b/], [/error\[E\d+\]/, /\bcargo\b/],
  [/^\s*(?:Tests?:?\s+[1-9]\d* failed|Test Files\s+[1-9]|FAIL\s|×\s|[1-9]\d* failing)/m, /\b(vitest|jest|mocha|karma|pytest|rspec|phpunit|ava|tap|test)\b/], [/ℹ fail [1-9]/, /--test\b/]];
export function failingPart(command, out) {
  const parts = shellRuns(command).filter((p) => p.gate || p.test || p.build);
  for (const [seen, prog] of SIGNATURES) if (seen.test(String(out || ''))) { const p = parts.find((x) => prog.test(x.text)); if (p) return p.text; }
  return null;
}
// The catalog of testigos: what blocks and what is recorded and scored (waymark/routine.json, docs/adr/0006, 0012).
// A missing or invalid catalog never disables the hook: a minimal one keeps the chain (decision, gate, Cierre) and
// the record says the catalog could not be read.
const FALLBACK = { fallback: true, testigos: [
  { id: 'decision', label: 'Decision', levels: [1, 2, 3], enforce: 'record', owed: true }, { id: 'gate', label: 'Verificar', levels: [1, 2, 3], when: 'code', enforce: 'record', owed: true },
  { id: 'cierre', label: 'Cierre', levels: [1, 2, 3], enforce: 'record', owed: true }] };
const ROUTINE = (() => { try { const r = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'routine.json'), 'utf8')); return Array.isArray(r.testigos) ? r : FALLBACK; } catch { return FALLBACK; } })();
const DOCS = (t) => (t.name === 'Skill' && /library-docs/.test(String(t.input.skill || ''))) || /^(WebFetch|WebSearch)$/.test(t.name) || /context7|docs?/i.test(t.name) || (t.name === 'Read' && /node_modules|\.d\.ts$/.test(String(t.input.file_path || '')));
const fileOf = (t) => t.input.file_path || t.input.notebook_path || '';
const shell = (t) => /^(Bash|PowerShell)$/.test(t.name);
// A relative file name in a shell command resolves against the `cd` before it in the same command, so
// `cd ".../dept-qa" && cat procedures.md` reads dept-qa/procedures.md. → ' <dir>/<file>' for each one, or ''.
export function cdPaths(command) {
  let dir = null;
  const out = [];
  for (const part of String(command || '').split(/&&|\|\||[;|\n]/)) {
    const cd = part.match(/^\s*(?:cd|pushd|Set-Location|sl)\s+(?:\/d\s+|-Path\s+)?["']?([^"'\s]+)["']?\s*$/i);
    if (cd) { dir = cd[1].replace(/[\\/]+$/, ''); continue; }
    if (!dir) continue;
    for (const file of part.match(/(?<![\w./\\:~-])[\w@-][\w./\\@-]*\.[A-Za-z]{1,5}\b/g) || []) out.push(`${dir}/${file}`);
  }
  return out.length ? ` ${out.join(' ')}` : '';
}
const ASK_MAX = 20000; // the ask is kept whole (docs/adr/0106); the cap is for a file pasted in it
const cmdOf = (t) => String(t.input.command || '');
// A gate's command is kept whole: the hook re-runs it and learn.mjs writes it into Quality gates, so a cut one (it once became
// `tsc -p ts`) failed on every later task. Only one over CMD_MAX is cut, and then marked `cut`: never re-run, never learned.
const CMD_MAX = 2000;
// What a test run runs: the files or folders it names, filters (-t, --grep, -k) and flags left out. [] is the whole suite. A later green run that
// covers the same files clears an earlier red (a folder run covers a filtered single-spec run), whatever the text of either command.
const VALUE_FLAGS = /^(-t|--testNamePattern|--grep|-g|-k|-m|-c|--config|--reporter|--project|--shard|-r|--outputFile|--root|--dir|--testTimeout|--pool|--environment)$/;
const TEST_TOOL = /^(vitest|jest|mocha|karma|pytest|rspec|phpunit|ava|tap|test)$|^--test$/;
// A run narrowed to some cases or to the specs of some files, whatever its paths say: it is not the whole suite.
const NARROWED = /(?:^|\s)(?:-t|-k|-g|--grep|--include|--changed|--findRelatedTests|--test(?:Name|Path)Patterns?|--test-name-pattern|related)(?:[=\s]|$)/;
const REDIRECT = /^\d?(?:>{1,2}|<)(?:&\d)?/;
const testRuns = (command) => shellRuns(command).filter((p) => p.test).map((p) => ({ targets: WAYMARK_SUITE.test(p.text) ? [] : testTargets(p.text), narrowed: NARROWED.test(shellSkeleton(p.text)) }));
// A command one of whose test runs takes no file, only globs (tests/*.test.mjs), and no filter: the project's whole suite.
export const runsWholeSuite = (command) => testRuns(command).some((r) => !r.narrowed && (r.targets.length === 0 || r.targets.every((x) => x.includes('*'))));
export function testTargets(command) {
  const out = [];
  for (const p of shellRuns(command)) {
    if (!p.test) continue;
    const w = [...String(p.text).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]), tool = w.findIndex((x) => TEST_TOOL.test(path.basename(x)) || OWN_SUITE.test(x)), at = tool >= 0 ? tool : w.findIndex((x) => TEST_SCRIPT.test(x)) - 1; // a test file run by itself is its own target
    for (let i = at + 1; at >= (tool >= 0 ? 0 : -1) && i < w.length && (tool >= 0 || w.some((x) => TEST_SCRIPT.test(x))); i++) {
      const x = w[i];
      if (REDIRECT.test(x)) { if (/^\d?(?:>{1,2}|<)$/.test(x)) i++; continue; } // `> "file"`, `>file`, `2>&1`: where the output goes, not what runs
      if (VALUE_FLAGS.test(x)) i++;
      else if (!x.startsWith('-') && !/^(run|watch|test|--)$/.test(x) && !/[=]/.test(x)) out.push(x.replace(/\\/g, '/').replace(/::.*$/, '').replace(/^\.\//, '').replace(/\/+$/, ''));
    }
  }
  return [...new Set(out)];
}
// The test files a failed run names, as the runners print them: node:test "test at <file>:1:1", vitest and jest "FAIL <file>", pytest "FAILED <file>::case". → paths as testTargets spells them.
const FAILED_FILE = /(?:^|\n)\s*(?:test at |FAIL(?:ED)?\s+)(\S+?\.(?:(?:test|spec)\.[cm]?[jt]sx?|py))(?=[:\s>]|$)/g;
export const failedFiles = (out) => [...new Set([...String(out || '').matchAll(FAILED_FILE)].map((m) => m[1].replace(/\\/g, '/').replace(/^\.\//, '')))];
export const testCovers = (later, earlier) => !later.length || (earlier.length > 0 && earlier.every((f) => later.some((r) => f === r || f.startsWith(`${r}/`))));
// An edit that only re-exports (a barrel: `export * from './x'`): no behavior, so no spec has to fail before it.
export const isBarrel = (t) => {
  const s = String(t.input?.content ?? t.input?.new_string ?? '');
  return s.trim() !== '' && s.split('\n').every((l) => !l.trim() || /^\s*(\/\/.*|\/\*.*\*\/|export\s+(\*(\s+as\s+\w+)?|type\s+\{[^}]*\}|\{[^}]*\})\s+from\s+['"][^'"]+['"];?)\s*$/.test(l));
};
// A stylesheet, or a template whose edits touch no binding or logic: no spec can see what it changes (jsdom does not compute layout).
const BINDING = /\{\{|\*ng\w|@(?:if|for|switch|defer)\b|\(\w+\)\s*=|\[\(?\w[\w.-]*\)?\]\s*=|\bv-(?:if|for|on|bind|model)|\bonclick=|\bhx-/;
export const styleOnly = (file, tools) => /\.(css|scss|sass|less)$/i.test(file) || (/\.html?$/i.test(file) && !tools.some((t) => EDITS.test(t.name) && norm(fileOf(t)) === norm(file) && BINDING.test(String(t.input?.new_string ?? t.input?.content ?? (t.input?.edits || []).map((e) => e.new_string).join('\n')))));
export const keepCmd = (c) => { const s = String(c).replace(/\s+/g, ' ').trim(); return s.length > CMD_MAX ? { cmd: s.slice(0, CMD_MAX), cut: true } : { cmd: s }; };

// The commits this turn made with a task's ID, in every repo it committed in: the session's, and the one a commit
// command entered (`cd <repo> && git commit`, `git -C <repo> commit`). The ID may be the Cierre's, or an earlier
// recorded task's (its work committed now); it is read anywhere in the message, not only in the last paragraph.
// → the commit hashes (the trailer testigo).
export function turnCommits(tools, cwd, claimed, ids, since = 0) {
  // the task's own family counts too: a follow-up's Cierre over work committed under its task's ID (the trailer names the task, the Cierre its follow-up)
  const ok = (id) => id === claimed || id === ids?.next || !!ids?.known?.has(id) || (!!claimed && !!idBase(id) && idBase(id) === idBase(claimed));
  return [...new Set(commitsSince(new Set([path.resolve(cwd), ...commitRepos(tools, cwd)]), since)
    .filter((c) => trailerIds(c.msg).some(ok)).map((c) => c.h))];
}
// The Waymark-Task trailer as git reads it: a line of the message's last paragraph (git does not call a line in the middle of the message a trailer,
// so `git log --format=%(trailers)` and every tool that follows it never saw one written there). → the IDs it names.
export function trailerIds(message) {
  const paragraphs = String(message || '').replace(/\r\n/g, '\n').trimEnd().split(/\n[ \t]*\n/);
  return [...(paragraphs[paragraphs.length - 1] || '').matchAll(/^\s*Waymark-Task:\s*(.+?)\s*$/gim)].map((m) => m[1]);
}
// The git commands `verb` (commit, push) of the tools and the folder each ran in: the session's, a `cd <repo> &&` before
// it, or `git -C <repo>`. → [{ dir, part, t }] (part: the command's own piece of the line)
function gitRuns(tools, cwd, verb) {
  const out = [], has = new RegExp(`\\bgit\\b[\\s\\S]*\\s${verb}\\b`), here = new RegExp(`\\bgit\\b[^|;&]*\\s${verb}\\b`), atC = new RegExp(`\\bgit\\s+-C\\s+["']?([^"'\\s]+)["']?[^|;&]*\\s${verb}\\b`);
  for (const t of tools.filter((x) => shell(x) && has.test(cmdOf(x)))) {
    let dir = null;
    for (const part of bare(t).split(/&&|\|\||[;|\n]/)) {
      const cd = part.match(/^\s*(?:cd|pushd|Set-Location|sl)\s+(?:\/d\s+|-Path\s+)?["']?([^"']+?)["']?\s*$/i);
      if (cd) { dir = cd[1]; continue; }
      const c = part.match(atC);
      if (c) out.push({ dir: path.resolve(cwd, c[1]), part, t });
      else if (here.test(part)) out.push({ dir: path.resolve(cwd, (dir || '.').replace(/^\/([a-z])\//i, '$1:/')), part, t });
    }
  }
  return out;
}
// The repos the turn's commit commands ran in.
const commitRepos = (tools, cwd) => new Set(gitRuns(tools, cwd, 'commit').map((r) => r.dir));
const gitRoot = (dir) => topOf(dir); // asked once per folder in a run (lib/git.mjs)
// one folder however it is spelled: git's long name, an 8.3 short name or a link (lib/paths real)
const sameDir = (a, b) => norm(real(a)) === norm(real(b));
const inside = (f, dir) => [(p) => p, real].some((as) => norm(as(f)).startsWith(`${norm(as(dir)).replace(/\/$/, '')}/`));

// The other repos the task committed in with its ID (its tool calls' `cd <repo> && git commit`, `git -C <repo> commit`).
// → [{ root, commits }] (commits newest first), the session's repo left out.
export function taskRepos(tools, cwd, root, id) {
  const out = [];
  for (const dir of commitRepos(tools, cwd)) {
    const top = fs.existsSync(dir) && gitRoot(dir);
    if (!top || sameDir(top, root) || out.some((r) => sameDir(r.root, top))) continue;
    const commits = commitsFor(top, id);
    if (commits.length) out.push({ root: top, commits });
  }
  return out;
}

// The repos the turn pushed to (a push that did not fail, not of the notes refs themselves) and the remote each named.
// → [{ root, remote }]
export function pushedRepos(tools, results, cwd) {
  const out = [];
  for (const { dir, part, t } of gitRuns(tools, cwd, 'push')) {
    if (results?.[t.id]?.error || /refs\/notes/.test(cmdOf(t))) continue;
    const top = fs.existsSync(dir) && gitRoot(dir);
    // the first word after `push` that is no flag (`--tags`, `-u`), when it names a remote and not a refspec
    const word = part.slice(part.search(/\bpush\b/) + 4).trim().split(/\s+/).find((w) => w && !w.startsWith('-'));
    const remote = word && /^[\w.-]+$/.test(word) ? word : top ? defaultRemote(top) : 'origin'; // a push with no remote named goes to the branch's own
    if (top && !out.some((r) => sameDir(r.root, top) && r.remote === remote)) out.push({ root: top, remote });
  }
  return out;
}

// Notes the hook could not push (testigo "notes", judged after the record: the push follows it). The close blocks once
// per record and keeps the repos here; the next stop checks them against the tracking refs, without network.
const NOTES_PENDING = () => path.join(process.env.WAYMARK_HOME || path.join(os.homedir(), '.waymark'), '.notes-pending.json');
const readPending = () => { try { return JSON.parse(fs.readFileSync(NOTES_PENDING(), 'utf8')) || {}; } catch { return {}; } };
const writePending = (all) => { try { fs.mkdirSync(path.dirname(NOTES_PENDING()), { recursive: true }); fs.writeFileSync(NOTES_PENDING(), JSON.stringify(all)); } catch {} };
export function notesBlock(failed, waymark = path.join(path.dirname(fileURLToPath(import.meta.url)), 'waymark.mjs')) {
  const cmd = (f) => `cd "${f.root}" && node "${waymark.replace(/\\/g, '/')}" notes push${f.remote === 'origin' ? '' : ` ${f.remote}`}`;
  return `Waymark: the task's record is written, but the hook could not push its git notes (${failed[0].output}); the hook's process may not have your git credentials. Run from your shell, in each repo: ${failed.map(cmd).join(' ; ')}. Then say in one line whether they went up; do not repeat the Cierre.`;
}
// → the line for the user once the agent ran the push, or '' with nothing pending for the session.
export function notesChecked(session) {
  const all = readPending(), pending = all[session];
  if (!pending) return '';
  delete all[session];
  writePending(all);
  const left = pending.repos.filter((r) => unpushedNotes(r.root, r.remote) !== 0);
  return left.length ? `Waymark ${pending.id} · las notas siguen sin subir en ${left.map((r) => `${path.basename(r.root)} (${r.remote})`).join(', ')}: ${WAYMARK_CMD} notes push desde tu shell`
    : `Waymark ${pending.id} · notas de waymark ya en ${[...new Set(pending.repos.map((r) => r.remote))].join(', ')} (${pending.repos.map((r) => path.basename(r.root)).join(', ')})`;
}
// → [{ h, dir, msg }] committed in those repos since the turn started (a minute of slack); mine: only by the repo's git
// user (commits a pull or rebase brought in keep their own committer).
function commitsSince(dirs, since, mine = false) {
  const out = [];
  for (const dir of dirs) {
    const me = mine && spawnSync('git', ['config', 'user.email'], { cwd: dir, encoding: 'utf8', timeout: 5000 }).stdout?.trim().toLowerCase();
    const r = spawnSync('git', ['log', '-30', `--since=@${Math.floor((since - 60000) / 1000)}`, '--format=%H%x1f%ce%x1f%B%x1e'], { cwd: dir, encoding: 'utf8', timeout: 5000 });
    if (r.status !== 0) continue;
    for (const [h, ce, msg] of r.stdout.split('\x1e').map((c) => c.replace(/^\s+/, '').split('\x1f'))) if (h && (!me || String(ce).toLowerCase() === me)) out.push({ h, dir, msg: msg || '' });
  }
  return out;
}
// Every commit the turn made, with or without a trailer and in any repo it committed in (the testigo "sin secretos").
// → [{ h, dir }]
export function turnCommitsAll(tools, cwd, since = 0) {
  const seen = new Set();
  return commitsSince(commitRepos(tools, cwd), since, true).filter((c) => !seen.has(c.h) && seen.add(c.h)).map(({ h, dir }) => ({ h, dir }));
}
// The command as the shell runs it: heredoc bodies and here-strings blanked, so a spec written through `cat > x.spec.ts <<'EOF'`
// is not a test or gate run.
const bare = (t) => shellSkeleton(cmdOf(t), { quotes: false });
// A follow-up ID (with a letter) holds only when the turn changes a file its task already changed, so an unrelated task
// never inherits another task's answers. Not checked without records or without changes.
const followUpShares = (id, changed, ctx) => !/[a-z]$/.test(id) || !ctx.taskFiles || !changed.length || (() => { const own = ctx.taskFiles(id); return changed.some((f) => own.has(norm(f))); })();
// …and only when the per-prompt hook offered it (ctx.offered, from open.json; undefined: not known): an ask that neither continued
// nor redid the task is a new task, even on its files. → why it is not a follow-up ('offer' | 'files'), or null when it is one.
const followUpFails = (id, changed, ctx) => /[a-z]$/.test(id) && ctx.offered !== undefined && (!ctx.offered || ctx.offered.replace(/[a-z]$/, '') !== id.replace(/[a-z]$/, '')) ? 'offer' : !ctx.goesOn && !followUpShares(id, changed, ctx) ? 'files' : null; // an order taken up is the same task whatever files are left
// A part of the command that changes files names a path outside the repo: the home folder, or an absolute path not under `root`
// (variables assigned in the same command expanded first).
const HOME_REF = /(?:^|[\s"'=])(?:~[\\/]|\$HOME\b|\$\{HOME\}|\$env:USERPROFILE\b|%USERPROFILE%)/i;
function writesOutside(command, root) {
  const inside = slash(root);
  return shellRuns(expandVars(command)).some((p) => mutatesFiles(p.text) && (HOME_REF.test(p.text)
    || [...p.text.matchAll(/(?:^|[\s"'=])((?:[A-Za-z]:[\\/]|\/(?!dev\/null))[^\s"';|&]*)/g)].some((m) => { const at = slash(m[1]); return at !== inside && !at.startsWith(`${inside}/`); })));
}
const skillCalled = (tools, re) => tools.some((t) => t.name === 'Skill' && re.test(String(t.input.skill || '')));
// Variables assigned in the same command, in place: `W=…/waymark.mjs; node $W review a.ts` (sh) or `$W = "…"; node $W …`
// (PowerShell) reads as `node …/waymark.mjs review a.ts`. A variable not assigned there stays as written.
export function expandVars(command) {
  const vars = {};
  for (const m of String(command).matchAll(/(?:^|[;&|\s])\$?([A-Za-z_]\w*)\s*=\s*("[^"]*"|'[^']*'|[^\s;&|]+)/g)) vars[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  return String(command).replace(/\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)(?!\s*=)/g, (all, a, b) => vars[a || b] ?? all);
}
const waymarkCmd = (t, sub) => shell(t) && new RegExp(`waymark\\.mjs["']?\\s+(?:${sub})\\b`).test(expandVars(cmdOf(t)));
// The review: the code-review skill, or `waymark.mjs review <files>` where the agent has none (Codex, Gemini CLI, OpenCode).
// It counts when it ran without error after the first code change of those calls and covers the changed code: code-review
// reads the whole diff, `waymark.mjs review` must name every changed code file: every call counts, also several in one
// command (one repo after another: `… review <api files>; cd ../web && … review <front files>`); a redirect such as
// `2>&1` is not a file. Applying its findings afterwards needs no second review. Returns the code files left unreviewed.
function unreviewed(tools, codeFiles, failed = (t) => !!t.error) {
  const first = tools.findIndex((t) => (!failed(t) && codeEdit(t)) || (shell(t) && changesProject(t.input.command)));
  const after = tools.slice(first + 1).filter((t) => !failed(t));
  if (skillCalled(after, /(^|:)code-review$/)) return [];
  const named = after.filter(shell).flatMap((t) => [...expandVars(cmdOf(t)).matchAll(/waymark\.mjs["']?\s+review\s+([^\n;&|]+)/g)]
    .flatMap((m) => m[1].match(/"[^"]*"|'[^']*'|\S+/g) || []).filter((a) => !/^\d*>/.test(a)).map((a) => a.replace(/^["']|["']$/g, '')));
  const covers = (f) => (SPEC.test(path.basename(f)) && named.length > 0) || named.some((a) => { const x = norm(a).replace(/^\.\//, ''); return norm(f) === x || norm(f).endsWith(`/${x}`); });
  return codeFiles.filter((f) => !covers(f));
}
// The repo that holds a folder on disk (its git top level), or null; cached per close.
const repos = new Map();
function repoOf(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  if (!repos.has(norm(dir))) { const top = topOf(dir); repos.set(norm(dir), top ? norm(top) : null); }
  return repos.get(norm(dir));
}
// A Git Bash path (/c/Users/…) as Windows reads it; others unchanged.
const winPath = (p) => (process.platform === 'win32' ? String(p).replace(/^\/([a-z])\//i, '$1:/') : String(p));

export { sessionTools }; // moved to transcript.mjs (shared with tool-hook.mjs); kept here for existing importers

function specsNear(files) {
  for (const f of files) {
    const dir = path.dirname(f);
    try {
      const names = fs.readdirSync(dir);
      const hit = names.find((n) => SPEC.test(n)) || (names.includes('__tests__') ? '__tests__' : null);
      if (hit) return path.join(dir, hit).replace(/\\/g, '/');
    } catch {}
  }
  return null;
}

// memory.md modified at or after the turn started and holding the task ID (written by whatever tool).
function memoryHolds(file, since, id) {
  if (!file || !id) return false;
  try { return fs.statSync(file).mtimeMs >= (since || 0) - 1000 && fs.readFileSync(file, 'utf8').includes(id); } catch { return false; }
}

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// "<Field>: omitido (usuario: "<words>")": at least 3 words (or 12 characters), which are in the user's messages or are a
// whole option they picked (a fragment of the option that accepted the check, e.g. "navegador", does not count).
// → 'ok', null (no skip line) or { quote, short? }; { quote, earlier: <where> } when the words are in `userWords` ([{ text, from }]: an earlier prompt of the
// session, a rule the user wrote) and not in this task's prompts.
function userSkip(reply, field, prompts, labels = [], userWords = []) {
  const m = reply.match(new RegExp(`${field}:\\s*omitido \\(usuario:\\s*[“"«]([^”"»]{3,200})[”"»]`, 'i'));
  if (!m) return null;
  const q = plain(m[1]);
  if (labels.some((l) => l === q || l.replace(/\s*\(recomendad[oa]\)$/, '') === q)) return 'ok'; // a whole option they picked
  if (q.split(' ').length < 3 && q.length < 12) return { quote: m[1], short: true };
  if (prompts.some((p) => plain(p).includes(q))) return 'ok';
  if (labels.some((l) => l.includes(q))) return 'ok'; // inside what they answered to a window: a free-text answer is their words too
  const hit = (userWords || []).find((w) => plain(w.text).includes(q));
  return hit ? { quote: m[1], earlier: hit.from } : { quote: m[1] };
}
// A Cierre field: its line; a value that ends with ":" continues on the next lines up to the next field ("Evidencia:"
// with what was seen below it). An empty field never takes the next line. Decisión and Sub-decisiones are not read but
// still end a field an older Cierre spreads over several lines.
const FIELD = /^\s*(?:[-*]\s*)?(?:Resultado|Decisi[oó]n|Sub-?decisiones|Evidencia|Aprendido|Pedido|Tests|Review|Build|Secretos)\s*:/i;
const field = (reply, name) => {
  const m = reply.match(new RegExp(`${name}:[ \\t]*([^\\n]*)`, 'i'));
  let v = m?.[1]?.trim() || '';
  if (!/:$/.test(v)) return v;
  for (const line of reply.slice(m.index + m[0].length).split('\n').slice(1)) {
    if (!line.trim() || FIELD.test(line) || /^\s*#/.test(line)) break;
    v += ' ' + line.trim();
  }
  return v;
};

// The block reason, or null. ctx: { ids, decisions, gitChanged, commits, branches, lacks, agent } (all optional).
export function checkCierre(turn, last, allTools = turn.tools, prompts = [turn.prompt], ctx = {}) {
  return blockReason(cierreGaps(turn, last, allTools, prompts, ctx));
}
// From gaps already computed (the hook never judges twice: the gate testigo may have re-run the typecheck).
export function blockReason(gaps) {
  if (!gaps?.missing.length) return null;
  // One Cierre per task: with one already written the agent does what is missing and says so in a line or two; a
  // field that changes goes as that line alone. Only a turn with no Cierre at all is asked for one.
  const noCierre = gaps.missing.some((m) => m.startsWith('the "## Cierre'));
  const then = noCierre ? 'then reply with the Cierre.' : 'then reply in one or two lines with what you did. Do not repeat the Cierre: the hook keeps the one you wrote; a field that changes goes as that one line (e.g. "Resultado: parcial (…)").';
  // the heading's ID, when the Cierre is still to be written: the new one, and the follow-up only when the hook offered it for this ask
  const id = noCierre && gaps.ids?.next ? ` The Cierre heading takes the ID ${gaps.ids.next}${gaps.ids.followUp ? ` (or ${gaps.ids.followUp} when this ask continues it)` : ''}.` : '';
  return `Waymark: this L${gaps.level} ${gaps.changed?.length ? 'turn changed files' : 'task (no project file changed)'} and is missing: ${gaps.missing.map((m, i) => `${i + 1}) ${m}`).join(' ')}.${id} Do what is missing (or correct the field), ${then}`;
}

// What the close lacks, as a suggestion for the notice (ADR 0067): the way to finish it, never an order that stops the run.
export function suggestionLine(gaps) {
  const missing = [...(gaps?.unresolved || gaps?.missing || [])].sort((a, b) => Number(String(b).startsWith(SIGN_IN_GAP)) - Number(String(a).startsWith(SIGN_IN_GAP))); // what only the user can do first
  if (!missing.length) return '';
  const noCierre = missing.some((m) => String(m).startsWith('the "## Cierre'));
  const W = `node "${path.join(path.dirname(fileURLToPath(import.meta.url)), 'waymark.mjs')}"`;
  return ` · sugerencia: falta ${missing.slice(0, 4).map((m, i) => `${i + 1}) ${String(m).slice(0, 200)}`).join(' ')}${missing.length > 4 ? ` (+${missing.length - 4})` : ''}. ${noCierre ? 'La tarea quedó registrada sin Cierre; escríbelo en el próximo mensaje o ' : 'Quedó registrado en rojo; complétalo en la tarea o '}ciérrala con ${W} done "<ID>" cuando la des por buena`;
}

export const CIERRE_WAIT_MS =15 * 60000; // how long a Cierre waits for a background agent (a code-review) before the turn is judged
// Whether a block uses the task's one block: only one that asked for a proof does. A block that asked for nothing but the Cierre leaves the proofs still to be
// asked once, in the turn that follows it.
// What is missing is only the user's sign-in on ego's tab (eyes.mjs: the app's own login page): nothing the agent can close, so it is no block
export const signInOnly = (missing) => (missing || []).length > 0 && missing.every((m) => String(m).startsWith(SIGN_IN_GAP));
export const spendsBlock = (missing) => (missing || []).some((m) => !String(m).startsWith('the "## Cierre'));


// The reply the hook judges: the last one when it holds the Cierre; after a block, the Cierre written earlier in the
// turn with the field lines the last reply corrected (Resultado, Evidencia, Aprendido), then the rest of that reply
// (an exception such as "no comprobado (…)" or "Tests: no (…)" still counts). → text.
const CIERRE_HEAD = /^[ \t]*##\s*Cierre\s*·/m;
const FIELDS = ['Resultado', 'Evidencia', 'Aprendido'];
export function effectiveReply(texts = [], last = '') {
  const plain = (s) => String(s || '').replace(/\*\*|__/g, '');
  const fieldLine = (s, f) => s.match(new RegExp(`^[ \\t]*${f}:[^\\n]*`, 'm'))?.[0];
  if (CIERRE_HEAD.test(plain(last))) {
    // a corrected heading ("## Cierre · <the right ID>" and nothing else, as the hook's own message asks) inherits the fields of the Cierre it corrects
    if (FIELDS.some((f) => fieldLine(plain(last), f))) return last;
    const corrected = [...texts].reverse().find((t) => t !== last && CIERRE_HEAD.test(plain(t)) && FIELDS.every((f) => fieldLine(plain(t), f)));
    if (!corrected) return last;
    const heading = plain(last).match(/^[ \t]*##\s*Cierre\s*·[^\n]*/m)[0];
    return plain(corrected).replace(/^[ \t]*##\s*Cierre\s*·[^\n]*/m, heading.trim());
  }
  const earlier = [...texts].reverse().find((t) => CIERRE_HEAD.test(plain(t)));
  if (!earlier) return last;
  let cierre = plain(earlier), rest = plain(last);
  for (const f of FIELDS) {
    const line = rest.match(new RegExp(`^[ \\t]*${f}:[^\\n]*`, 'm'))?.[0];
    if (!line) continue;
    cierre = new RegExp(`^[ \\t]*${f}:[^\\n]*`, 'm').test(cierre) ? cierre.replace(new RegExp(`^[ \\t]*${f}:[^\\n]*`, 'm'), line.trim()) : `${cierre.trimEnd()}\n${line.trim()}`;
    rest = rest.replace(line, '');
  }
  return rest.trim() ? `${cierre.trimEnd()}\n\n${rest.trim()}` : cierre;
}

// A message that asks for nothing, and a call that acts (a shell command that is not the routine's own or a plain read, or a connector).
const COURTESY = /^\s*(?:gracias|muchas gracias|thanks|thank you|ok|vale|perfecto|genial|listo|excelente|buen[oa]s?(?: d[ií]as| tardes| noches)?|hola|entendido|de acuerdo)\b[^\n?]{0,40}$/i;
const READ_ONLY = /^\s*(?:node\s+\S*waymark\.mjs|git\s+(?:status|log|diff|show|branch|rev-parse)\b|ls|cat|pwd|echo|dir|type|which|grep|rg|find|head|tail|wc)\b/;
const acting = (t) => (shell(t) && String(cmdOf(t)).split(/&&|\|\||;|\|/).some((p) => p.trim() && !READ_ONLY.test(p))) || (/^mcp__/.test(t.name) && !/^mcp__(?:engram|context7|ccd_[a-z]+)__/.test(t.name));


// The other projects a task changed files in: one short record each (kind "touched", no ID of its own: it is no task
// there, so that project's counter never moves), so its tasks.md says who changed its files and under which task. A repo
// the task committed in (rec.repos) already has the task as a git note.
export function touchedRepos(files, root, rec, slug) {
  const out = [];
  for (const dir of [...new Set(files.map((f) => path.dirname(f)))]) {
    const top = fs.existsSync(dir) && gitRoot(dir);
    if (!top || sameDir(top, root) || out.some((r) => sameDir(r.root, top)) || (rec.repos || []).some((r) => sameDir(r.root, top)) || !fs.existsSync(projectHome(top).memory)) continue;
    const base = real(top); // git gives the root as the filesystem spells it; a file may be typed with an 8.3 short name (Windows)
    const mine = files.map((f) => path.relative(base, real(f))).filter((r) => !r.startsWith('..') && !path.isAbsolute(r)).map((r) => r.replace(/\\/g, '/'));
    out.push({ root: top, record: { kind: 'touched', task: rec.id, from: slug, agent: rec.agent || null, at: rec.at, session: rec.session, cwd: top, files: mine.slice(0, 30), ...(aprendidoOf(rec.cierre || '') ? { learned: aprendidoOf(rec.cierre).slice(0, 300) } : {}) } });
  }
  return out;
}

// The repos the Pedido names ("Repos: a, b"), lower-cased, from the turn's texts; and the repos a task changed that neither it nor the user's
// answers in the window name (docs/adr/0046). Files inside the session's own repo are never judged.
export const namedRepos = (texts) => [...String(texts.join('\n')).replace(/\*\*|__/g, '').matchAll(/(?:^|·)[ \t]*(?:[-*]\s*)?Repos?:[ \t]*([^\n·]+)/gim)].flatMap((m) => m[1].split(/[,;]|\sy\s|\sand\s/)).map((s) => s.trim().toLowerCase()).filter(Boolean);
export function reposNotNamed(changed, root, named, answers = '', confirmed = []) {
  const out = new Set();
  for (const f of changed || []) {
    const top = nearestRepo(f);
    if (!top || (root && sameDir(top, root))) continue;
    const name = path.basename(top);
    if (!nameIn(name, named.join('\n')) && !repoNamedIn(name, answers) && !confirmed.includes(name.toLowerCase())) out.add(name); // a related repository the user confirmed in memory.md counts as named
  }
  return [...out];
}

// A reply that names a wait in its last paragraph ("avísame cuando lo reinicies", "espero su aviso", "cuando termine, escribo…") and does not claim to be finished:
// the task is paused for the user's step or a notice, as for a question (failure 14, 75 of 94 Cierre blocks of real use asked a Cierre of such a reply).
const WAITS = /\bav[ií]same (?:cuando|en cuanto)|\bd[ií]me cuando|\bespero (?:tu|su|el|la|los|las|a que)\b|\b(?:te|me) avis(?:o|a|an) (?:cuando|al terminar|en cuanto)|\bcuando (?:termine|reinicies|confirmes|apruebes|pruebes|me avises|lo reinicies)\b|\bqueda(?:mos)? esperando\b|\bsigo (?:cuando|en cuanto)\b|\bfalta que (?:reinicies|confirmes|pruebes|apruebes)\b|\bqueda(?:n)? pendientes? (?:tu|su|el|la|los|las)\b/i;
const FINISHED = /(?<![\p{L}])(?:terminé|terminad[oa]|completé|completad[oa]|cerré la tarea|quedó cerrada|todo listo)(?![\p{L}])|(?<![\p{L}])listo,? la tarea(?![\p{L}])|(?:^|[.!?\n]\s*)(?:cambios? )?(?:hechos?|aplicad[oa]s?|listo)(?![\p{L}])/iu;
export const namesWait = (reply) => {
  const last = String(reply || '').replace(/\*\*|__/g, '').trim().split(/\n\s*\n/).pop().slice(-500);
  return WAITS.test(last) && !FINISHED.test(last);
};
// A reply that pauses the task: no Cierre, and it ends asking the user with options (transcript.mjs closingQuestions) or names a wait.
export const pausedReply = (reply) => !CIERRE_HEAD.test(String(reply || '').replace(/\*\*|__/g, '')) && (closingQuestions(reply).length > 0 || namesWait(reply));

// The words the user said earlier in this session (the prompts of its recorded turns, a deferred one included): where a skip they quoted may come from.
export const earlierWords = (records, session) => (records || []).filter((r) => r.session === session).flatMap((r) => [r.prompt, ...(r.prompts || [])]).filter(Boolean).map(String);
// The rules the user wrote: ~/.waymark/preferences.md and the project's Conventions section (never Work in progress: the hook writes that).
const ruleWords = (memoryFile) => {
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  const conv = read(memoryFile).match(/^## Conventions specific to this project\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] || '';
  return [{ text: read(path.join(waymarkHome(), 'preferences.md')), from: 'preferences.md' }, { text: conv, from: 'the Conventions of memory.md' }].filter((w) => w.text.trim());
};

// The facts an Evidencia cites: `backticks`, and outside them 84/84, exit 0, a commit or blob hash. A chain of three or
// more numbers (29/86/326/15/1: counts, a date) is not a pass/total.
export function evidenceFacts(text) {
  // what the user is told to check for themselves ("(check: …)") is no claim of the agent
  const s = String(text || '').replace(/\(\s*check:[^)\n]*\)/gi, ' ').replace(/\bcheck:[^\n]*/gi, ' '), out = [...s.matchAll(/`([^`\n]{2,160})`/g)].map((m) => m[1].trim());
  for (const m of s.replace(/`[^`\n]*`/g, ' ').matchAll(/\b(?<!\/)\d+\/\d+\b(?!\/)|\bexit(?: code)? \d+\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi)) out.push(m[0]);
  return [...new Set(out)];
}

// The turn, observed: what the agent ran and changed, the gates, the files. Computed, never declared.
function observeTurn(S) {
  const { allTools, changed, ctx, denied, reply, turn } = S;

  // ---- Observed (computed, never declared) ----
  const where = (t) => `${t.input.file_path || ''} ${t.input.path || ''} ${t.input.pattern || ''} ${t.input.command || ''}${shell(t) ? cdPaths(t.input.command) : ''}`;
  const base = allTools.length - turn.tools.filter((t) => !t.input.slash).length;
  const gitCode = (ctx.gitChanged || []).some((f) => !exempt(f) && !NOT_CODE.test(f)); // a shell command changed code only if git saw it
  // a command whose written files can all be named, none of them code git saw changed (a scratch file, a folder removed, a document), changed no code
  const codeSeen = (ctx.gitChanged || []).filter((f) => !exempt(f) && !NOT_CODE.test(f)).map(norm);
  const missesCode = (c) => { const t = shellTargets(c); return !!t && t.every((x) => { const k = norm(winPath(x)).replace(/^\.\//, '').replace(/\/+$/, ''); return !codeSeen.some((f) => f === k || f.endsWith(`/${k}`) || f.includes(`/${k}/`) || f.startsWith(`${k}/`)); }); };
  const changesCode = new Map(); // asked many times per call: each command read once
  const shellChange = (t) => { if (!shell(t) || !gitCode) return false; const c = cmdOf(t); if (!changesCode.has(c)) changesCode.set(c, changesProject(c) && !missesCode(c)); return changesCode.get(c); };
  const isChange = (t) => (EDITS.test(t.name) && !exempt(fileOf(t))) || shellChange(t);
  const firstChange = allTools.findIndex((t, i) => i >= base && isChange(t));
  const before = (pred) => allTools.some((t, i) => pred(t) && (firstChange < 0 || i < firstChange));
  // The owner is a department the agent invoked, not one its text only names: a re-route call (args "L<n>") wins, then
  // the first dept-* invoked in this turn, then the routing line's department when it was invoked earlier in the session
  // (a department loads once per session, docs/adr/0015), then the last one of the session, then the open task's.
  // Earlier in the session = these lines or this session's earlier records (ctx.sessionDepts).
  const deptCalls = (tools) => tools.filter((t) => t.name === 'Skill' && /^dept-/.test(String(t.input.skill || ''))).map((t) => String(t.input.skill));
  const rerouted = turn.tools.filter((t) => t.name === 'Skill' && /^dept-/.test(String(t.input.skill || '')) && /^\s*L[0-3]\b/i.test(String(t.input.args || ''))).pop();
  const invoked = [...new Set([...(ctx.sessionDepts || []), ...deptCalls(allTools)])];
  const lineDept = routedDept(turn.texts, turn.tools);
  // dept-review judges another department's task (ownerCall): beside one, now or earlier in the session, it is not the owner unless the route says so
  const mine = (d) => (d === 'dept-review' && lineDept !== d && invoked.some((x) => x !== d) ? null : d);
  const dept = { declared: (rerouted && String(rerouted.input.skill)) || mine(ownerCall(deptCalls(turn.tools), lineDept)[0]) || (invoked.includes(lineDept) ? lineDept : null) || mine(ownerCall(deptCalls(allTools), lineDept).pop()) || ctx.inherited?.dept || (S.routed === 'Q' ? ctx.taskRoute?.dept : null) || ownerCall(ctx.sessionDepts || []).pop() || null, invoked };
  const procRe = dept.declared ? new RegExp(`${dept.declared}[\\\\/]procedures\\.md`) : /procedures\.md/;
  const procReads = allTools.filter((t) => /procedures\.md/.test(where(t)) && readSomething(t));
  const lastIdx = (pred) => { for (let i = turn.tools.length - 1; i >= 0; i--) if (pred(turn.tools[i])) return i; return -1; };
  const lastCode = lastIdx((t) => codeEdit(t) || (shellChange(t) && !outsideProject(cmdOf(t)))); // a copy into the user's tool folders (a reinstall) is no edit the gate must follow
  const lastSpec = lastIdx((t) => EDITS.test(t.name) && SPEC.test(path.basename(fileOf(t))));
  const lastChange = lastIdx(isChange);
  const result = (t) => turn.results?.[t.id];
  // the procedure counts as read first only before the first change that happened (an edit the gate denied changed nothing)
  const firstRealChange = allTools.findIndex((t, i) => i >= base && isChange(t) && !(result(t)?.error || t.error));
  // the hook hands the owner's procedures.md at the first change (tool-hook.mjs): a delivery is a read, and it came before the change
  const procHanded = !!dept.declared && (ctx.procDelivered || []).includes(dept.declared);
  const procBeforeChange = (procHanded && !(ctx.procLate || []).includes(dept.declared)) || allTools.some((t, i) => procRe.test(where(t)) && readSomething(t) && (firstRealChange < 0 || i < firstRealChange));
  const secs = (t) => (result(t)?.at && t.at ? Math.max(0, (result(t).at - t.at) / 1000) : null);
  // Each part of a chained command (&&, ;, |) is judged alone, by its executable (provenance.mjs shellRuns): "npx tsc
  // --noEmit && grep T1 .waymark/memory.md" is a gate, `git commit -m "fix build"` is none. A part that writes Waymark's
  // own memory, or runs after a `cd` into a .waymark folder, is no gate even when its text says "build" or "tests".
  const parsed = new Map(), runsAll = (t) => { const c = cmdOf(t); if (!parsed.has(c)) parsed.set(c, shellRuns(c)); return parsed.get(c); }; // each command parsed once
  const runsOf = (t) => (shell(t) ? runsAll(t).filter((p) => !/\.waymark([\\/]|$)/.test(String(p.cd || '').replace(/["']/g, '')) && !/\.waymark[\\/]/.test(p.text)) : []);
  const gateCmd = (t) => runsOf(t).some((p) => p.gate);
  const testCmd = (t) => runsOf(t).some((p) => p.test);
  const output = (t) => String(t.said ?? (result(t)?.text || t.out || ''));
  // The exit of a shell call belongs to its last part of a kind when only '&&' follows it (a 0 exit passed it) or when it
  // is the last part (a non-0 exit is its own). → true (passed) / false (failed) / null (another part's exit: a pipe, a
  // `;`), and then a failure in its output decides.
  const exitFor = (t, kind) => {
    const all = runsAll(t), i = all.map((p) => p[kind]).lastIndexOf(true);
    if (i < 0) return null;
    return result(t)?.error || t.error ? (i === all.length - 1 ? false : null) : all.slice(i, -1).every((p) => p.sep === '&&') ? true : null;
  };
  const failedRun = (t, kind) => { const own = exitFor(t, kind); return own === false || (own === null && failOut(output(t))); };
  // The clean copies (git worktree) the task made, and the calls that run in one (runs.mjs): a run there shows a failure is
  // not this task's, or a spec red first; it is never the task's gate.
  const copies = copyPaths(allTools.filter(shell).map(cmdOf));
  const inCopy = (t) => shell(t) && inCopyCmd(cmdOf(t), copies);
  // Also apart: a gate or test run from a temp folder or from a place the hook cannot tell (runs.mjs): recorded, never held
  // against the task (an open failure: only evidence the hook can read counts).
  const apart = (t) => shell(t) && apartCmd(cmdOf(t), copies);
  // Test-first, per spec: a spec that adds cases (a new spec, or a new it()/test() in one) runs before the next code edit
  // after it was written; with code changed before it, that run must fail. A spec that only adjusts setup or mocks (a
  // refactor) only has to pass. A spec the shell wrote (cat > x.spec.ts <<EOF … && npm test) counts as written there.
  // Config, scaffolding made by commands (`ng new`, installs) and the spec itself are not the code it tests.
  const shellCode = (t) => shell(t) && changesProject(cmdOf(t)) && ((FILE_WRITES.test(cmdOf(t)) && namedInScript(cmdOf(t))) || shellTargets(cmdOf(t)) || []).some((f) => !SPEC.test(path.basename(f)) && !NOT_CODE.test(f) && !exempt(f) && /\.\w+$/.test(f)); // `sed -i … src/total.js` is a change of code as an edit is
  const specEditable = (t) => !denied(t) && ((codeEdit(t) && !SPEC.test(path.basename(fileOf(t))) && !isBarrel(t)) || shellCode(t)); // a barrel is no behavior: no spec fails before it
  const cases = (s) => (String(s || '').match(CASES) || []).length;
  const shellSpecs = (t) => (shell(t) ? [...cmdOf(t).matchAll(/(?:>>?|\btee(?:\s+-a)?)\s*["']?([^\s"'<>|;&]+)/g)].map((m) => m[1]).concat(FILE_WRITES.test(cmdOf(t)) ? namedInScript(cmdOf(t)) || [] : [], shellRuns(cmdOf(t)).filter((p) => /^\s*(?:sed|perl)\s/.test(p.text) && changesProject(p.text)).flatMap((p) => shellTargets(p.text) || [])).filter((f) => SPEC.test(path.basename(f))) : []); // a script that edits specs names them in its strings
  const specWrites = new Map(); // spec basename → { at: first write, adds: cases added }
  let casesRemoved = 0; // cases an edit took out of a spec: a spec that only moved them adds nothing new
  allTools.forEach((t, i) => {
    if (i < base || denied(t)) return;
    const add = (f, n) => { const k = path.basename(f).toLowerCase(), w = specWrites.get(k) || { at: i, adds: 0 }; w.adds += n; specWrites.set(k, w); };
    if (EDITS.test(t.name) && SPEC.test(path.basename(fileOf(t)))) {
      const inp = t.input || {}; // a new file, or an edit whose text is unknown, counts as adding cases
      casesRemoved += (inp.edits || [inp]).reduce((n, e) => n + (e.old_string === undefined ? 0 : Math.max(0, cases(e.old_string) - cases(e.new_string))), 0);
      add(fileOf(t), t.name === 'Write' ? cases(inp.content) || 1 : (inp.edits || [inp]).reduce((n, e) => n + (e.new_string === undefined ? 1 : Math.max(0, cases(e.new_string) - cases(e.old_string))), 0));
    } else for (const f of shellSpecs(t)) add(f, cases(cmdOf(t)) || 1);
  });
  const ranRed = (w) => {
    const next = allTools.findIndex((t, i) => i > w.at && specEditable(t)), codeFirst = allTools.some((t, i) => i >= base && i < w.at && specEditable(t));
    return allTools.some((t, i) => i >= w.at && testCmd(t) && (next < 0 || i < next) && !RUNNER_MISSING.test(output(t)) && (!codeFirst || failedRun(t, 'test')));
  };
  // a spec a script wrote (no call holds its text or its place): red when a run that names it failed
  const sawRed = (b) => allTools.some((t, i) => i >= base && testCmd(t) && failedRun(t, 'test') && !RUNNER_MISSING.test(output(t)) && (testTargets(cmdOf(t)).some((x) => path.basename(x) === b) || failedFiles(output(t)).some((x) => path.basename(x) === b)));
  const inWorktree = allTools.some((t, i) => i >= base && testCmd(t) && inCopy(t));
  // red-first is for new behavior: not for a spec that only moved its cases, nor for one an earlier turn of the task already changed
  const earlierSpecs = new Set((ctx.taskTools || []).filter((t) => !turn.tools.some((x) => x.id === t.id) && EDITS.test(t.name) && SPEC.test(path.basename(fileOf(t)))).map((t) => path.basename(fileOf(t)).toLowerCase()));
  const movedOnly = casesRemoved > 0 && [...specWrites.values()].reduce((n, w) => n + w.adds, 0) <= casesRemoved;
  // a spec that only moved (git mv, mv, Move-Item) and was never written is no new behavior
  const moved = new Set(turn.tools.filter(shell).flatMap((t) => [...String(cmdOf(t)).matchAll(/(?:^|[;&|(]\s*)(?:git\s+mv|mv|move|Move-Item)\s+(?:-\S+\s+)*\S+\s+(?:-Destination\s+)?(\S+)/gi)].map((m) => path.basename(m[1].replace(/["']/g, '')).toLowerCase())));
  const unproven = [...new Set(changed.filter((f) => SPEC.test(path.basename(f))).map((f) => path.basename(f)))]
    .filter((b) => { const w = specWrites.get(b.toLowerCase()); return !earlierSpecs.has(b.toLowerCase()) && (w ? w.adds > 0 && !ranRed(w) : !moved.has(b.toLowerCase()) && !sawRed(b)); });
  // A spec written after the code that never ran red cannot be seen red in the tree: recorded (the spec must still run green after it: the "spec changed after the
  // last test run" testigo), no clean copy asked (the user, 2026-11-18, failure 15: 43 of the 53 Tests ✘ of real use). A spec written first still owes its run before the code.
  const writtenAfterCode = (b) => { const w = specWrites.get(b.toLowerCase()); return !!w && allTools.some((t, i) => i >= base && i < w.at && specEditable(t)); };
  const afterCode = movedOnly ? [] : unproven.filter(writtenAfterCode);
  const redCandidates = unproven.filter((b) => !afterCode.includes(b));
  // a spec whose code is all new at HEAD has nothing to fail against in a clean copy: asked only when a proof would be owed, and looked up only then
  const codeNow = changed.filter((f) => !SPEC.test(path.basename(f)) && !NOT_CODE.test(f));
  const allNew = () => codeNow.length > 0 && codeNow.length <= 12 && codeNow.every((f) => ctx.newAtHead?.(f));
  const notRed = inWorktree || movedOnly || (redCandidates.length && allNew()) ? [] : redCandidates;
  // A failure of the environment (the command is not found), not of the code: no attempt, no failed gate.
  // A run that never happened: the tool is not installed, or the command was refused (a permission denied, a hook that stopped it).
  const envFail = (t) => /is not recognized as an internal or external command|command not found|not recognized as the name of a cmdlet|spawn \S+ ENOENT|permission to use .{1,40} (?:has been )?denied|doesn't want to proceed|hook error:|not allowed in this sandboxed run/i.test(String(result(t)?.text || t.out || '')) || RUNNER_MISSING.test(String(result(t)?.text || t.out || ''));
  // Docs: the same gate or test failing twice is retried only after consulting the docs (a docs call after the second
  // failure, before the next run of that command); retrying blind is how a wrong direction repeats.
  const cmdKey = (t) => cmdOf(t).replace(/\s+/g, ' ').trim();
  // An attempt is a run after a code change since the previous run of the same command; a first red run of a new spec,
  // a rerun with nothing changed and a failure of the environment are no failed attempts.
  const failedRuns = new Map(), lastRun = new Map();
  turn.tools.forEach((t, i) => {
    if (!runsOf(t).some((p) => p.gate || p.test)) return;
    const key = cmdKey(t), from = lastRun.has(key) ? lastRun.get(key) : -1;
    lastRun.set(key, i);
    const attempt = turn.tools.slice(from + 1, i).some((x) => specEditable(x) || shellChange(x));
    if (attempt && result(t)?.error && !envFail(t)) failedRuns.set(key, [...(failedRuns.get(key) || []), i]);
  });
  const retried = [...failedRuns].filter(([, at]) => at.length >= 2).map(([cmd, at]) => {
    const next = turn.tools.findIndex((t, i) => i > at[1] && shell(t) && cmdKey(t) === cmd);
    const lastAt = turn.tools.reduce((m, t, i) => (i > at[1] && shell(t) && cmdKey(t) === cmd ? i : m), -1); // ADR 0074: the run that ends it: passing means the task worked it out
    return { cmd, docs: turn.tools.some((t, i) => i > at[1] && (next < 0 || i < next) && DOCS(t)), late: next >= 0, fixed: lastAt >= 0 && !!result(turn.tools[lastAt]) && !result(turn.tools[lastAt]).error };
  });
  const gatesAfter = turn.tools.slice(Math.max(lastChange, lastCode) + 1).filter((t) => runsOf(t).some((p) => p.gate || p.test));
  // the first project gate that passed after the last change: a look before it counts for nothing (the typecheck goes before the eyes). A gate the machine could not run
  // (the tool is not installed) holds nothing back: -1. Infinity: none passed.
  // A turn that changed nothing waits for nothing (the gate was in the turn of the change); the machine's missing tool excuses the look only when no gate ran for real.
  const eyesGateAt = (from) => {
    if (from < 0) return -1;
    const after = turn.tools.map((t, i) => [t, i]).filter(([t, i]) => i > from && gateCmd(t) && !apart(t));
    const passed = after.find(([t]) => !failedRun(t, 'gate') && !envFail(t));
    return passed ? passed[1] : after.length && after.every(([t]) => envFail(t)) ? -1 : Infinity;
  };
  // UI: templates and styles, `.component.ts`, and a `.ts` with a sibling `.html` (Angular 20+ names drop the suffix)
  const ui = changed.some((f) => UI.test(f) || (/\.ts$/i.test(f) && !SPEC.test(path.basename(f)) && fs.existsSync(f.replace(/\.ts$/i, '.html'))));
  // a file touched only by comment-only edits (and by no shell change) is no code for the gate, the spec and the build
  const touched = new Map();
  for (const t of turn.tools) if (EDITS.test(t.name) && !exempt(fileOf(t))) touched.set(norm(fileOf(t)), (touched.get(norm(fileOf(t))) ?? true) && commentOnlyEdit(t));
  const shellTouched = turn.tools.some((t) => shell(t) && changesProject(t.input.command));
  const code = changed.filter((f) => !NOT_CODE.test(f) && !(touched.get(norm(f)) === true && !shellTouched));
  // the code files no review covered, in this turn or earlier in the same task (a follow-up that applies the review's
  // findings needs no second review)
  // The review is owed once, over the code of the whole task: the files of its earlier turns count with this turn's.
  const earlierCode = (ctx.taskTools || []).filter((t) => codeEdit(t) && !t.error && !turn.tools.some((x) => x.id === t.id)).map(fileOf);
  const codeTask = [...new Map([...code, ...earlierCode].map((f) => [norm(f), f])).values()];
  const turnLeft = unreviewed(turn.tools, codeTask, (t) => !!(result(t)?.error || t.error));
  const taskLeft = turnLeft.length ? unreviewed(ctx.taskTools || [], codeTask) : [];
  const reviewLeft = turnLeft.filter((f) => taskLeft.includes(f));
  // "build | none" holds for the project that declares it: code changed in another repo still needs its build
  const noBuild = !!ctx.noBuild && (!ctx.root || code.every((f) => inside(f, ctx.root)));
  // The choice window waiting for the user is the user's time, not the agent's (a question left open overnight would
  // make a 2-minute turn read hours): kept apart as userWait, out of minutes and the slowest step.
  const ASK = (t) => t.name === 'AskUserQuestion';
  const timed = turn.tools.filter((t) => secs(t) !== null && !ASK(t));
  const userWait = turn.tools.filter((t) => ASK(t) && secs(t) !== null).reduce((a, t) => a + secs(t), 0);
  const slowest = [...timed].sort((a, b) => secs(b) - secs(a))[0];
  // Minutes of work: the gaps between the turn's events, each capped (a session left idle for hours is not hours of work), without the choice window's.
  const IDLE_GAP = 10 * 60000;
  const workMs = !turn.startedAt ? null : (() => {
    const asks = turn.tools.filter((t) => ASK(t) && secs(t) !== null).map((t) => [t.at, result(t).at]);
    const stamps = [turn.startedAt, ...turn.tools.flatMap((t) => [t.at, result(t)?.at]).filter(Boolean), Date.now()].sort((a, b) => a - b);
    let ms = 0;
    for (let i = 1; i < stamps.length; i++) if (!asks.some(([x, y]) => x <= stamps[i - 1] && y >= stamps[i])) ms += Math.min(stamps[i] - stamps[i - 1], IDLE_GAP);
    return ms;
  })();
  const observed = {
    memory: {
      // Waymark's own memory (pack, memory, tasks, or reading .waymark/memory.md) or engram's search, if the user has it
      // or the hook handed the pack over at the first edit (docs/adr/0015)
      searched: (ctx.packed || 0) > 0 || before((t) => /mcp__engram__mem_(search|context)/.test(t.name) || waymarkCmd(t, 'pack|memory|tasks') || (t.name === 'Read' && /[\\/]\.waymark[\\/](memory|tasks)\.md$/.test(String(t.input.file_path || '')))),
      // searched only after the first change (the pack the block asks for): it no longer blocks, recorded late
      late: firstChange >= 0 && allTools.some((t, i) => i > firstChange && (/mcp__engram__mem_(search|context)/.test(t.name) || waymarkCmd(t, 'pack|memory|tasks'))),
      opened: before((t) => t.name === 'Read' && /[\\/]\.waymark[\\/]/.test(String(t.input.file_path || ''))),
      // by Edit/Write, or by any tool (a script run through the shell): memory.md changed during the turn and holds the
      // task ID of the Cierre heading
      written: turn.tools.some((t) => EDITS.test(t.name) && MEMORY_FILE.test(fileOf(t))) || memoryHolds(ctx.memoryFile, turn.startedAt, reply.match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(ID)?.[0]),
      saved: turn.tools.some((t) => /mem_(save|update|session_summary)/.test(t.name)),
      indexed: turn.tools.some((t) => /mem_(save|update)$/.test(t.name) && /^waymark\/tasks\//.test(String(t.input.topic_key || ''))),
    },
    procedure: { owner: dept.declared, read: [...new Set(procReads.map((t) => (where(t).match(/[\w.-]+[\\/]procedures\.md/) || ['procedures.md'])[0].replace(/\\/g, '/')).concat(procHanded ? [`${dept.declared}/procedures.md`] : []))], readBeforeChange: procBeforeChange, ...(procHanded ? { handed: true } : {}), ...(ctx.procHistory?.first ? { firstEditDept: ctx.procHistory.first.dept } : {}), ...(ctx.procHistory?.deliveries?.length ? { deliveries: ctx.procHistory.deliveries } : {}) },
    gates: gatesAfter.map((t) => ({ ...keepCmd(cmdOf(t)), s: secs(t) === null ? null : Math.round(secs(t)), error: !!result(t)?.error, ...(envFail(t) ? { env: true } : {}), ...(apart(t) ? { apart: true } : {}) })),
    tests: {
      specsChanged: changed.filter((f) => SPEC.test(path.basename(f))).map((f) => path.basename(f)), ranAfterLastSpec: lastSpec < 0 ? null : turn.tools.slice(lastSpec + 1).some(testCmd),
      // red: every spec that adds cases ran before the code after it, or a run in a clean copy (git worktree add … && … test)
      red: !notRed.length, ...(notRed.length ? { notRed } : {}), ...(afterCode.length ? { afterCode } : {}),
    },
    build: noBuild ? { none: ctx.noBuild } : null, // the project declares no build (memory.md Quality gates)
    gate: null, // the gate testigo's run: { by: agent | testigo, cmd, ok, s, from?, timedOut? }
    // testigo "sin secretos": the memory, the task's diff and commits (ctx.scanSecrets, testigos.mjs) and its mem_save calls;
    // where and which kind only, never the value
    secrets: secretHits([...(ctx.scanSecrets ? ctx.scanSecrets(changed) : []), ...turn.tools.filter((t) => /mem_(save|update)$/.test(t.name)).map((t) => ({ where: 'mem_save', text: `${t.input.title || ''}\n${t.input.content || ''}` }))]),
    // what reached the agent although no hook stopped it (docs/adr/0037): a sensitive path read, edited or named by a command, a secret in a result
    // the first choice window of an L2+ task judged on its options' attributes: risk, files or cost, one marked (docs/adr/0038)
    options: optionsLint(ctx.decisions, S.level),
    guarded: detectGuarded(turn.tools, { cwd: ctx.cwd, cfg: loadRisk(ctx.root, { session: ctx.session }), outputOf: output, denied }),
    chain: ctx.chain ? ctx.chain.ok : null,
    browser: { ui, tried: turn.tools.filter((t) => (t.name === 'Skill' && /^(browser-verify|run|ego-browser)$/.test(String(t.input.skill || ''))) || /browser|playwright|chrome/i.test(t.name) || (shell(t) && RUNS_EGO.test(cmdOf(t)))).map((t) => t.name === 'Skill' ? t.input.skill : shell(t) ? 'ego-browser' : t.name).slice(0, 5) },
    // the eyes (docs/adr/0047): browser calls that measured or clicked after the last change; the provider the machine has when none was used
    eyes: observeEyes(turn.tools, { from: Math.max(lastChange, lastCode), gateAt: eyesGateAt(Math.max(lastChange, lastCode)), isChange, provider: ctx.eyes?.provider || null, reply, allowed: [...(ctx.requests?.hosts || []), ...(ctx.memoryHosts || []), ...spokenHosts({ texts: ctx.taskPrompts || S.prompts, decisions: ctx.decisions, script: turn.tools.filter((t) => shell(t) && RUNS_EGO.test(cmdOf(t))).map(cmdOf).join('\n') })], skillSeen: !!ctx.eyes?.skillSeen, outOf: output }),
    // in this turn, or earlier in the same task: a follow-up that applies the review's findings needs no second review
    review: !reviewLeft.length,
    docs: turn.tools.filter(DOCS).length,
    retried: retried.map((r) => keepCmd(r.cmd).cmd), // commands that failed twice (the docs testigo)
    worktree: turn.tools.some(inCopy),
    branches: ctx.branches || {},
    evidence: null, // the Evidencia testigo: { claim, checkedAfter, cited, unbacked }
    time: { minutes: workMs === null ? null : Math.round(workMs / 6000) / 10, userWait: Math.round(userWait / 6) / 10, toolMinutes: Math.round(timed.reduce((a, t) => a + secs(t), 0) / 6) / 10, slowest: slowest ? { tool: slowest.name, what: (cmdOf(slowest) || fileOf(slowest) || String(slowest.input.skill || '')).replace(/\s+/g, ' ').slice(0, 100), s: Math.round(secs(slowest)) } : null },
  };
  return { shellChange, dept, procRe, lastIdx, lastCode, lastSpec, lastChange, result, firstRealChange, secs, runsOf, gateCmd, testCmd, output, exitFor, failedRun, apart, envFail, cmdKey, retried, ui, code, codeTask, reviewLeft, noBuild, ASK, observed };
}

// Testigo build: a build that passed in the repo of each changed code file, after the last code change in that repo.
// The git repository of a file with no process: the nearest folder with .git.
const repoOf0 = (f) => { const r = nearestRepo(path.dirname(f)); return r && fs.existsSync(path.join(r, '.git')) ? r : null; };
const besideByName = (f) => {
  const b = path.basename(f).replace(/\.\w+$/, '').toLowerCase(), dir = path.dirname(f);
  return [dir, path.join(dir, '__tests__')].flatMap((d) => { try { return fs.readdirSync(d).filter((n) => TEST_FILE.test(n) && n.toLowerCase().replace(/^test_/, '').replace(/[._](?:spec|test)?\.?\w+$/, '').replace(/[._](?:spec|test)$/, '') === b).map((n) => path.join(d, n)); } catch { return []; } });
};
function observeBuild(S) {
  const { changed, apart, code, ctx, exitFor, last, lastCode, lastIdx, output, runsOf, shellChange, turn } = S;
  // a stylesheet or a template with no binding is no logic: no spec can see it (jsdom does not compute layout), so none is asked for
  const logic = code.filter((f) => !styleOnly(f, turn.tools)), near = logic.length ? specsNear(logic) : null;
  // the tests of the piece itself (docs/adr/0097): by its imports at the close, by its name beside it while the agent works (no git process)
  const graphOf = new Map(), graph = (f) => { const r = repoOf0(f); if (!r) return null; if (!graphOf.has(r)) graphOf.set(r, importGraph(r)); return graphOf.get(r); };
  const byRepo = (files) => [...files.reduce((m, f) => { const g = graph(f); return g ? m.set(g, [...(m.get(g) || []), f]) : m; }, new Map())];
  const pieces = logic.filter((f) => !SPEC.test(path.basename(f)));
  const own = !pieces.length ? [] : ctx.quick ? pieces.flatMap(besideByName) : byRepo(pieces).flatMap(([g, l]) => testsOf(g, l));
  const affected = ctx.quick || !pieces.length ? [] : byRepo(pieces).flatMap(([g, l]) => affectedTests(g, l));
  const shared = ctx.quick ? '' : byRepo(changed).map(([g, l]) => sharedWhy(g, l)).find(Boolean) || '';
  const twins = ctx.quick || !changed.some((f) => TEST_FILE.test(f)) ? [] : byRepo(changed.filter((f) => TEST_FILE.test(f) && ctx.newAtHead?.(f))).flatMap(([g, l]) => secondSpec(g, l));
  // the last change a build has to follow: a spec edited after a passing build needs the spec run and the typecheck, not a new build
  const lastBuilt = lastIdx((t) => (codeEdit(t) && !SPEC.test(path.basename(fileOf(t)))) || shellChange(t));
  const committed = turn.tools.some((t) => shell(t) && /\bgit\b[^|;&\n]*\scommit\b/.test(bare(t)));
  // Testigo build: a build that passed (exit 0, or no failure in its output when its exit is another part's) in the repo of
  // each changed code file, after the last code change in that repo. Repos are known only for files and folders on disk:
  // an unknown one matches any build; a code change by shell names no repo and counts for every repo.
  const repoAt = ctx.repoOf || repoOf;
  // A build the shell ran in the background (a slow legacy build that outlives its call) is a pass only when what it printed shows success, read by a later call of
  // the turn (its output tool, or its output file): it counts from that read, and a launch nobody saw finish counts for nothing.
  const BG_OK = /<exit_code>\s*0\b|exit code:?\s*0\b|Build at:|[Cc]ompiled successfully|[Bb]uild succeeded|Application bundle generation complete|\bbuilt in \d/;
  const BG_BAD = /\bERROR in\b|Build failed|Failed to compile|<exit_code>\s*[1-9]/;
  const lostNotices = [];
  const finished = (t, i, ok = BG_OK) => {
    const launch = String(S.result(t)?.text || ''), id = launch.match(/\bID:\s*([\w-]+)/)?.[1], file = launch.match(/written to:?\s*(\S+)/i)?.[1];
    for (let j = i + 1; j < turn.tools.length; j++) {
      const u = turn.tools[j], said = `${u.input?.command || ''} ${u.input?.file_path || ''}`;
      if (!((id && (u.input?.bash_id === id || u.input?.task_id === id)) || (file && said.includes(file)))) continue;
      const out = output(u);
      if (ok.test(out) && !BG_BAD.test(out) && !failOut(out)) return j;
    }
    // Claude Code tells the agent not to read the file and sends a notice instead: a completed notice of this launch whose output file shows no failure
    // (read here, as the exit of a run piped to tail is tail's) is the pass; an exit 0 with no output at all is one too, as in the foreground.
    const note = (ctx.notifications || []).find((n) => n.status === 'completed' && ((t.id && n.toolUseId === t.id) || (id && n.taskId === id)));
    if (note?.file) {
      let out = null;
      try { out = fs.readFileSync(note.file).subarray(-65536).toString('utf8'); } catch { if (!lostNotices.includes(note.file)) lostNotices.push(note.file); } // the notice named a file that is no longer there: nothing to read, and the build stays owed
      if (out !== null && !BG_BAD.test(out) && !failOut(out) && (note.exit === 0 || ok.test(out))) return i;
    }
    return -1;
  };
  const builds = turn.tools.flatMap((t, i) => {
    if (apart(t) || !runsOf(t).some((p) => p.build)) return [];
    // ordered by its launch: what it built is the code as it stood then; the later read only says it succeeded
    const at = t.input?.run_in_background ? (finished(t, i) >= 0 ? i : -1) : (exitFor(t, 'build') ?? !failOut(output(t))) ? i : -1;
    if (at < 0) return [];
    return [...new Set(runsOf(t).filter((p) => p.build).map((p) => p.cd))].map((cd) => ({ i: at, repo: repoAt(cd && ctx.cwd ? path.resolve(ctx.cwd, winPath(cd)) : ctx.cwd) })); // one command can build several repositories
  });
  const codeRepos = [...new Set(code.filter((f) => !SPEC.test(path.basename(f))).map((f) => repoAt(path.dirname(f))))]; // a repository where only a spec changed runs it: there is nothing new to build
  const lastIn = (r) => lastIdx((t) => shellChange(t) || (codeEdit(t) && !SPEC.test(path.basename(fileOf(t))) && repoAt(path.dirname(fileOf(t))) === r));
  const builtAfter = (r) => { const last = lastIn(r); return builds.some((b) => b.i > (last < 0 ? lastBuilt : last) && (!b.repo || !r || b.repo === r)); };
  // a change no call shows (a script that named no file) has no place to count from: any build of the turn is its build
  const buildAfter = (lastCode >= 0 || code.length > 0) && (codeRepos.length ? codeRepos.every(builtAfter) : builds.some((b) => b.i > lastBuilt));
  // the repos still owed a build, by folder name: a task that changed two repos is told which one has none (a repo the hook cannot tell is not named)
  const buildMissing = codeRepos.length > 1 ? codeRepos.filter((r) => r && !builtAfter(r)).map((r) => path.basename(String(r).replace(/\\/g, '/'))) : [];
  return { near, own, affected, shared, twins, logic, committed, buildAfter, buildMissing, lostNotices, finished, styleOnlyChange: code.length > 0 && !logic.length };
}

// Testigo evidence (docs/adr/0025, 0026): an Evidencia "observada" needs a check after the last change, and each fact it cites is looked up in the tool calls.
function observeEvidence(S) {
  const { changed, ctx, denied, lastChange, observed, output, reply, result, runsOf, turn } = S;
  const hasCierre = CIERRE.test(reply);
  // Testigo evidence (docs/adr/0025): an Evidencia "observada" needs a check after the last change (a read, a search, a
  // run; a commit, a push, a question or a skill load checks nothing), and each fact it cites (`backticks`, 84/84, exit 0,
  // a hash) is looked up in the task's tool calls since the last close. A fact no call shows is "sin respaldo": scored,
  // never blocking (an honest paraphrase may not match).
  const evidText = hasCierre ? field(reply, 'Evidencia') || '' : '';
  const claim = /^\s*observad/i.test(evidText) ? 'observada' : /^\s*inferid/i.test(evidText) ? 'inferida' : null;
  const onlyGit = (t) => runsOf(t).length > 0 && runsOf(t).every((p) => /^git\s+(add|commit|push|tag)\b/.test(p.text.trim()));
  // a failing run is a check too (it saw the state); a call a hook or the user's permission stopped saw nothing
  const stopped = (t) => denied(t) && /hook error|PreToolUse:|doesn't want to proceed|user (?:denied|rejected)|Permission to use \S+ (?:has been|was) denied/i.test(output(t));
  const checks = (t) => !/^(AskUserQuestion|Skill|TodoWrite|ToolSearch|EnterPlanMode|ExitPlanMode)$/.test(t.name) && !EDITS.test(t.name) && !stopped(t) && !(shell(t) && onlyGit(t));
  const cited = evidenceFacts(evidText);
  // where a fact can be backed: the calls' inputs and outputs, never the text the agent wrote itself (its edits)
  const flat = (x) => String(x || '').toLowerCase().replace(/\\/g, '/').replace(/\s+/g, ' ');
  const calls = cited.length ? [...turn.tools, ...(ctx.stretchTools || [])].filter((t) => !EDITS.test(t.name)).map((t) => ({ name: String(t.name || ''), input: flat(Object.values(t.input || {}).filter((v) => typeof v === 'string').join(' ')), out: String(result(t)?.raw || result(t)?.text || t.out || '') })) : [];
  const hay = calls.map((c) => `${c.input} ${flat(c.out)}`).join('\n');
  const shellRan = (bad) => turn.tools.slice(lastChange + 1).some((t) => shell(t) && !stopped(t) && !!(result(t)?.error || t.error) === bad); // exit codes: after the last change
  // file:line is also backed by a call that named the file and printed that line without the file's name: grep -n of one
  // file ("45:"), its context lines ("45-") and Read ("45→", "45\t")
  const lineShown = (f) => {
    const m = f.match(/^(?:.*[\\/])?([^\\/\s:]+\.\w+):(\d+)(?:[-–](\d+))?$/);
    if (!m) return false;
    const at = new RegExp(`(?:^|\\n)\\s*${m[2]}(?:[:\\t→-])`);
    const named = new RegExp(`(?:^|[\\s/"'=])${esc(m[1].toLowerCase())}(?![\\w.-])`); // login.ts, never auth-login.ts
    // a range ("1334-1362"): the call printed its first line and its last
    const first = Number(m[2]), last = Number(m[3] || m[2]);
    const endAt = (c) => last === first || new RegExp(`(?:^|\\n)\\s*${last}(?:[:\\t→-])`).test(c.out);
    return calls.some((c) => named.test(c.input) && at.test(c.out) && endAt(c));
  };
  // a path is also backed by a call whose command named its folder and whose output printed its name (ls dir | tail -1)
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pathShown = (f) => {
    const m = flat(f).match(/^(.+)\/([^/\s]{3,})$/);
    if (!m) return false;
    const name = new RegExp(`(?:^|[\\s/"'=])${esc(m[2])}(?![\\w.-])`);
    return calls.some((c) => c.input.includes(m[1]) && name.test(flat(c.out)));
  };
  // Open failure (docs/adr/0026): a fact the hook cannot find in the literal form it was cited is looked up in the forms a
  // person writes it: a command with its quoted path ("waymark.mjs" check), a phrase whose words one call holds together
  // (the tool's name, its input and its output), pass/total (84/84) from "tests 84 … pass 84", a file name whose stem a
  // call printed (bf28ce5b.jsonl, the stem listed).
  const unquoted = (s) => flat(s).replace(/["'`\\]/g, ''); // a result stored as JSON has its quotes escaped
  const unquotedHay = unquoted(hay);
  const wordsTogether = (f) => {
    const words = unquoted(f).toLowerCase().split(/[\s:,;]+/).filter((w) => w.length > 1);
    return words.length >= 2 && words.length <= 6 && calls.some((c) => { const h = unquoted(`${c.name} ${c.input} ${c.out}`).toLowerCase(); return words.every((w) => new RegExp(`(?<![\\w.-])${esc(w)}(?![\\w-])`).test(h)); });
  };
  const ratioShown = (f) => {
    const m = f.match(/^(\d+)\/(\d+)$/);
    if (m && calls.some((c) => new RegExp(`Executed\\s+${m[1]}\\s+of\\s+${m[2]}\\b`, 'i').test(c.out))) return true; // Karma: "Executed 5 of 5 SUCCESS"
    if (m && m[1] === m[2] && calls.some((c) => new RegExp(`\\b${m[1]}\\s+(?:pass(?:ed)?|✓)`, 'i').test(c.out))) return true; // all of them passed: "8 passed" says 8/8
    // a filtered summary (`| grep "^ℹ (pass|fail)"`) shows "pass 275 · fail 0" with no total: 275/275 when nothing failed; "pass 233 · fail 2" is no 233/233
    if (m && m[1] === m[2] && calls.some((c) => new RegExp(`\\bpass(?:ed)?\\D{0,8}${m[1]}\\b`, 'i').test(c.out) && /\bfail(?:ed|ures?)?\D{0,8}0\b/i.test(c.out) && !/\b(?:fail(?:ed|ures?)?|cancelled|skipped)\D{0,8}[1-9]/i.test(c.out))) return true; // a cancelled or skipped test did not pass
    return !!m && calls.some((c) => new RegExp(`(?:pass(?:ed)?|✓|ok)\\D{0,8}${m[1]}\\b|\\b${m[1]}\\s+(?:pass(?:ed)?|✓)`, 'i').test(c.out) && new RegExp(`(?:tests?|total)\\D{0,8}${m[2]}\\b|\\b${m[2]}\\s+(?:tests?|total)`, 'i').test(c.out));
  };
  const stemShown = (f) => { const m = flat(f).match(/^(?:.*\/)?([\w-]{7,})\.\w{1,6}$/); return !!m && hay.includes(m[1]); };
  // A command is looked up as a person writes it: W for the waymark script, with or without npx / pnpm exec / pnpm run, or as the package script that holds it
  // (`ng build` is what `pnpm run build` ran). An identifier (a route, a CSS variable, a host, a file name, a parameter, a permission key) is no command: it is
  // checked against what the task wrote and the files it changed, not against what a command printed.
  const COMMANDISH = /^(?:W|node|npx|pnpm|npm|yarn|bun|bunx|git|tsc|eslint|vitest|jest|ng|nest|python3?|pytest|cargo|go|dotnet|mvn|gradle|make|docker|curl|ls|cat|grep|rg|sed|awk|find|echo|cd|rm|cp|mv|mkdir|bash|sh|pwsh|powershell|php|bundle|rake|rails|terraform|kubectl|gh)\b/;
  const scripts = (() => { try { return JSON.parse(fs.readFileSync(path.join(ctx.root || '', 'package.json'), 'utf8')).scripts || {}; } catch { return {}; } })();
  const editsText = flat(turn.tools.filter((t) => EDITS.test(t.name)).map((t) => [t.input?.content, t.input?.new_string, ...(t.input?.edits || []).map((e) => e.new_string)].filter(Boolean).join(' ')).join(' '));
  const names = new Set(changed.map((f) => path.basename(f).toLowerCase()));
  const viaScript = (f) => Object.entries(scripts).some(([n, body]) => String(body).includes(f) && new RegExp(`(?:run|npm|pnpm|yarn)\\s+${esc(n)}\\b`).test(hay));
  const variants = (f) => [f.replace(/^W\s+/, 'waymark.mjs '), f.replace(/^(?:pnpm|npm|yarn|bun)\s+(?:exec\s+|run\s+|dlx\s+)?/, ''), f.replace(/^(?:npx|bunx|pnpm exec)\s+/, '')].filter((v) => v !== f);
  const identifier = (f) => !COMMANDISH.test(f) && !/^(?:\d+\/\d+|exit(?: code)? \d+|[0-9a-f]{7,40})$/i.test(f);
  const backedId = (f) => editsText.includes(flat(f)) || names.has(path.basename(f).toLowerCase());
  const backed = (f) => { const e = f.match(/^exit(?: code)? (\d+)$/i); return e ? (e[1] === '0' ? shellRan(false) : shellRan(true) || hay.includes(`exit code ${e[1]}`)) : hay.includes(flat(f)) || unquotedHay.includes(unquoted(f)) || lineShown(f) || pathShown(f) || wordsTogether(f) || ratioShown(f) || stemShown(f) || variants(f).some((v) => hay.includes(flat(v)) || unquotedHay.includes(unquoted(v))) || viaScript(f) || (identifier(f) && backedId(f)); };
  observed.evidence = claim && { claim, checkedAfter: turn.tools.slice(lastChange + 1).some(checks), cited: cited.length, unbacked: cited.filter((f) => !backed(f)).slice(0, 5) };
  return { hasCierre };
}

// The skips the user quoted (Tests, Review), validated against their own words.
function readSkips(S) {
  const { ctx, prompts, reply } = S;

  // ---- Each step of the routine contract (waymark/routine.json): does it apply, did it pass, why not ----
  const chosenLabels = (ctx.decisions || []).flatMap((x) => String(x.chosen).split(',')).map(plain).filter(Boolean);
  const skip = {}, extras = [];
  for (const f of ['Tests', 'Review']) {
    const s = userSkip(reply, f, prompts, chosenLabels, ctx.userWords);
    if (s === 'ok') skip[f] = true;
    else if (s?.earlier) { // their words, said before this task or written as a rule: it counts, and the record says where from
      skip[f] = true;
      if (!/preferences\.md|Conventions/.test(s.earlier)) extras.push(`${f}: skip quoted as the user's ("${s.quote}") comes from ${s.earlier}, not from this task's prompts (recorded, not blocked): if it is their standing way of working, write it in preferences.md (the user decides)`);
    } else if (s?.short) extras.push(`${f}: skip quoted as the user's ("${s.quote}") is too short: quote at least 3 of their words`);
    else if (s) extras.push(`${f}: skip quoted as the user's ("${s.quote}") but those words are not in the user's messages nor an option they picked`);
  }
  return { skip, extras };
}

// The exception lines of a reply.
function readExceptions(S) {
  const { reply } = S;
  // The exception lines (docs/adr/0012, 0095): Tests: no (<why>), Build: no, Ojos: no, Secretos: no, no comprobado (<why>). They say what could not be done and why, so the
  // step is ⚠ with that reason, never ✔ (nothing ran to prove it) and never left open. No hook blocks a close any more, so there is no block to wait for. → the line, or undefined.
  const exc = reply;
  const excLine = (re) => exc.match(re)?.[0]?.trim().slice(0, 160);
  const noComp = excLine(/no comprobado \(.{3,}\)/i), testsNo = excLine(/Tests:\s*no \(.{3,}\)/i), testsSame = excLine(/Tests:\s*(?:igual|sin cambios?|same) \(.{3,}\)/i), buildNo = excLine(/Build:\s*no \(.{3,}\)/i), secretsNo = excLine(/Secretos:\s*no \(.{3,}\)/i), eyesNo = excLine(/Ojos:\s*no \(.{3,}\)/i);
  const excepted = {};
  return { noComp, testsNo, testsSame, buildNo, secretsNo, eyesNo, excepted };
}

// Testigo decision: the user's answer in the choice window came before the first change.
function decisionWitness(S) {
  const { ASK, allTools, ctx, observed } = S;
  // Testigo decision: the user's answer in the choice window, never the agent's restatement of it. ✔ when the first
  // answered question of the task came before its first change; each answer is recorded with its position, and a later
  // question does not count against it. An edit the gate denied changed nothing. Measured on the stretch since the last
  // close (a follow-up's own question is not measured against its parent's first change); the review still counts
  // across the whole task.
  const taskTools = ctx.stretchTools?.length ? ctx.stretchTools : ctx.taskTools?.length ? ctx.taskTools : allTools;
  const changedFile = (t) => !t.error && ((EDITS.test(t.name) && !exempt(fileOf(t))) || (shell(t) && changesProject(t.input.command)));
  const firstTaskChange = taskTools.findIndex(changedFile);
  const firstAsk = taskTools.findIndex((t) => ASK(t) && !t.error);
  for (const x of ctx.decisions || []) {
    const i = x.callId ? taskTools.findIndex((t) => t.id === x.callId) : -1;
    if (i >= 0) x.position = firstTaskChange >= 0 && i > firstTaskChange ? 'after' : 'before';
  }
  const decision = [];
  let lateDecision = false;
  // an L1 with one real way says it in a `Camino:` line before its first change, and owes no window (one response fewer, each re-reading the context)
  const turnChange = (S.turn?.tools || []).findIndex(changedFile);
  const earlierChange = firstTaskChange >= 0 && firstTaskChange < taskTools.length - (S.turn?.tools?.length || 0); // changed in an earlier turn: a Camino now comes after it
  const camino = Number(S.level) === 1 && !earlierChange && caminoSaid(S.turn, turnChange < 0 ? Infinity : turnChange);
  // what the agent decided by itself, said in a "Decidí: <what> ← <why>" line in any turn of the task or in the reply (docs/adr/0080): the user can refute it
  const said = [...(ctx.taskTexts || []), ...(S.turn?.texts || []), S.reply || ''].join('\n'), decided = [...new Set(decidedIn(said))];
  if (observed && decided.length) observed.decided = decided.slice(0, 12).map((t) => maskSecrets(t).slice(0, 200));
  if (ctx.decisions && !ctx.decisions.length && !camino && !decided.length) decision.push('the task says no decision: write what you decided as "Decidí: <what> ← <why>", one line each, so the user can refute it, and ask in the choice window only what is theirs (it cannot be undone, it leaves the machine, it changes behavior not asked for, or no option is clearly better)');
  else if (ctx.decisions && !decided.length && firstAsk >= 0 && firstTaskChange >= 0 && firstAsk > firstTaskChange) lateDecision = true;
  // The findings the review reported are the items foreseen; the windows that follow are the items offered (point 32): a finding no window names was decided by the agent
  // alone. A finding counts as offered when its file (and line, when it names one) appears in a question or an option of a window asked after the report.
  const reported = taskTools.findIndex((t) => /(^|__)ReportFindings$/.test(t.name) && (t.input?.findings || []).length && !(t.input.findings || []).some((f) => f.outcome));
  if (reported >= 0) {
    const foreseen = taskTools[reported].input.findings, asked = taskTools.slice(reported + 1).filter((t) => ASK(t) && !t.error).map((t) => JSON.stringify(t.input || {})).join(' ');
    const offered = (f) => { const base = String(f.file || '').split(/[\\/]/).pop(); return !!base && asked.includes(f.line ? `${base}:${f.line}` : base); };
    const listed = (f) => { const base = String(f.file || '').split(/[\\/]/).pop(); return !!base && said.includes(f.line ? `${base}:${f.line}` : base); }; // applied or left by the agent, and told to the user
    const left = foreseen.filter((f) => !offered(f) && !listed(f));
    if (observed) observed.options = { missing: [], ...(observed.options || {}), foreseen: foreseen.length, offered: foreseen.length - left.length };
    if (left.length) decision.push(`the review reported ${foreseen.length} finding(s) and ${left.length} never reached the user (${left.slice(0, 4).map((f) => (f.line ? `${f.file}:${f.line}` : f.file)).join(', ')}): apply the ones with a clear fix and list every one with its file:line as "Decidí: <applied | left> <file:line> ← <why>"; ask only the ones that need the user's judgement`);
  }
  return { decision, lateDecision, camino };
}

// Testigo gate: the exit of the agent's last gate after its last code change, and the tests that failed after it.
function gateWitness(S) {
  const { apart, cmdKey, code, ctx, envFail, excepted, exitFor, failedRun, gateCmd, lastCode, lastSpec, noComp, observed, output, secs, testCmd, turn } = S;
  // Testigo gate: the exit of the agent's last gate after its last code change; with none, the repo typecheck the hook
  // re-runs (ctx.rerun, testigos.mjs: 40 s, never the full build). A test that failed after the last code change (and did
  // not pass in a later run) leaves it ✘ too, whatever ran after it. A failing gate blocks once; "no comprobado (<why>)"
  // says the failure is not this task's.
  const gate = [];
  const redTests = [];
  if (lastCode >= 0 || code.length) { // a change no call shows (a script that named no file) has no place to count from: the whole turn is read
    const mine = turn.tools.slice(lastCode + 1).filter((t) => gateCmd(t) && !envFail(t) && !apart(t)).pop(); // a gate that never ran checked nothing; a run in the clean copy is not the task's
    const rerun = () => { const r = ctx.rerun ? ctx.rerun(code) : null; return r && { by: 'testigo', ...r }; };
    // The exit is the gate's only when nothing but '&&' follows it, or it is the last part: "build | grep -i error" exits 1
    // on a clean build and "tsc; echo done" exits 0 on a red one. Otherwise a failure in its output decides, then the
    // hook's own typecheck (none: not held against it).
    const own = mine ? exitFor(mine, 'gate') : null;
    const agentRun = mine && { by: 'agent', ...keepCmd(cmdOf(mine)), ok: own ?? true, s: secs(mine) === null ? null : Math.round(secs(mine)) };
    // a repo with no typecheck the hook can run (Rails, plain JS): a test that passed after the last code change is its gate
    const greenTest = () => { const t = turn.tools.slice(lastCode + 1).filter((x) => testCmd(x) && !envFail(x) && !apart(x)).pop(); return t && !failedRun(t, 'test') ? { by: 'agent', test: true, ...keepCmd(cmdOf(t)), ok: true, s: secs(t) === null ? null : Math.round(secs(t)) } : null; };
    const run = !mine ? rerun() || greenTest() : own !== null ? agentRun : failOut(output(mine)) ? { ...agentRun, ok: false } : rerun() || { ...agentRun, exitNotTheGate: true };
    observed.gate = run || null;
    // a run in a clean copy (git worktree) is meant to fail: it shows a failure is not this task's, or a spec red first
    const after = turn.tools.map((t, i) => [t, i]).filter(([t, i]) => i > lastCode && testCmd(t) && !envFail(t) && !apart(t));
    // a red the output names file by file (a suite that flaked under load) is cleared by a later green run of each file it names, run alone
    // (a run narrowed to one case by -t, --grep or -k proves nothing about the file)
    const narrowed = (x) => /(?:^|\s)(?:-t|-k|--grep|--testNamePattern|--test-name-pattern)(?:[=\s]|$)/.test(cmdOf(x));
    const flaked = (t, i) => { const files = failedFiles(output(t)); return files.length > 0 && files.every((f) => after.some(([x, j]) => j > i && !failedRun(x, 'test') && !narrowed(x) && testCovers(testTargets(cmdOf(x)), [f]))); };
    const known = (t) => { const files = failedFiles(output(t)); return !!ctx.baseline?.length && files.length > 0 && files.every((f) => ctx.baseline.some((b) => path.basename(b) === path.basename(f))); }; // every file it names already failed before any task
    for (const [t, i] of after) if (failedRun(t, 'test') && !known(t) && !flaked(t, i) && !after.some(([x, j]) => j > i && (cmdKey(x) === cmdKey(t) || (!narrowed(x) && testCovers(testTargets(cmdOf(x)), testTargets(cmdOf(t))))) && !failedRun(x, 'test'))) redTests.push(keepCmd(cmdKey(t)).cmd);
    observed.tests.failed = redTests;
    const none = 'no typecheck, lint or build ran after the last code change';
    // a gate the agent tried and the machine could not run (the tool is not installed): not a failure of the code, and not "nothing ran"
    const tried = turn.tools.slice(lastCode + 1).filter((t) => gateCmd(t) && envFail(t) && !apart(t)).pop();
    const missing = run?.unavailable || (!run && tried ? (cmdKey(tried).split(/\s+/)[0] || 'the tool') : null);
    const cannot = (cmd) => `the gate could not run here (${cmd}; ${missing} is not available or the run was refused): write "no comprobado (<why>)" and say what to run where it is installed, or install it and run it`;
    // the Cierre already says the task could not be finished and why (`Resultado: bloqueado (<why>)`): that is the exception
    const partial = String(S.reply || '').match(/Resultado:\s*bloqueado\s*\((.{3,}?)\)/i)?.[0] || null;
    if (missing) { if (noComp || partial) excepted.gate = noComp || partial; else gate.push(cannot(run?.cmd || cmdKey(tried).slice(0, 100))); }
    else if (!run) gate.push(`${none}${ctx.rerun ? ' and the repo has no typecheck the hook can run (memory.md Quality gates, package.json, tsconfig)' : ''}: run the project's gate once now (the full one at the end, per repo)`);
    else if (run.timedOut) gate.push(`${none} and the repo typecheck (${run.cmd}) took over 40 s: run the project's gate yourself once now`);
    else if (!run.ok && noComp) excepted.gate = noComp;
    else if (!run.ok) gate.push(`the gate after the last code change failed (${(run.by === 'agent' && failingPart(run.cmd, output(mine))) || run.cmd}${run.by === 'testigo' ? ', re-run by the hook' : ''}): fix it and run it again, or write "no comprobado (<why>)" if the failure is not this task's`);
    if (redTests.length && (noComp || ctx.testsBroken)) excepted.gate = noComp || `baseline: tests broken at HEAD (${ctx.testsBroken})`; // a project that declares its tests already broken: not this task's failure
    else if (redTests.length) gate.push(`a test after the last code change failed (${redTests.join(' | ').slice(0, 700)}): fix it and run it again, or write "no comprobado (<why>)" if the failure is not this task's`);
  }
  if (lastSpec >= 0 && !observed.tests.ranAfterLastSpec) gate.push('a spec changed after the last test run: run that spec again');
  // nothing of the project can run on this machine: said with its reason, never as something the task left undone. A check that did run and failed stays.
  if (ctx.noDeps && gate.length && !redTests.length && observed.gate?.by !== 'agent') { excepted.gate ||= NO_DEPS; gate.length = 0; }
  return { gate, redTests };
}

// Testigo cierre: the Cierre block, its fields and its task ID.
function cierreWitness(S) {
  const { changed, ctx, hasCierre, reply } = S;
  const cierre = [];
  let renamed = null;
  if (!hasCierre) cierre.push('the "## Cierre · <task ID>" block (Resultado · Evidencia · Aprendido)');
  else {
    if (!field(reply, 'Resultado')) cierre.push('Resultado: hecho | bloqueado (<why>)');
    if (!field(reply, 'Evidencia')) cierre.push('Evidencia: observada <what you saw> | inferida de <source> (check: <one line for the user>)');
    if (!field(reply, 'Aprendido') || /^ninguno/i.test(field(reply, 'Aprendido'))) cierre.push('Aprendido: <the task\'s line for the next session, ≤200 characters line> (never "ninguno")');
    if (ctx.ids) {
      const id = reply.match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(ID)?.[0];
      // The ID the prompt handed is the one the record keeps : a heading with no ID, a recorded one or one never offered blocks nothing and is rewritten
      // (the record says idBy: hook and keeps what was claimed), so a reply after a block never has to repeat a Cierre for an ID. A follow-up ID the ask did not
      // earn, or whose task's files this turn never touches, is a new task: recorded under the new ID, not blocked.
      if (id && validId(id, ctx.ids)) { const why = followUpFails(id, changed, ctx); if (why) renamed = { from: id, to: ctx.ids.next, why }; }
    }
    // L2+: the ask kept as numbered items (the Pedido line, ctx.pedido); the Cierre answers each one, and "hecho" cannot stand over a ✘ (docs/adr/0038)
    const answers = pedidoAnswers(reply);
    // the numbered items of the ask are answered by the Cierre's Pedido line, or by its tasks when each subtask is done: the plan divided the ask into them
    const mine = subtasksOf(reply, taskNumber(S)), done = mine.length >= 2 && mine.every((s) => s.state === 'done');
    if (Number(S.level) >= 2 && ctx.pedido?.length >= 2 && !done) cierre.push(...askedGaps(ctx.pedido, answers, field(reply, 'Resultado').match(/^\p{L}+/u)?.[0]));
    // no task closes parcial: a gap of the work is finished now (an L2/L3 task is one task), a gap only the user can close is hecho with it named, and what cannot be finished is bloqueado
    const o = /^parcial\b/i.test(field(reply, 'Resultado')) ? outcome(reply, ctx.pedido, answers, S.level, ctx.owned, S.win) : null;
    if (o && o.result === 'parcial' && !o.cause) cierre.push('Resultado: parcial leaves work undone: finish it now (the steps of one task are done in that task, then code-review, then the one Cierre); a step only your user can do (restart the API, sign in to the ego tab) is asked in this turn and waited for, with no Cierre until they say it is done; a migration is asked in the choice window and on a yes you run it; if something outside prevents it write "bloqueado (<why>)"');
  }
  return { cierre, renamed };
}

// The user asked for the screen: words in a prompt of the task, or a screenshot or a design link in the request (ADR 0056).
const askedEyes = (S) => asksEyes(S.prompts) || (S.ctx.requests?.images || 0) + (S.ctx.requests?.hosts?.length || 0) > 0;

// The conditions routine.json names in `when`, from what ran, never from words.
function whenOf(S) {
  const { changed, code, committed, ctx, level, near, noBuild, observed, redTests, retried, shellChange, skip, turn, ui } = S;
  const eyesAsked = askedEyes(S);
  // the review is due for a risk that can be named (docs/adr/0101): the one the plan names, or a sensitive path (routine.json risk); any other change is recorded as omitted
  const risk = reviewRisk({ code: S.codeTask, changed: [...changed, ...S.codeTask], named: S.judgement?.risk, lines: editedLines(ctx.taskTools?.length ? ctx.taskTools : turn.tools, shellChange), cfg: loadRisk(ctx.root) });
  // the review waits for the turn that closes the task: a Cierre that says parcial or bloqueado, or an L3 plan with a step ahead, is not that turn
  const deferred = risk.review && taskOpen(S.reply);
  // what is owed once at the end (the suite, the build, the red proof, the look) is not owed by a task the Cierre leaves unfinished: the turn that closes it owes it
  const closes = !/^\s*(?:parcial|bloqueado)\b/i.test(CIERRE.test(String(S.reply || '')) ? field(S.reply, 'Resultado') : '');
  const when = {
    riskyCode: risk.review && !deferred,
    engram: !!ctx.engram, code: code.length > 0, build: closes && code.some((f) => !SPEC.test(path.basename(f))) && !noBuild, ui, specNear: !!near || S.own.length > 0 || (!!ctx.noTests && S.logic.some((f) => !SPEC.test(path.basename(f)))),
    affectedDue: closes && !skip.Tests && S.affected.length > 0 && !(level === 3 || !!S.shared), commit: committed && !!ctx.commits,
    // from what ran, never from words: a gate failed twice, the judged gate failed, a spec and code changed
    repeatedFailure: retried.length > 0, gateFailed: observed.gate?.ok === false || redTests.length > 0,
    specAndCode: closes && observed.tests.specsChanged.length > 0 && code.some((f) => !SPEC.test(path.basename(f))),
    push: false, // the notes testigo is judged after the record, when the hook pushes them (notesBlock)
    // docs/adr/0097: the whole suite only at the end of an L3, or when something shared changed; how many files changed says nothing. The subtasks only when the task declared them
    fullSuite: closes && code.length > 0 && !ctx.noTests && (Number(level) === 3 || !!S.shared),
    subtasksDeclared: declaredSubtasks(S).length > 0,
    planned: closes && S.codeTask.length > 0 && judgementDue(S.judgement), // a judgement left out with its reason is a decision, not a gap: the record keeps the reason
    decides: Number(level) >= 2 || (ctx.decisions || []).length > 0 || !!observed.decided?.length || S.camino || S.decision.some((w) => /finding\(s\)/.test(w)), // an L1 with nothing to decide owes no decision
    recalled: observed.memory.searched || observed.memory.late, // the memory is the hook's to hand: one it could not hand is written down, never held against the task
    docsNamed: closes && !!S.drift && S.drift.stale.length + S.drift.touched.length > 0,
    eyesDue: closes && eyesDue({ provider: observed.eyes?.provider, ui, level: Number(level), changed, asked: eyesAsked }), // a seen change at L2+, or an L1 of styles and templates with no spec, a browser to look with, and the user asked for the screen
  };
  return { when, risk, reviewDeferred: deferred };
}
// The task is still open in this turn's Cierre: its result is parcial or bloqueado, or the plan has a step ahead. No Cierre yet is not open: the review is listed with the rest.
export { pendingSteps };
export const taskOpen = (reply) => CIERRE.test(String(reply || '')) && (/^\s*(?:parcial|bloqueado)\b/i.test(field(reply, 'Resultado')) || pendingSteps(field(reply, 'Aprendido')));

// Testigo procedure: the owner department loaded and its procedures.md read.
function procedureWitness(S) {
  const { ctx, dept, observed, procRe, routed } = S;
  const procedure = [];
  let unhanded = false;
  if (routed === 'Q') procedure.push('routed as a question (Q) but changed project files');
  if (!dept.declared) procedure.push('no owner department was invoked: invoke the owner dept-* skill (its SKILL.md) first');
  else if (!dept.invoked.includes(dept.declared)) procedure.push(`${dept.declared} owns the open task but was never invoked`);
  else if (!observed.procedure.read.some((p) => procRe.test(p))) {
    // no call of the task was a change the pre-tool hook could see (a script wrote the files): it handed nothing, and that is the hook's, not the task's
    unhanded = !procedure.length && S.changed.length > 0 && !S.agentFiles.size;
    if (!unhanded) procedure.push(`${dept.declared}/procedures.md never read (a search with no match does not count)`);
  }
  // a Node repo's clean copy installs its own modules from the store (copyInstall, stack.mjs), never through a link
  const copyStep = ctx.copyInstall ? ` → in the copy: ${ctx.copyInstall}, with CI=true in its environment (from the store, no network, no prompt; never a junction to the repo's node_modules: the package manager can purge it through the link)` : '';
  return { procedure, copyStep, unhanded };
}

// The parent task's number, from the Cierre's heading or the ID the hook handed.
const taskNumber = (S) => Number(String(S.reply || '').match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(ID)?.[2] || S.ctx.ids?.next?.match(ID)?.[2] || 0);
// The subtasks the task declared before its Cierre ("Subtareas: T<n>.1 … · T<n>.2 …" in the agent's own text, never in the Cierre block).
const declaredSubtasks = (S) => subtasksOf((S.turn?.texts || []).filter((t) => !CIERRE_HEAD.test(String(t).replace(/\*\*|__/g, ''))).join('\n'), taskNumber(S));
// Testigo subtasks: each declared subtask is answered in the Cierre as done; an open or failed one leaves the parent parcial.
function subtasksWitness(S) {
  const declared = declaredSubtasks(S);
  if (!declared.length) return [];
  const answered = subtasksOf(S.reply, taskNumber(S));
  if (!answered.length) return [`the subtasks declared (${declared.map((d) => d.id).join(', ')}) are not answered in the Cierre: add a "Subtareas: ✔${declared[0].id} … · ✔${declared.at(-1).id} …" line (✔ done, ▶ open, ✘ failed)`];
  const state = new Map(answered.map((a) => [a.id, a.state]));
  const left = declared.filter((d) => state.get(d.id) !== 'done');
  return left.length ? [`subtarea(s) not done: ${left.map((d) => `${d.id} (${state.get(d.id) || 'not answered'})`).join(', ')}: finish them in this task, or say it in Resultado (parcial)`] : [];
}
// The whole suite run again where it was already green, with nothing changed in between: time spent for the same answer (docs/adr/0084). Read per command and folder; a
// run after a change, after a red one, of another suite or in a clean copy is no waste. Said, never owed. The count of the task's whole runs goes in the record.
export function suiteOverrun(S) {
  const { apart, envFail, failedRun, runsOf, shellChange, testCmd, turn } = S, green = new Set();
  let wasted = 0, runs = 0, here = ''; // here: the folder an earlier call left the shell in
  for (const t of turn.tools) {
    if (EDITS.test(t.name) || shellChange(t)) green.clear();
    const from = here, moved = shell(t) ? shellRuns(cmdOf(t)).map((p) => p.text.match(/^(?:cd|pushd|set-location|sl)\s+(?:-Path\s+)?["']?([^"']+?)["']?$/i)?.[1]).filter(Boolean).pop() : null;
    if (moved) here = norm(moved);
    if (!testCmd(t) || envFail(t) || apart(t) || !runsWholeSuite(cmdOf(t))) continue;
    runs++;
    const ended = !t.input.run_in_background && !(S.result(t)?.error || t.error); // a run cut by its time or sent to the background said nothing yet
    const keys = runsOf(t).filter((p) => p.test && runsWholeSuite(p.text)).map((p) => `${p.cd ? norm(p.cd) : from}|${path.basename(String(p.text).match(/\b(vitest|jest|rspec|pytest|karma|mocha|playwright|test\S*)\b/)?.[1] || p.text)}`);
    if (keys.length && keys.every((k) => green.has(k))) wasted++;
    if (!ended || failedRun(t, 'test')) keys.forEach((k) => green.delete(k)); else keys.forEach((k) => green.add(k));
  }
  if (S.observed?.tests && runs) S.observed.tests.suiteRuns = runs;
  return wasted ? [`the whole suite ran again ${wasted} time(s) with nothing changed since it passed: run only the tests of what changed while working, and the suite once at the end`] : [];
}
const SUITE_OK = /\bfail(?:ed|ures?)?\s*:?\s*0\b|\b0 fail(?:ed|ures?)\b|\bclean\b|Tests?:?\s+\d+ passed|^\s*OK\b/im; // what a suite prints when it passed
// Testigo suite: the project's whole suite after the last code change, owed at the end of an L3 or when something shared changed (docs/adr/0097); the related tests of a task or subtask are not it.
function suiteWitness(S) {
  const { lastCode, testCmd, envFail, apart, failedRun, turn } = S;
  if (!S.when?.fullSuite) return [];
  const after = turn.tools.map((t, i) => [t, i]).filter(([t, i]) => i > lastCode && testCmd(t) && !envFail(t) && !apart(t) && runsWholeSuite(cmdOf(t)));
  if (after.some(([t, i]) => t.input?.run_in_background && S.finished(t, i, SUITE_OK) >= 0)) return []; // launched after the last change, and its end was seen green
  const runs = after.filter(([t]) => !t.input?.run_in_background).map(([t]) => t);
  if (!runs.length && after.length) return ['the whole suite was launched in the background after the last code change and nothing shows it passed: wait for its notice, or read its output'];
  if (!runs.length) return [`the whole suite was not run after the last code change: this task owes it once, at its end (${Number(S.level) === 3 ? 'an L3' : S.shared}); the related tests of each subtask are not it`];
  const last = runs.at(-1);
  return failedRun(last, 'test') ? [`the whole suite failed after the last code change (${keepCmd(cmdOf(last)).cmd}): fix what it names and run it again`] : [];
}

// One function per testigo: what it says is missing. routine.json decides which apply at the level and which block.
const RELATED = /\bvitest\s+related\b|--findRelatedTests\b|--changedSince\b|--changed\b/; // the runner itself finds the tests of what changed
const covers = (target, file) => { const t = norm(target).replace(/^\.\//, ''), f = norm(file); return !!t && (f.endsWith(`/${t}`) || f.includes(`/${t}/`) || (/[*]/.test(t) && f.includes(`/${t.split('*')[0]}`))); };
const turnRan = (S) => S.turn.tools.some((t, i) => i > S.lastCode && S.testCmd(t) && !S.envFail(t) && !S.apart(t) && !S.failedRun(t, 'test'));
// The same command failed before the first change of code and passed after the last one → the command, or null. A gate is no such check: it says the code compiles.
const redGreen = (S) => {
  const runs = S.turn.tools.map((t, i) => [t, i]).filter(([t]) => shell(t) && !S.gateCmd(t) && !S.envFail(t)), bad = (t) => !!(S.result(t)?.error || t.error), first = S.turn.tools.findIndex((t) => (codeEdit(t) && !SPEC.test(path.basename(fileOf(t)))) || S.shellChange(t));
  const hit = runs.find(([t, i]) => i < (first < 0 ? S.lastCode : first) && bad(t) && runs.some(([x, j]) => j > S.lastCode && !bad(x) && S.cmdKey(x) === S.cmdKey(t)));
  return hit ? keepCmd(cmdOf(hit[0])).cmd : null;
};
const WITNESS = {
  decision: (S) => S.decision,
  gate: (S) => S.gate,
  suite: (S) => suiteWitness(S),
  subtasks: (S) => subtasksWitness(S),
  judgement: (S) => { if (S.judgement?.skipped) S.excepted.judgement = S.judgement.skipped; return judgementGaps(S.judgement); },
  documented: (S) => driftWitness(S),
  cierre: (S) => S.cierre,
  evidence: (S) => {
    const { observed } = S;
    return observed.evidence?.claim === 'observada' && !observed.evidence.checkedAfter ? ['Evidencia says "observada" but no tool call checked the state after the last change (a commit, a push or a question checks nothing): check it now (run, read or test what changed), or write it as "inferida de <source> (check: <one line for the user>)"'] : [];
  },
  memory: (S) => {
    const { observed } = S;
    return observed.memory.searched || observed.memory.late ? [] : ['the project memory was not handed'];
  },
  review: (S) => {
    const { ctx, observed, reviewLeft, skip } = S;
    // a batch that only applies the findings of a review the user asked to fix needs one review of what that batch changed, not another whole round
    const delta = (ctx.decisions || []).some((d) => d.source === 'prompt') ? ' — one delta review of only the files this batch changed: the findings were already reviewed' : '';
    return skip.Review || observed.review ? [] : [`code changed and no review ran: run code-review after the code change, or ${WAYMARK_CMD} review <files> where the agent has no code-review, naming the code files not reviewed yet (${reviewLeft.slice(0, 4).map((f) => path.basename(f)).join(', ')}${reviewLeft.length > 4 ? '…' : ''})${delta}`];
  },
  build: (S) => {
    const { buildAfter, buildMissing, buildNo, ctx, excepted, styleOnlyChange } = S;
    // a legacy stack's build takes minutes and a stylesheet or a template with no binding is what it would only re-compile: a styles-only change owes none there
    return buildAfter ? [] : buildNo ? (excepted.build = buildNo, []) : ctx.legacy && styleOnlyChange ? (excepted.build = 'legacy stack: a styles-only change needs no full build', []) : [`L2+ with code: run the build once now, after the last change, in ${buildMissing?.length ? `the repo that has none: ${buildMissing.join(', ')}` : 'the repo of the changed code'} (or write Build: no (<why>) if the project has none)`];
  },
  eyes: (S) => {
    const { eyesNo, excepted, observed } = S;
    if (eyesNo) { excepted.eyes = eyesNo; return []; }
    const login = observed.eyes.login && !S.changed.some((f) => /login|sign-?in|auth/i.test(path.basename(f))); // a task that builds the login page measures it on purpose
    return [...eyesGaps({ ...observed.eyes, login }, observed.eyes.provider, S.ctx.slug ? eyesDir(S.ctx.slug, S.ctx.ids?.next) : null), ...(login ? [] : referenceGaps(observed.eyes, S.ctx.requests))]; // on the sign-in page there is nothing to compare yet // the look after the last change, and the answer to the references the user sent
  },
  docs: (S) => {
    const { retried } = S;
    return retried.filter((r) => !r.docs && !r.late).map((r) => `the same command failed twice (${r.cmd.slice(0, 80)}): consult the docs (library-docs, or the installed package's types/source) before running it again`);
  },
  procedure: (S) => S.procedure,
  spec: (S) => {
    const { excepted, near, observed, skip, testsNo } = S;
    if (skip.Tests || observed.tests.specsChanged.length) return [];
    // the function does the same as before (a refactor, a text): its tests are the proof, untouched and green after the change
    if (S.testsSame && S.own.length && turnRan(S)) { observed.tests.same = S.testsSame; return []; }
    if (S.ctx.noTests) { // the smallest proof a project with no tests can give: a check that failed before the change and passes after it
      const proof = redGreen(S);
      if (proof) { observed.tests.check = proof; return []; }
      return testsNo ? (excepted.spec = testsNo, []) : ['this project has no tests: prove the change with the smallest check its version allows, with nothing installed: a script that fails before the change and passes after it, run with the same command (or the exact steps by hand: "Tests: no (<what was seen before and after>)")'];
    }
    if (S.own.length) return testsNo ? (excepted.spec = testsNo, []) : [`${S.own.slice(0, 3).map((f) => path.basename(f)).join(', ')} already covers what changed and was not touched: update it to what the function does now, or add its case there; if the function does the same, run it and write "Tests: igual (<why>)"; or write Tests: no (<why no spec can cover it>)`];
    return testsNo ? (excepted.spec = testsNo, []) : [`${near} sits next to the changed code and no spec was added or changed: add or update it and run it, or write Tests: no (<why no spec can cover it>)`];
  },
  affected: (S) => {
    const { affected, excepted, testsNo } = S;
    const ran = S.turn.tools.map((t, i) => [t, i]).filter(([t, i]) => i > S.lastCode && S.testCmd(t) && !S.envFail(t) && !S.apart(t) && (t.input?.run_in_background ? S.finished(t, i, SUITE_OK) >= 0 : !S.failedRun(t, 'test'))).map(([t]) => t);
    if (ran.some((t) => runsWholeSuite(cmdOf(t)) || RELATED.test(cmdOf(t)))) return [];
    const targets = ran.flatMap((t) => testTargets(cmdOf(t))), left = affected.filter((f) => !targets.some((x) => covers(x, f)));
    if (!left.length) return [];
    const root = S.ctx.root || '', only = left.map((f) => path.relative(root, f).replace(/\\/g, '/')), cmd = S.ctx.related?.(S.logic.filter((f) => !SPEC.test(path.basename(f))).map((f) => path.relative(root, f).replace(/\\/g, '/')));
    if (S.ctx.noDeps && !ran.length) return (excepted.affected = testsNo || NO_DEPS, []);
    return testsNo ? (excepted.affected = testsNo, []) : [`the affected tests did not run after the last code change: ${only.slice(0, 5).join(', ')}${only.length > 5 ? ` (+${only.length - 5}, all by \`W affected\`)` : ''}${cmd ? `; run ${cmd}` : ''}`];
  },
  red: (S) => {
    const { copyStep, excepted, observed, testsNo } = S;
    if (observed.tests.red) return [];
    if (testsNo) return (excepted.red = testsNo, []);
    const only = S.ctx.related?.(observed.tests.notRed.slice(0, 4));
    return [`a spec that adds cases (${observed.tests.notRed.slice(0, 4).join(', ')}) never ran before the code it tests: show it red now in a clean copy (${WAYMARK_CMD} copy HEAD${copyStep} → copy the changed spec there → run only it${only ? `: ${only}` : ''}; it must fail → ${WAYMARK_CMD} copy --remove <path>), or write "Tests: no (<why it cannot fail first>)"`];
  },
  preexisting: (S) => {
    const { copyStep, ctx, excepted, noComp, observed, redTests } = S;
    const baseline = ctx.testsBroken && redTests?.length && observed.gate?.ok !== false ? `baseline: tests broken at HEAD (${ctx.testsBroken})` : null; // only tests failed, and the project says they already do
    return observed.worktree ? [] : noComp || baseline ? (excepted.preexisting = noComp || baseline, []) : [`the gate after the last change failed: if it is not this task's, show the same failure in a clean copy now (${WAYMARK_CMD} copy HEAD${copyStep} → rerun the failing command there → ${WAYMARK_CMD} copy --remove <path>), or write "no comprobado (<why>)"`];
  },
  trailer: (S) => {
    const { ctx } = S;
    return ctx.commits?.length || ctx.trailered?.length ? [] : ['a commit made this turn without the trailer "Waymark-Task: <task ID>"'];
  },
  secrets: (S) => {
    const { excepted, observed, secretsNo } = S;
    return !observed.secrets.length ? [] : secretsNo ? (excepted.secrets = secretsNo, []) : [`a secret-like value in ${observed.secrets.slice(0, 3).map((h) => `${h.where}${h.line ? `:${h.line}` : ''} (${h.kind})`).join(', ')}: remove it (and rotate it if it is real), or write "Secretos: no (<why>)" when it is a fake value in a test or fixture`];
  },
  chain: (S) => {
    const { ctx } = S;
    return ctx.chain && !ctx.chain.ok ? [`provenance.jsonl chain broken at record ${ctx.chain.at + 1}: ${ctx.chain.note ? 'its git note is missing or was edited (a rebase or amend leaves the note on the old commit)' : ctx.chain.anchor ? `the log no longer holds a line anchored in git (refs/notes/waymark-anchor): it was rewritten or cut; a removal the user asks for goes through ${WAYMARK_CMD} forget` : 'an earlier record was edited or deleted'} (check: ${WAYMARK_CMD} testigos)`] : [];
  },
};
function failsOf(S) {
  return { fails: Object.fromEntries(Object.entries(WITNESS).map(([id, witness]) => [id, witness(S)])) };
}

// The steps of the routine contract (waymark/routine.json): does each apply, did it pass, why not.
function composeSteps(S) {
  const { askedRepos, changed, ctx, dept, excepted, extras, fails, firstRealChange, lateDecision, level, observed, outsideRepos, renamed, reply, retried, risk, when, win } = S;
  // an L2+ that changes files outside the repo (a reinstall, a copy into the agent's folder) still answers the window first; an L1, a push or the repo's own cache does not
  const outsideL2 = Number(level) >= 2 && (S.turn?.tools || []).some((t) => shell(t) && !t.error && changesProject(t.input.command) && writesOutside(t.input.command, ctx.cwd || process.cwd()));
  // what the user left out in their words (Tests | Review: omitido (usuario: "…")) and nobody did all the same: neither done nor owed
  const leftOut = (id) => (id === 'spec' && S.skip.Tests && !observed.tests.specsChanged.length) || (id === 'review' && S.skip.Review && !observed.review);
  const steps = ROUTINE.testigos.map((s) => {
    const lacked = (ctx.lacks || []).includes(s.id); // the agent has no capability for it (docs/adr/0009): not applicable
    // a task that changed no project file (a push, a commit, an install the user asked for): the user's order is the
    // decision, so the choice window does not apply, and with no first edit there is no pack to hand over (docs/adr/0017);
    // the pre-tool gate still stops file changes first
    const ordered = (s.id === 'decision' || s.id === 'memory' || s.id === 'procedure') && !changed.length && !(s.id === 'decision' && outsideL2) || (s.id === 'procedure' && S.unhanded); // nothing was changed: the procedure guides no change, so none is owed (a task with no file never got one handed)
    const applies = s.levels.includes(level) && (!s.when || when[s.when]) && !lacked && !ordered;
    const why = applies ? fails[s.id] || [] : [];
    return { id: s.id, label: s.label, enforce: s.enforce, owed: !!s.owed, applies, pass: applies ? !why.length : null, why, baseWhy: why.length, ...(applies && !why.length && excepted[s.id] ? { exception: excepted[s.id] } : {}), ...(applies && !why.length && leftOut(s.id) ? { omitted: true } : {}), ...(lacked ? { na: ctx.agent || 'agent' } : {}) };
  });
  const missing = steps.filter((s) => s.applies && s.owed).flatMap((s) => s.why); // what the close lacks (ADR 0067): recorded and suggested, never a block
  const findings = [...steps.filter((s) => s.applies && !s.owed).flatMap((s) => s.why), ...extras];
  const dec = steps.find((s) => s.id === 'decision');
  if (lateDecision && dec?.applies) findings.push('the first choice-window question came after the task\'s first change (recorded, not held against it: a question is asked when it comes up)');
  const ev = steps.find((s) => s.id === 'evidence');
  if (ev?.applies && ev.pass && observed.evidence?.unbacked.length) { // a fact no tool call shows: a ⚠, never blocked
    const why = `Evidencia cites what no tool call of the task shows (sin respaldo): ${observed.evidence.unbacked.join(' · ').slice(0, 160)}`;
    ev.warn = why; findings.push(why);
  }
  const docsStep = steps.find((s) => s.id === 'docs'), blind = retried.filter((r) => !r.docs && r.late);
  if (docsStep?.applies && blind.length) { // already retried without docs: too late to undo, so recorded, not blocked
    const why = blind.map((r) => `the same command failed twice and ran again without docs (${r.cmd.slice(0, 80)})`);
    findings.push(...why);
    if (!blind.every((r) => r.fixed)) { docsStep.pass = false; docsStep.unfinished = true; docsStep.why = [...docsStep.why, ...why]; } // ADR 0074: ✔ when the task got it passing, ⚠ when it ended without passing, never ✘
  }
  if (changed.length && !observed.memory.searched) findings.push('the hook handed no project memory for this change: it named no file the hook could find (recorded, not the task\'s)');
  if (S.unhanded) findings.push(`the hook handed no ${dept.declared}/procedures.md: a script changed the files out of its sight (recorded, not the task's)`);
  const launched = (S.turn?.tools || []).filter((t) => t.name === 'Agent' || t.name === 'Task');
  const judged = [...(S.turn?.tools || []), ...(ctx.stretchTools || [])].some((t) => t.name === 'Skill' && /(?:^|:)judgement$/.test(String(t.input?.skill || ''))); // the skill that asks for its two agents is their permission (docs/adr/0081)
  if (launched.length && !ctx.subagents && !judged) findings.push(`a sub-agent was launched (${launched.length}) and the user wrote no "Subagents: yes" line (memory.md Conventions or preferences.md): the model works alone by default (recorded, not blocked)`);
  const due = changed.length && CIERRE.test(String(reply || '')) && !taskOpen(reply) && !ctx.commits?.length ? (ctx.forCommit ? ctx.forCommit(changed, S.full) : changed) : []; // what the user keeps out of git is not asked for
  if (due.length && !commitsSuggested(reply).length) findings.push('no commits suggested in the Cierre (a "Commits sugeridos:" list): list the commits the finished functions call for, each with its files and message, and ask the user which to make (recorded, not blocked)');
  const loose = outsideCommits(due, commitsSuggested(reply));
  if (loose.length) findings.push(`${loose.length} changed file(s) in no suggested commit (${loose.slice(0, 5).map((f) => path.basename(f)).join(', ')}): add them to the commit of their function, or give them their own (recorded, not blocked)`);
  for (const c of bangShell(reply, ctx.shell)) findings.push(`a command handed with "!" is written for the other shell (this session's is ${ctx.shell}): "${c}"`);
  if (observed.eyes?.offHost) findings.push(`an eyes call opened a page that is not local nor the design link the user wrote (${observed.eyes.offHost}): it does not count as the look of the change`);
  findings.push(...suiteOverrun(S));
  if (S.raised) findings.push(`an L1 with the risk of an L2 (${S.raised}): judged as the L1 it said (recorded, not the task's)`);
  const left = (S.judgement?.points || []).filter((p) => p.state === 'failed');
  if (left.length) findings.push(`point(s) of the judgement left open: ${left.map((p) => `${p.id} ✘ ${p.evidence}`).join(' · ').slice(0, 300)}`);
  if (Number(level) === 3 && S.judgement?.risk && S.judgement.judges === 1) findings.push(`the plan of an L3 names a risk (${S.judgement.risk}) and had one judge: two see more where a mistake is hard to undo`);
  const proc = steps.find((s) => s.id === 'procedure');
  if (proc?.applies && proc.pass && firstRealChange >= 0 && !observed.procedure.readBeforeChange) { // read only once blocked: too late to guide the change
    const why = 'the owner\'s procedures.md section was read after the task\'s first change';
    proc.pass = false; proc.why = [why]; findings.push(why);
  }
  if (win?.failed.length) findings.push(`the Cierre marks ✘ what the user chose in the window: ${win.failed.slice(0, 3).map((x) => `"${x.slice(0, 60)}"`).join(' · ')}`);
  if (win?.twoActions.length) findings.push(`a label the user chose holds two actions (apply and run, delete and deploy…): the Cierre must say which of them was done: ${win.twoActions.slice(0, 3).map((x) => `"${x.slice(0, 60)}"`).join(' · ')}`);
  if (outsideRepos.length) findings.push(`changed a repository the Pedido does not name (Repos:): ${outsideRepos.slice(0, 3).join(', ')}`);
  // one ego space per task (points 15 and 2): closed by the agent when the task is complete, resumed (not opened anew) while it is not; a look in the card, never a block
  const spaces = observed.eyes?.spaces || [];
  if (spaces.some((x) => x.finished) && taskOpen(reply)) findings.push('the ego space was closed while the task is still open (recorded, not blocked): the agent closes it once, in the last round of a complete task');
  if (observed.eyes?.single) findings.push(`${observed.eyes.single} of ${observed.eyes.calls} rounds of the browser did one action each (recorded, not blocked): chain the known steps in one round (browser-verify → modes/explore.md, scripts/walk.mjs)`);
  if (observed.eyes?.provider === 'ego' && observed.eyes.skillRead === false) findings.push('ego was run without reading its own skill first (`ego-browser skill`; recorded, not blocked): the skill says how a space is taken, resumed and closed');
  if (spaces.length && (observed.eyes.returns || 0) <= 1 && DOUBT.test(String(reply).match(/(?:Evidencia|Aprendido):[^\n]*/gi)?.join('\n') || '')) findings.push('the Cierre names a doubt or an assumption and ego was looked at once (recorded, not blocked): a doubt about a design, a flow or what an action does is answered by going back to ego in the same space, not by guessing');
  if (spaces.length > 1) findings.push(`ego was opened ${spaces.length} times in one task (${spaces.map((x) => x.name).slice(0, 4).join(', ')}; recorded, not blocked): one space per task, resumed for a doubt`);
  if (observed.options?.phased?.length) findings.push(`the first choice window offers only a phase of the ask (recorded, not blocked): an L2+ ask is built whole in one task, so the window offers the whole ask with its decisions: ${observed.options.phased.slice(0, 2).join(' · ')}`);
  if (observed.options?.missing.length) findings.push(`the first choice window does not mark exactly one option (Recommended) (recorded, not blocked): ${observed.options.missing.slice(0, 3).join(' · ')}`);
  if (observed.guarded?.length) findings.push(guardedLine(observed.guarded)); // detected after the fact: recorded in the chain, never blocked
  if (S.twins?.length) findings.push(`a new test file for a piece that already had one (${S.twins.slice(0, 3).map((x) => `${path.basename(x.file)}: ${path.basename(x.had)}`).join(', ')}; recorded, not blocked): a change of a function updates its test or adds a case there`);
  if (observed.tests?.afterCode?.length) findings.push(`a spec written after the code (${observed.tests.afterCode.slice(0, 4).join(', ')}) cannot be seen red in the tree (recorded, not blocked): no clean copy is asked, and the spec must run green after it`);
  if (ROUTINE.fallback) findings.push('waymark/routine.json missing or invalid: checked with the minimal catalog (decision, gate, Cierre)');
  const otherFailed = observed.gates.filter((g) => g.error && !g.env && !g.apart && g.cmd !== observed.gate?.cmd); // the judged gate is the gate testigo's
  if (otherFailed.length) findings.push(`a command after the last change failed: ${otherFailed.map((g) => g.cmd.slice(0, 60)).join(' | ')}`);
  if (S.lostNotices?.length && !S.buildAfter) findings.push(`a background build's notice named an output file that is gone (${S.lostNotices.map((f) => path.basename(String(f))).join(', ')}): the build cannot be credited from it, so run it again in the foreground (or read its result before the file is removed)`);
  // ADR 0068: a testigo says what happened. ✘ is a proof that ran and failed (the gate or a test, a secret) or one the task broke after the fact (a late window); a proof that was
  // never finished (no gate ran, no review, no build, a field missing) is ⚠: not counted as a ✔, not a failure, and never a block. What was missing stays in `why`, the record and the suggestion.
  for (const st of steps) {
    if (!st.applies || st.pass !== false || st.why.length !== st.baseWhy || st.id === 'secrets' || ((st.id === 'gate' || st.id === 'suite') && st.why.some((w) => /failed/.test(w)))) continue;
    st.unfinished = true; // `pass` stays false for the gaps; evaluate() reads it as ⚠
  }
  const omitted = omittedOf(S, steps);
  return { level, declared: S.lineLevel === 0 && S.explicitL0 ? 0 : S.lineLevel || null, changed, reply, missing, findings, steps, dept, observed, ...(S.plan ? { plan: S.plan } : {}), renamed, win, askedRepos, ...(omitted ? { omitted } : {}), ...(ctx.ids ? { ids: { next: ctx.ids.next, followUp: ctx.offered === undefined ? ctx.ids.followUp : ctx.offered } } : {}) };
}

// The review a small, plain change skips is recorded with its reason, so the record says why nothing blocked.
function omittedOf(S, steps) {
  const r = steps.find((s) => s.id === 'review');
  const out = r && !r.applies && S.codeTask.length && S.level >= 2 && !r.na ? { Review: S.reviewDeferred ? 'al cierre de la tarea: este turno la deja abierta (resultado parcial o pasos pendientes)' : `riesgo bajo (${S.risk.reason})` } : {};
  // a seen change with no browser to look with (ego, a declared Playwright, the agent's panel): said, never blocked
  if (S.ui && S.level >= 2 && !S.observed.eyes.provider && askedEyes(S)) out.Ojos = 'sin navegador (ni ego-browser, ni panel del agente, ni Playwright declarado, ni Chrome, Edge o Chromium): la pantalla no se pudo mirar';
  return Object.keys(out).length ? out : null;
}

// → null (no project files changed, L0) or { level, changed, reply, missing[] (blocks), findings[] (recorded), dept, observed }.
// The turn is observed once (observeTurn); each testigo is a function of what was observed (S) and routine.json says which
// apply at the level and which block (docs/adr/0026).
// A shell call that changes files and then runs a gate in the same command is two calls, in order: the change and the check after it (runs.mjs
// splitAtChange). The second keeps the call's id, so its result and exit are the check's; the first has none.
export function splitShellCalls(tools, results = {}) {
  return (tools || []).flatMap((t) => {
    const s = shell(t) ? splitAtChange(cmdOf(t)) : null;
    if (!s) return [t];
    const said = outputByPart(results?.[t.id]?.text || t.out, ...s.map((c) => shellRuns(c).filter((p) => p.test).length));
    return [{ ...t, id: `${t.id}#change`, input: { ...t.input, command: s[0] }, ...(said ? { out: said[0] } : {}) }, { ...t, input: { ...t.input, command: s[1] }, ...(said ? { said: said[1] } : {}) }];
  });
}
// The output of a command that ran its tests before its change and again after it, shared between the two: each run closes with its summary line, so the last ones are of the
// runs after the change. What stands between both summaries may be the detail of the first failure: only what a compiler or a linter prints there is kept for the second.
// → [before, after], or null when there is nothing to tell apart.
const RUN_END = /^\s*(?:(?:ℹ|#) fail \d+|Tests:?\s+.*\d+ (?:passed|failed)|=+ .*\b(?:passed|failed)\b.* in [\d.]+s|\d+ examples?, \d+ failures?)/;
const CHECK_OUT = /error TS\d+|error\[E\d+\]|Found [1-9]\d* errors?\b|✖ [1-9]\d* problems?/;
function outputByPart(text, before, after) {
  if (!before || !after) return null;
  const lines = String(text || '').split(/\r?\n/), ends = lines.flatMap((l, i) => (RUN_END.test(l) ? [i] : []));
  if (ends.length < after) return null;
  const k = ends.length - after, first = k ? ends[k - 1] + 1 : 0;
  const part = (l) => [...l, ...(l.some((x) => /^✖ failing tests:/.test(x)) ? ['ℹ fail 1'] : [])].join('\n'); // node's heading of the failures, when a `tail` cut its summary
  return [part(lines.slice(0, ends[k])), part([...lines.slice(first, ends[k]).filter((l) => CHECK_OUT.test(l)), ...lines.slice(ends[k])])];
}

// The fact that says an L1 had the risk of an L2, over the whole task: its code files (a spec is proof, not risk) and the lines its calls edited in them.
function raisedLevel(turn, ctx, agentFiles, denied) {
  const isCode = (f) => !NOT_CODE.test(f) && !SPEC.test(path.basename(f)), edits = [...new Map([...(ctx.stretchTools || []), ...turn.tools].map((t) => [t.id || t, t])).values()].filter((t) => EDITS.test(t.name) && !denied(t) && !exempt(fileOf(t)) && isCode(fileOf(t)));
  const code = [...new Set([...agentFiles, ...edits.map((t) => norm(fileOf(t)))])].filter(isCode);
  return code.length ? raisedBy({ code, lines: editedLines(edits), cfg: loadRisk(ctx.root) }) : '';
}
// The plan of the task and its judgement, from its calls and its points (lib/plan.mjs). An L1 has one only when its plan names a risk.
const SEES_AGENTS = new Set(['claude']); // the agents whose transcript shows each sub-agent launched
function judgedPlan(S) {
  const { ctx, denied, observed, raised, reply, turn } = S;
  if (raised) observed.raised = raised;
  const tools = ctx.stretchTools?.length ? ctx.stretchTools : turn.tools, texts = [...new Set([...(ctx.taskTexts || []), ...turn.texts])].filter((t) => !CIERRE_HEAD.test(String(t).replace(/\*\*|__/g, '')));
  const isCode = (t) => (codeEdit(t) && !denied(t)) || (shell(t) && !t.error && changesProject(t.input.command) && (shellTargets(t.input.command) || []).some((f) => /\.\w+$/.test(f) && !NOT_CODE.test(f))); // an install or a new folder is no code yet
  const planText = (name) => { try { return fs.readFileSync(path.join(ctx.root || ctx.cwd || '', '.waymark', 'orders', `${name}.md`), 'utf8'); } catch {} try { return fs.readFileSync(path.join(ctx.root || ctx.cwd || '', '.waymark', 'plans', `${name}.md`), 'utf8'); } catch { return ''; } };
  const found = judgementOf({ tools, texts, reply, subtasks: subtasksOf(texts.join('\n'), taskNumber(S)).length, isCode, sees: SEES_AGENTS.has(ctx.agent), planText });
  // the plan itself, for whoever goes on with the task: its file, or what the chat said that holds its parts
  const file = tools.map((t) => String(t.input?.file_path || t.input?.command || '').match(PLAN_FILE)?.[1]).filter(Boolean).map(planText).filter(Boolean).pop();
  const plan = maskSecrets((file || texts.map(plainRoute).filter((t) => /^[ \t#*]*(?:Subtareas|Plan|Tareas|Encontrado|Juicio)\b/im.test(t)).join('\n')).replace(/<!--[\s\S]*?-->|^Waymark →.*$/gm, '').trim()).slice(0, 3000);
  const judgement = Number(S.level) >= 2 || found?.risk ? found : null;
  if (Number(S.level) < 2 && !judgement) return { judgement: null };
  if (judgement) observed.judgement = judgement;
  return { judgement, ...(plan ? { plan } : {}), ...(file ? { planFile: file } : {}) };
}

// The documentation that still names what the task took away (lib/drift.mjs, docs/adr/0092), from the diffs the secrets testigo read.
function driftOf(S) {
  const { changed, ctx, full, observed, turn } = S;
  if (!ctx.diffs?.length) return { drift: null };
  let drift = null;
  try { drift = docDrift({ diffs: ctx.diffs, changed }); } catch { return { drift: null }; }
  const said = drift.stale.length ? saidNoDocs([...new Set([...(ctx.taskTexts || []), ...turn.texts, S.planFile || '', full])]) : [];
  drift.excused = [...new Set(drift.stale.map((s) => excusedBy(s.doc, said)?.line).filter(Boolean))];
  drift.stale = drift.stale.map((s) => ({ ...s, ...(excusedBy(s.doc, said) ? { excused: true } : {}) }));
  if (drift.stale.length) observed.documentation = { stale: drift.stale.slice(0, 20), touched: drift.touched.slice(0, 20) };
  return { drift };
}
// Testigo documented: each document left naming what is gone, once per name, with its line.
function driftWitness(S) {
  const left = (S.drift?.stale || []).filter((s) => !s.excused);
  if (!left.length) { if (S.drift?.excused?.length) S.excepted.documented = S.drift.excused.join(' · ').slice(0, 200); return []; }
  const list = left.slice(0, 5).map((s) => `${s.doc}:${s.line} ${s.kind === 'args' ? `shows ${s.name}(…) with the arguments it had` : `names ${s.name}`}`).join(' · ');
  return [`the documentation still names what this task changed or removed: ${list}${left.length > 5 ? ` (+${left.length - 5})` : ''}. Update it or delete what no longer exists, or say it in one line, "Documentación: nada ← <why>"`];
}

// The level said in the middle of the task, with its reason: "Sube a L3: hay que migrar datos", "Baja a L1: solo era un texto". The last one counts. → 1..3 or 0
const LEVEL_SAID = /(?:^|\n|[.:;]\s)[ \t]*(?:[-*>][ \t]*)?(?:\*\*)?(?:sube|subo|baja|bajo|raise[ds]?|lower(?:s|ed)?)(?: \w+){0,3}? (?:a|to) L([1-3])\b(?:\*\*)?[ \t]*(?::|←|—|-|\()[ \t]*\S/gi;
export const saidLevel = (texts) => Number([...texts.filter((t) => !CIERRE_HEAD.test(String(t).replace(/\*\*|__/g, ''))).join('\n').matchAll(LEVEL_SAID)].at(-1)?.[1]) || 0;
// The task's number in the heading of a close, or undefined.
const closeId = (text) => text.match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(ID)?.[0];
export function cierreGaps(turn, last, allTools = turn.tools, prompts = [turn.prompt], ctx = {}) {
  const sameTools = allTools === turn.tools;
  last = canon(last); // the close as the fields below read it, whatever form it was written in (lib/order.mjs)
  turn = { ...turn, texts: turn.texts.map((t) => (CIERRE_HEAD.test(String(t)) ? canon(t) : t)), tools: splitShellCalls(turn.tools, turn.results) };
  allTools = sameTools ? turn.tools : splitShellCalls(allTools, turn.results);
  ctx = { ...ctx, ...(ctx.taskTools ? { taskTools: splitShellCalls(ctx.taskTools) } : {}), ...(ctx.stretchTools ? { stretchTools: splitShellCalls(ctx.stretchTools) } : {}) };
  projectRoot = ctx.cwd || '';
  const denied = (t) => !!(turn.results?.[t.id]?.error || t.error); // an edit the gate denied changed nothing: no file of the task, no task of its own
  // the .gitignore line the hook itself added for .waymark/ is no change of the task: only one a call of the agent names is
  const hookIgnore = (f) => path.basename(f) === '.gitignore' && !turn.tools.some((t) => /\.gitignore/.test(`${fileOf(t)} ${cmdOf(t)}`));
  const byKey = new Map();
  for (const f of [...turn.tools.filter((t) => EDITS.test(t.name) && !denied(t)).map(fileOf), ...(ctx.gitChanged || []).filter((f) => !hookIgnore(f))]) if (f && !exempt(f) && !byKey.has(norm(f))) byKey.set(norm(f), f);
  const changed = [...byKey.values()];
  // A task with a Cierre whose changes are all outside the project (install, cleanup) is recorded too (ctx.outside):
  // a Cierre heading at the start of a line, in a turn routed L1–L3 — never a Q turn.
  const lastText = String(last || '').replace(/\*\*|__/g, '');
  const earlyLevel = routedLevel([...turn.texts, lastText], turn.tools) || ctx.inherited?.level || 0;
  // A turn no prompt of its own started (a notification after the close) or an empty one, and changed nothing, is no task:
  // its Cierre would be a ghost row (the notification's turn carries the original prompt).
  // A courtesy ("gracias", "ok") or a turn that only wrote the routine's own files (memory, notes) with no command that acts, is none either.
  if (!changed.length && (ctx.resumed || !String(turn.prompt || '').trim() || (COURTESY.test(String(turn.prompt)) && !turn.tools.some(acting)) || (turn.tools.some((t) => EDITS.test(t.name)) && !turn.tools.some(acting)))) return null;
  // A close that carries its task's number is a task even when its routing line was missing or not read.
  const numbered = !!closeId(lastText);
  if (!changed.length && !(ctx.outside && CIERRE.test(lastText) && typeof earlyLevel === 'number' && (earlyLevel > 0 || numbered))) return null;
  const full = String(last || turn.texts[turn.texts.length - 1] || '').replace(/\*\*|__/g, ''); // **Campo:** reads as Campo:
  // Fields and claims are read from the Cierre block only: the prose above it ("la decisión: tuya…", "fallos previos")
  // is not a field (found when the hook read a bullet of the reply as Decisión).
  const reply = full.match(/^[ \t]*##\s*Cierre[\s\S]*/m)?.[0] || full;
  const lineLevel = routedLevel([...turn.texts, full], turn.tools), routed = lineLevel || ctx.inherited?.level || 0; // an unrouted reply inside an open task; `said` is what this turn's line declared
  // The level judged is the one the task said (docs/adr/0095): with its route, or raised or lowered in the middle with its reason ("Sube a L3: …"). What the hook sees otherwise
  // (a critical path, a limit the project set) was told before the change and is written down here; it asks nothing new at the end. An explicit L0 keeps its skip for a
  // single file; a Q turn that changed files is the smallest task, or the open one it continues.
  const agentFiles = new Set(turn.tools.filter((t) => EDITS.test(t.name) && !denied(t) && !exempt(fileOf(t))).map((t) => norm(fileOf(t))));
  if (turn.tools.some((t) => shell(t) && changesProject(t.input.command))) for (const f of ctx.gitChanged || []) if (!exempt(f)) agentFiles.add(norm(f));
  const explicitL0 = /^[ \t]*Waymark →\s*L0\b(?!\s*(?:\||or)\s*Q)/m.test([...turn.texts, full].map(plainRoute).join('\n'));
  const declared = routed === 'Q' ? Math.max(1, Number(ctx.taskRoute?.level) || 0) : routed || (CIERRE.test(reply) ? 1 : 0);
  // a short turn that continues the open task keeps the highest level the task reached: "do the migrate" after an L2 build is judged L2, not an L1 with fewer testigos
  const floor = declared === 3 ? 3 : explicitL0 && agentFiles.size <= 1 ? 0 : Math.max(declared, agentFiles.size ? 1 : 0, Number(ctx.taskLevel) || 0);
  if (!floor) return null;
  const moved = saidLevel([...(ctx.taskTexts || []), ...turn.texts]), level = floor && moved ? moved : floor, raised = level === 1 ? raisedLevel(turn, ctx, agentFiles, denied) : '';
  // what the user chose in the window is an item the Cierre answers (recorded, never blocked), and the repos the Pedido names against the ones changed (docs/adr/0046)
  const win = Number(level) >= 2 ? windowCheck(ctx.decisions, reply) : null;
  const askedRepos = namedRepos(turn.texts), outsideRepos = reposNotNamed(changed, ctx.root, askedRepos, (ctx.decisions || []).map((d) => d.chosen).join(' '), ctx.confirmedRepos || []);
  const S = { turn, last, allTools, prompts, ctx, byKey, changed, lastText, earlyLevel, full, reply, routed, lineLevel, denied, agentFiles, raised, explicitL0, declared, level, win, askedRepos, outsideRepos };
  Object.assign(S, observeTurn(S));
  Object.assign(S, observeBuild(S));
  Object.assign(S, observeEvidence(S));
  Object.assign(S, readSkips(S));
  Object.assign(S, readExceptions(S));
  Object.assign(S, decisionWitness(S));
  Object.assign(S, gateWitness(S));
  Object.assign(S, cierreWitness(S));
  Object.assign(S, judgedPlan(S));
  Object.assign(S, driftOf(S));
  Object.assign(S, whenOf(S));
  Object.assign(S, procedureWitness(S));
  Object.assign(S, failsOf(S));
  const out = composeSteps(S);
  Object.defineProperty(out, 'S', { value: S }); // what was observed, for owedNow; never written to the record
  return out;
}


// Automatic evaluation from the routine contract: ✔/✘ per step that applied (a label with several steps passes only if
// all pass), the score over the applicable steps, tokens and the quota: measured by the status line when there is a
// clean reading (statusline.mjs, { pct, shared }), else estimated.
// A step that passed on a declared exception is 'exception' (⚠): not a ✘, never counted as a ✔ in the score. A step that
// passed with a warning (an Evidencia fact sin respaldo) is 'warn' (⚠): counted as passed, shown so it is looked at.
export function evaluate(gaps, usage, model = null, measured = null, links = null) {
  const steps = {};
  const rank = (v) => (v === false ? 0 : v === 'exception' ? 1 : v === 'omitted' ? 2 : v === 'warn' ? 3 : 4);
  const worst = (a, b) => (rank(a) <= rank(b) ? a : b);
  for (const s of gaps.steps.filter((x) => x.applies)) steps[s.label] = worst(steps[s.label] ?? true, s.pass === false ? (s.unfinished ? 'exception' : false) : s.exception ? 'exception' : s.omitted ? 'omitted' : s.warn ? 'warn' : true);
  // a turn the quota or the provider cut judged nothing: each step it would have applied is 'na', and the score says why instead of 0/0
  if (gaps.external) for (const s of gaps.steps.filter((x) => x.na === gaps.external.cause)) steps[s.label] = 'na';
  const ok = Object.values(steps).filter((v) => v === true || v === 'warn').length, exceptions = Object.values(steps).filter((v) => v === 'exception').length;
  const marks = exceptions + Object.values(steps).filter((v) => v === 'warn').length;
  const score = gaps.external ? `n/a (cut: ${gaps.external.cause})` : `${ok}/${Object.values(steps).filter((v) => v !== 'omitted').length}${marks ? ` · ${marks} ⚠` : ''}`;
  const est = estimate(usage, model); // the user's own pairs per model (calibrate.mjs); none → no %
  const split = usage?.cacheRead !== undefined ? { usage: { input: usage.input, cacheWrite: usage.cacheWrite, cacheRead: usage.cacheRead, output: usage.output } } : {};
  // shared with another session: quotaOwn is this session's part, prorated by cost (an estimate, never a pair)
  const quota = measured ? { quotaPct: measured.pct, quotaBy: measured.shared ? 'measured:shared' : 'measured', quotaEst: est.pct, ...(measured.shared && measured.own !== undefined ? { quotaOwn: measured.own } : {}) } : { quotaPct: est.pct, quotaBy: est.by };
  const reasons = Object.fromEntries(gaps.steps.filter((x) => x.applies && x.exception).map((x) => [x.label, maskSecrets(String(x.exception)).slice(0, 200)])); // why a ⚠ could not be done
  return { steps, score, ...(Object.keys(reasons).length ? { reasons } : {}), ...(exceptions ? { exceptions } : {}), ...(gaps.omitted ? { omitted: gaps.omitted } : {}), tokens: usage?.total || 0, ...split, ...(links ? { links } : {}), model, ...quota };
}

// Branch of the repo that holds each changed file (null when not a repo), so the record shows where the work went.
export function branchesOf(files) {
  const out = {};
  for (const dir of [...new Set(files.map((f) => path.dirname(f)))]) {
    if (!fs.existsSync(dir)) continue;
    const top = spawnSync('git', ['rev-parse', '--show-toplevel', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8', timeout: 1000 });
    const [root, branch] = top.status === 0 ? top.stdout.trim().split('\n') : [];
    if (root && !(root in out)) out[root] = branch;
  }
  return out;
}

// The provenance record of a closed turn: what was observed, what the agent said, the evaluation and what stayed open.
export const RECORD_SCHEMA = RECORD_V2; // v1 records stay valid and are read as they are (docs/adr/0030)
// The Resultado as a label. An L2+ task whose Cierre left an item of the ask unanswered or marked ✘ never reads "hecho" (docs/adr/0038): the
// record says "parcial" and keeps what the Cierre said and why.
// A step the user owns (their deploy, their PR) never leaves a task parcial: when the Cierre's only gap is that step, and the
// project's Conventions say it is the user's, the result is hecho with the step named (`userOwned`). A parcial for a cause
// outside the work (the quota, a provider) carries `cause: 'external'`: the next ask is a new task unless the user says it continues.
// a signature is the user's step only with a release object beside it ("tu tag firmado", "la firma del manifiesto"): a form's
// signature field or HTML tags are the work
const SIGNS = '(?:firm(?:a|e|ar|ad[oa]|es)?s?|sign(?:ed|ing|s)?|signatures?)', RELEASED = '(?:tags?|manifi?est(?:o|s)?|releases?|commits?|versi[oó]n|v\\d[\\w.]*)';
const STEP_WORDS = { deploy: /despleg|desplieg|deploy|release|publica|publish/i, pr: /\bPRs?\b|pull requests?/i, merge: /merge|fusi[oó]n|fusionar/i, push: /\bpush(?:es)?\b|subir al remoto/i,
  sign: new RegExp(`(?<!\\p{L})(?:${SIGNS}(?!\\p{L})[^,;]{0,40}?(?<!\\p{L})${RELEASED}|${RELEASED}(?!\\p{L})[^,;]{0,40}?(?<!\\p{L})${SIGNS})(?!\\p{L})`, 'iu') };
const KEY_WORDS = { sign: /^(?:firmas?|signatures?|signing|tags?)$/i }; // a Conventions key names the step alone, with no object
const EXTERNAL = /usage limit|l[ií]mite de uso|se agot[oó] la cuota|cuota (?:agotada|del plan|de uso)|quota (?:exceeded|reached)|rate.?limit|sin conexi[oó]n|connection (?:lost|refused)|proveedor (?:ca[ií]do|no responde)|servicio (?:externo|ca[ií]do)/i;
const STEP_KEY = /^(?:the )?(?:deploys?|despliegues?|releases?|prs?|pull requests?|merges?|push(?:es)?|firmas?|signatures?|signing|tags?)$/i;
export function ownedSteps(text) {
  const owned = new Set();
  for (const m of String(text || '').replace(/<!--[\s\S]*?-->/g, '').matchAll(/^[ \t]*[-*]?[ \t]*([^:\n]{2,40}):[ \t]*(?:el usuario|usuario|the user|user|yo|me|manual|a mano|by hand)\b/gim)) for (const [step, re] of Object.entries(STEP_WORDS)) if ((KEY_WORDS[step] || re).test(m[1].trim()) && STEP_KEY.test(m[1].trim())) owned.add(step); // the key names the step and nothing else ("Push notifications" is no rule)
  return owned;
}
// The user's own test, by hand: the one gap an agent cannot close. It needs the user as subject ("tu prueba", "que pruebes tú") or the word manual
// ("prueba manual", "manual test"): "falta probar el filtro" is the work, which the agent can run.
const MANUAL_TEST = /(?<![\p{L}\p{N}])(?:(?:tu|su)\s+(?:prueba|verificaci[oó]n|revisi[oó]n)|(?:prueba|verificaci[oó]n|revisi[oó]n)\s+manual(?:es)?|que\s+(?:lo\s+)?(?:pruebes|pruebe|verifiques|revises)(?:\s+t[uú])?|(?:pru[eé]balo|prueba(?:r)?lo|verif[ií]calo|rev[ií]salo)\s+t[uú]|(?:your|user'?s?)\s+(?:manual\s+)?(?:test|check|verification)|manual\s+(?:test(?:ing)?|check|verification)|test\s+by\s+hand)(?![\p{L}\p{N}])/iu;
export function outcome(reply, items, answers, level, owned = new Set(), win = null, subs = []) {
  const said = (reply.match(/^[ \t]*Resultado:[ \t]*(\p{L}+)/imu)?.[1] || '').toLowerCase() || null;
  const gaps = Number(level) >= 2 ? askedGaps(items, answers, said || '') : [];
  if (said === 'hecho' && gaps.length) return { result: 'parcial', said, why: 'an item of the ask is unanswered or marked ✘' };
  if (said === 'hecho' && subs.some((x) => x.state !== 'done')) return { result: 'parcial', said, why: `a subtarea is not done (${subs.filter((x) => x.state !== 'done').map((x) => x.id).join(', ')})` };
  if (said === 'hecho' && win?.failed.length) return { result: 'parcial', said, why: 'the Cierre marks ✘ a choice of the window' };
  // the form the Cierre's message asks for: "hecho (pendiente tuyo: <it>)" says what is left for the user, in the record and in tasks.md
  const pendingMine = said === 'hecho' && !gaps.length && !win?.failed.length ? reply.match(/^[ \t]*Resultado:[ \t]*hecho[ \t]*\([ \t]*pendiente tuyo:[ \t]*([^)\n]+)\)/imu)?.[1] : null;
  if (pendingMine) return { result: 'hecho', said, userOwned: ['manual'], pending: [pendingMine.trim().slice(0, 120)] };
  if (said === 'parcial') {
    const line = reply.match(/^[ \t]*Resultado:[^\n]*/im)?.[0] || '';
    // every gap the parcial lists must be a step of the user's; one gap of the work keeps it parcial
    const parts = (line.match(/\((.*)\)/)?.[1] || line.replace(/^[ \t]*Resultado:[ \t]*\p{L}+/iu, '')).split(/\s*[,;]\s*|\s+(?:y|and|e)\s+/i).filter((p) => p.trim());
    const ownedPart = (p) => MANUAL_TEST.test(p) || [...owned].some((s) => STEP_WORDS[s].test(p));
    const manual = parts.filter((p) => MANUAL_TEST.test(p));
    const mine = parts.length && parts.every(ownedPart) ? [...[...owned].filter((s) => STEP_WORDS[s].test(line)), ...(manual.length ? ['manual'] : [])] : [];
    const undone = (answers || []).filter((a) => !a.ok && !MANUAL_TEST.test(a.note || '') && ![...owned].some((s) => STEP_WORDS[s].test(a.note || ''))); // an item ✘ for another reason keeps it parcial
    if (mine.length && !gaps.length && !undone.length) return { result: 'hecho', said, userOwned: mine, pending: parts.map((p) => p.trim().slice(0, 120)).slice(0, 4), why: `the only step left is the user's (${mine.join(', ')})` };
    if (EXTERNAL.test(line)) return { result: said, cause: 'external' };
  }
  return { result: said };
}
const causesOf = (steps) => {
  const out = {};
  for (const s of steps || []) if (s.applies && s.pass === false && s.why?.length && !out[s.label]) out[s.label] = maskSecrets(String(s.why[0]).replace(/\s+/g, ' ').slice(0, 160));
  return Object.keys(out).length ? out : null;
};
export function provenanceRecord(turn, gaps, ctx, meta = {}) {
  const answers = Number(gaps.level) >= 2 && ctx.pedido?.length >= 2 ? pedidoAnswers(gaps.reply).filter((a) => a.n >= 1 && a.n <= ctx.pedido.length).slice(0, 12) : [];
  const claimed =gaps.reply.match(/^[ \t]*##\s*Cierre\s*·\s*(.+)/m)?.[1]?.match(ID)?.[0];
  const ok = claimed && validId(claimed, ctx.ids) && !followUpFails(claimed, gaps.changed, ctx);
  const parent = Number((ok ? claimed : ctx.ids.next).match(ID)?.[2] || 0), answeredSubs = Number(gaps.level) >= 2 ? subtasksOf(gaps.reply, parent) : [];
  // a subtask the task declared and the Cierre does not answer is open: the parent is parcial, not hecho over it
  const declaredSubs = Number(gaps.level) >= 2 ? subtasksOf((turn.texts || []).filter((t) => !CIERRE_HEAD.test(String(t).replace(/\*\*|__/g, ''))).join('\n'), parent) : [];
  const subs = [...answeredSubs, ...declaredSubs.filter((d) => !answeredSubs.some((a) => a.id === d.id)).map((d) => ({ ...d, state: 'open' }))];
  return deepMask({ // every string: the strong secret formats masked (testigo "sin secretos")
    schema: RECORD_SCHEMA, // the shape of this record: a later reader (a verifier, a model trained on the records) knows which fields to expect
    id: ok ? claimed : ctx.ids.next, ...(ok ? {} : { idBy: 'hook', ...(claimed ? { claimed } : {}) }), agent: meta.agent || null, at: new Date().toISOString(), session: meta.session, cwd: meta.cwd,
    // Never a secret in the chained record (it cannot be edited later): picked labels only, no free-text answer, and
    // passwords, tokens and keys masked in what is kept as text.
    level: gaps.level, declared: gaps.declared ?? null, department: gaps.dept, prompt: maskSecrets(String(turn.prompt || '').slice(0, ASK_MAX)), decisions: recordedDecisions(ctx.decisions),
    ...(ctx.taskPrompts?.length > 1 ? { prompts: ctx.taskPrompts.slice(-12).map((p) => maskSecrets(String(p || '').slice(0, ASK_MAX))) } : {}), // every ask of the task, in order: a correction or an addition is part of it
    files: [...new Set(gaps.changed)],
    ...v2Fields({ prompt: turn.prompt, files: gaps.changed, level: gaps.level, records: ctx.records, self: ok ? claimed : ctx.ids.next, norm, pedido: Number(gaps.level) >= 2 ? ctx.pedido || [] : [] }), // schema v2: taskType, asked, reworks, reworkFiles
    ...(answers.length ? { answered: answers } : {}), // what the Cierre's Pedido line says of each item
    ...(meta.cost ? { cost: meta.cost } : {}),
    ...(meta.models?.length ? { models: meta.models, ...(meta.models.length > 1 ? { modelChanged: true } : {}) } : {}), // the model(s) the responses came from, and a change in the middle (docs/adr/0049)
    ...(ctx.kind ? { projectKind: ctx.kind } : {}), // the project's kind as a label: stack family and size bucket (docs/adr/0049)
    ...(gaps.plan ? { plan: gaps.plan } : {}), // the plan as it was, from its file or the chat (docs/adr/0088): what a new session goes on from
    observed: gaps.observed,
    evaluation: meta.evaluation,
    commands: turn.tools.filter(shell).map((t) => maskSecrets(cmdOf(t).slice(0, 200))).slice(0, 30),
    skills: [...new Set(turn.tools.filter((t) => t.name === 'Skill').map((t) => String(t.input.skill || '')))],
    inputs: ctx.inputs, commits: ctx.commits || [],
    cierre: maskSecrets((gaps.reply.match(/^[ \t]*##\s*Cierre[\s\S]*/m)?.[0] || '').slice(0, 2000)),
    ...(subs.length ? { subtasks: subs } : {}), // the parent's subtasks as its Cierre answers them (ADR 0071)
    ...(commitsSuggested(gaps.reply).length ? { suggestedCommits: commitsSuggested(gaps.reply) } : {}), // the commits by function the user is asked to accept
    outcome: gaps.external ? { result: 'parcial', cause: 'external', why: gaps.external.cause } : outcome(gaps.reply, ctx.pedido, answers, gaps.level, ctx.owned, gaps.win, Number(gaps.level) >= 2 ? subs : []), // hecho | parcial | bloqueado, as a label
    ...(gaps.win?.items.length ? { window: { chosen: gaps.win.items, ...(gaps.win.failed.length ? { failed: gaps.win.failed } : {}), ...(gaps.win.twoActions.length ? { twoActions: gaps.win.twoActions } : {}) } } : {}), // what the user chose in the window, written by the hook, and what the Cierre marked ✘ (docs/adr/0046)
    ...(gaps.askedRepos?.length ? { askedRepos: gaps.askedRepos.slice(0, 6) } : {}),
    unresolved: (gaps.unresolved || gaps.missing).map(maskSecrets),
    ...(causesOf(gaps.steps) ? { causes: causesOf(gaps.steps) } : {}), // each failed testigo's own first reason, so an incident names its own cause and not another testigo's
    findings: gaps.findings.map(maskSecrets),
  });
}

// The record of a turn routed Q that changed nothing, or null: no task ID, so it never shifts T<n> or the follow-up offered.
// A reply that ends with an "Aprendido:" line keeps it as `learned` (the hook saves it to engram, marked Q). `answer` is
// what tasks.md shows of it: the Aprendido, or else the start of the final reply as one line (no routing line, no
// markdown), so a question that ran a review is not taken for still pending; `skills` are the ones it ran besides its
// department.
export function questionRecord(turn, meta = {}) {
  // `meta.unrouted`: the agent wrote no routing line at all and the turn changed nothing and acted on nothing: it is a question all the same (2 of 7 left no record)
  const routed = routedLevel(turn.texts, turn.tools);
  if (!turn.found || appNotice(turn.prompt) || (routed !== 'Q' && !(meta.unrouted && !routed))) return null;
  // the agent's last message as the hook was given it: the transcript can lag the reply by a moment, and the answer is what the record keeps
  const texts = meta.last && turn.texts[turn.texts.length - 1] !== meta.last ? [...turn.texts, meta.last] : turn.texts;
  const tail = String(texts[texts.length - 1] || '').replace(/\*\*|__/g, '').trimEnd().split('\n').slice(-3).join('\n');
  const learned = /^\s*Aprendido:/im.test(tail) ? maskSecrets(aprendidoOf(tail)).slice(0, 600) : '';
  const oneLine = (t) => String(t).split('\n').filter((l) => !/^\s*Waymark\s*→/.test(l))
    .map((l) => l.replace(/\*\*|__|`/g, '').replace(/^\s*(?:#{1,6}|[-*+]|\d+\.)\s+/, '').trim()).filter(Boolean).join(' · ');
  // the last block with substance: a closing line of its own ("¿Con cuál seguimos?") is not the answer
  const blocks = [...texts].reverse().map(oneLine).filter(Boolean);
  const final = blocks.find((b) => b.length >= 60) || blocks[0] || '';
  const answer = maskSecrets(learned || final).slice(0, 300);
  const skills = [...new Set(turn.tools.filter((t) => t.name === 'Skill').map((t) => String(t.input.skill || '')).filter((s) => s && !/^dept-/.test(s)))];
  return { kind: 'Q', agent: meta.agent || null, at: new Date().toISOString(), session: meta.session, cwd: meta.cwd, department: routedDept(turn.texts, turn.tools), prompt: maskSecrets(String(turn.prompt || '').slice(0, 600)),
    ...(skills.length ? { skills } : {}), ...(answer ? { answer } : {}), ...(learned ? { learned } : {}) };
}

// The record of a turn the hook crashed on: no task ID (it is no task, like a Q), the cause, nothing judged.
// It keeps the files the turn changed, so they are not lost when the next prompt renews its snapshot (an unevaluated record is no close).
export const unevaluatedRecord = (err, meta = {}) => ({ kind: 'unevaluated', cause: `unevaluated:${String(err?.message || err).replace(/\s+/g, ' ').slice(0, 160)}`, agent: meta.agent || null, at: new Date().toISOString(), session: meta.session, ...(meta.plan ? { plan: meta.plan } : {}), cwd: meta.cwd, ...(meta.prompt ? { prompt: maskSecrets(String(meta.prompt).slice(0, 600)) } : {}), ...(meta.files?.length ? { files: meta.files.slice(0, 200) } : {}) });

// The files a turn wrote inside an agent's own memory folder (~/.claude/projects/<project>/memory/): a rule of the user kept there is
// invisible to every other agent, so the notice says where it belongs (docs/adr/0043).
const NATIVE_MEMORY = /[\\/]\.claude[\\/]projects[\\/][^\\/]+[\\/]memory[\\/]/;
export const nativeMemoryWrites = (tools) => [...new Set(tools.filter((t) => /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(t.name)).map((t) => String(t.input?.file_path || '')).filter((p) => NATIVE_MEMORY.test(p)))];
// The commands the reply hands the user with "!" (docs/adr/0046) that are written for the other shell: bash syntax in a PowerShell session (export,
// VAR=x cmd, a /dev/null redirect, rm -rf, a pipe into head/tail/grep/wc/xargs/sed/awk, sudo, source) or PowerShell's in bash ($env:, a Verb-Noun
// cmdlet, $null). A command that runs in both is never one. → the commands, cut to 80 characters.
const BASH_ONLY = /(?:^|[;&|]\s*)export\s+\w+=|(?:^|[;&|]\s*)[A-Z_][A-Z0-9_]*=\S+\s+\w|\/dev\/null|\brm\s+-[a-z]*r[a-z]*\b|\|\s*(?:head|tail|grep|wc|xargs|sed|awk)\b|(?:^|[;&|]\s*)(?:sudo|source)\s/;
const PWSH_ONLY = /\$env:\w+|\b(?:Get|Set|Remove|New|Copy|Move|Test|Invoke|Start|Stop)-[A-Z]\w+|\$null\b/;
export function bangShell(reply, shell) {
  if (!/^(powershell|bash)$/.test(shell || '')) return [];
  const wrong = shell === 'powershell' ? BASH_ONLY : PWSH_ONLY, out = [];
  for (const m of String(reply || '').matchAll(/(?:(?:^|\n)[ \t]*`?|`)!\s?((?!important\b)[\w.$~"'/][^\n`]*)/g)) if (wrong.test(m[1].trim())) out.push(m[1].trim().slice(0, 80));
  return out;
}

export const nativeMemoryNote =(files) => files.length ? ` · ⚠ escribió en la memoria nativa del agente (${files.length} archivo${files.length > 1 ? 's' : ''}): una regla tuya va a ~/.waymark/preferences.md (vale en todo proyecto) o a .waymark/memory.md → Conventions (del proyecto), con fecha y tu frase` : '';

// The question at the end of a task that said hecho: a bare "sí" closes it for good (the per-prompt hook runs `done`); any other
// message continues it. Shown to the user, never added to the model's context.

// The Cierre the agent never wrote, built from what the turn shows, for the handoff: the ask, what changed (✔1) and what is left (▶2). The harness's own notice is not copied.
export function cutCierre(rec, changed, stopped) {
  const files = [...new Set((changed || []).map((f) => path.basename(String(f))))].slice(0, 6).join(', ');
  const ask = String(rec.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `## Cierre · ${rec.id}\nResultado: parcial (${stopped.cause})\nAprendido: pedido «${ask}» ← ✔1 cambiado: ${files || 'nada'} · ▶2 terminar, verificar y cerrar (el turno se cortó: nada se evaluó)`;
}

// What the end of the turn knows of the task besides its calls: the records, the memory, what git changed, what the user asked. Read by the end-of-turn hook and by owedNow.
// quick: with no git process (the pre-tool hook runs while the agent waits): what changed is read from the calls alone, and the commits are not asked.
function turnContext({ h, agent, cwd, home, lines, since, claimed, records, quick = false }) {
  const stretch = taskLines(lines, { since: taskStart(records, h.session_id) }), task = taskLines(lines, { since: taskStart(records, h.session_id, claimed) });
  const turn = currentTurn(lines, since), ctx = { ids: quick ? { next: openTurn(cwd, h.session_id)?.id || '', followUp: null, known: new Set() } : handedIds(cwd, h.session_id), ...(quick ? { repoOf: nearestRepo } : {}), resumed: since > 0 && turn.startedAt <= since, decisions: decisionsIn(stretch), forCommit: (files, text) => forCommit(home, files, text), taskFiles: (id) => new Set(taskFiles(records, id).map(norm)), records, memoryFile: home.memory.replace(/\\/g, '/'), slug: home.slug, session: h.session_id, lacks: agent.lacks, agent: agent.name, outside: true, blocked: !!h.stop_hook_active, cwd };
  try { const o = openTurn(cwd, h.session_id); if (o && 'followUp' in o) ctx.offered = o.followUp || null; ctx.goesOn = !!o?.goesOn; } catch {} // the follow-up the per-prompt hook offered this ask
  ctx.commits = quick ? [] : commitsFor(cwd, claimed);
  if (!quick) try { ctx.trailered = turnCommits(turn.tools, cwd, claimed, ctx.ids, turn.startedAt || 0); } catch {} // another repo, an earlier task's ID
  try { const start = taskStart(records, h.session_id); ctx.packed = packedFiles(h.session_id, start).size || (packedAny(h.session_id, start) ? 1 : 0); } catch {} // Recordar handed over by the pre/after-tool hook; a change that named no file left nothing to hand, and the hook says it did look
  try { ctx.procDelivered = [...procDelivered(h.session_id, taskStart(records, h.session_id))]; } catch {} // the owner's procedures.md, handed over the same way
  try { ctx.procHistory = procHistory(h.session_id, taskStart(records, h.session_id)); } catch {} // when the route was known at the first change and each delivery, for the record
  try { ctx.procLate = [...procLate(h.session_id, taskStart(records, h.session_id))]; } catch {} // handed when the department loaded after the first change
  ctx.sessionDepts = records.filter((r) => r.session === h.session_id).flatMap((r) => r.department?.invoked || []); // loaded earlier in this session
  ctx.taskPrompts = asksIn(task);
  ctx.taskImages = imagesIn(task);
  ctx.pedido = pedidoItems(task); // the numbered items of the Pedido line the agent wrote (L2+): what the Cierre owes an answer to
  ctx.inputs = turnInputs(taskLines(lines, { prompts: 1 }), cwd, agent.instructions);
  if (!quick) try { const e = engramInput(); if (e) ctx.inputs.engram = e; } catch {} // the learned layer's version (docs/adr/0036); a record without engram keeps its old shape
  ctx.gitChanged = quick ? namedChanges(turn.tools, cwd) : turnChanged(h.session_id, cwd); // from the per-prompt snapshot, and other repos' from the pre-tool hook
  try { ctx.taskLevel = taskLevel(stretch); } catch {} // the highest level any turn of the open task routed itself at
  ctx.inherited = inheritedRoute(lines); // an unrouted reply inside an open task keeps its routing
  ctx.taskRoute = openTaskRoute(lines); // and a reply that routes itself as a question while changing files is judged at the open task's level
  ctx.engram = lines.some((d) => JSON.stringify(d.attachment || '').includes('mcp__engram__') || (d.message?.content || []).some?.((c) => c.type === 'tool_use' && String(c.name).startsWith('mcp__engram__')));
  const all = sessionTools(lines);
  ctx.taskTools = sessionTools(task); // the task's tool calls (review)
  ctx.stretchTools = sessionTools(stretch); // since the last close (decision)
  ctx.taskTexts = stretch.flatMap((d) => (d.type === 'assistant' && !d.isSidechain && Array.isArray(d.message?.content) ? d.message.content : [])).filter((c) => c.type === 'text').map((c) => String(c.text || '')); // what the agent said since then ("Decidí:" lines)
  // testigos that execute (testigos.mjs): the repo typecheck when the agent ran no gate, secrets in what the task
  // wrote, and the chain (with its notes) as it stands before this record
  // ADR 0068: the hook runs no typecheck of its own (an 8 to 40 s wait on every close): the task runs its gate, and a gate that never ran is ⚠ (not finished), never skipped for its time
  ctx.noBuild = buildNone(home.memory, home.root);
  ctx.testsBroken = testsBroken(home.memory);
  ctx.noDeps = noDeps(home.root);
  try { const card = fs.readFileSync(home.memory, 'utf8'); ctx.noTests = noTests(card); ctx.baseline = baselineFiles(card); } catch {}
  ctx.quick = quick;
  try { ctx.legacy = legacyStack(home.root, fs.existsSync(home.memory) ? fs.readFileSync(home.memory, 'utf8') : ''); } catch {} // a framework under its legacy major, or a runtime row older than the machine's
  try { ctx.subagents = subagentsRule([home.memory, path.join(waymarkHome(), 'preferences.md')].map((f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n')); } catch {} // the user's rule, in their words
  try { ctx.owned = ownedSteps([home.memory, path.join(waymarkHome(), 'preferences.md')].map((f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n')); } catch {} // the user's own steps: their words, written in Conventions
  try { ctx.copyInstall = copyInstall(stackOf(home.root)); } catch {}
  ctx.related = (files) => { try { return relatedRun(home.memory, home.root, files); } catch { return null; } }; // the run of only these specs, from memory.md
  ctx.root = home.root;
  let added = null; // looked up once, and only when a red proof would be owed
  ctx.newAtHead = (f) => { try { added ??= addedPaths(home.root); const rel = path.relative(home.root, f).split(path.sep).join('/'); return !rel.startsWith('..') && added.has(rel); } catch { return false; } }; // HEAD never held it, under any name
  if (!quick) try { ctx.kind = projectKind(home.root); } catch {}
  try { ctx.eyes = { provider: eyesProvider({ root: home.root, panel: hasPanel(lines) }), skillSeen: all.slice(0, Math.max(0, all.length - turn.tools.length)).some(readsEgoSkill) }; } catch {} // skillSeen: ego's skill read in an earlier turn of the task // the browser this machine has to look with (docs/adr/0047)
  try { ctx.userWords = [...earlierWords(records, h.session_id).map((text) => ({ text, from: 'an earlier prompt of the session' })), ...ruleWords(home.memory)]; } catch {} // where a skip the user quoted may come from besides this task's prompts
  try { ctx.notifications = taskNotifications(lines); } catch {} // the ends of the background runs: a gate the agent was told not to poll is proven by its notice and file
  try { const mem = fs.readFileSync(home.memory, 'utf8'); ctx.memoryHosts = memoryHosts(mem); ctx.confirmedRepos = confirmedRepos(mem); } catch {} // what the user wrote in memory.md: the design hosts of Conventions and the related repositories they confirmed
  try { ctx.requests = requestRefs(task.filter(isPrompt)); } catch {} // the screenshots and the design links the user sent: what the eyes compare against
  // the shell a "!" command runs in, only from evidence: the session used PowerShell, or Bash off Windows; otherwise none is judged
  try { const used = new Set(sessionTools(lines).map((t) => t.name)); ctx.shell = used.has('PowerShell') ? 'powershell' : used.has('Bash') && process.platform !== 'win32' ? 'bash' : null; } catch {}
  return { turn, ctx, stretch, task, all };
}

// The files the shell calls of a turn can be seen to write in the project, resolved by the `cd` before each part.
const namedChanges = (tools, cwd) => [...new Set(tools.filter((t) => shell(t) && !t.error && changesProject(cmdOf(t))).flatMap((t) => shellRuns(cmdOf(t)).flatMap((p) => (changesProject(p.text) ? shellTargets(p.text) || [] : []).map((x) => path.resolve(cwd, winPath(String(p.cd || '.').replace(/^["']|["']$/g, '')), winPath(x))))))].filter((f) => /\.\w+$/.test(f));

// The work order of a task in progress, from what the agent already said (docs/adr/0100): no second writing, no call of a model.
const orderFiles = (files, root) => (files || []).map((f) => { const r = path.relative(root, f); return r.startsWith('..') ? f : r; });
const orderBy = (agent, model) => [agent, model].filter(Boolean).join(' · ');
const orderResult = (rec) => { const r = rec.outcome?.result; return r === 'hecho' ? 'hecho' : /^bloqueado/.test(r || '') ? field(rec.cierre || '', 'Resultado') || 'bloqueado' : 'parcial'; };
function keepOrder({ agent, cwd, home, ctx, h, level, files = [] }) {
  if (!home.dir || home.legacy || !fs.existsSync(home.memory) || Number(level) < 1) return null;
  let o = openTurn(cwd, h.session_id);
  if (!o) { try { markOpen(cwd, h.session_id, ctx.taskPrompts?.[0] || '', new Date(), agent.name, null, h.transcript_path || null, { quick: ctx.records || [] }); o = openTurn(cwd, h.session_id); } catch (e) { logHookError('order open', e); } } // the project's memory was born after the prompt: the task gets its number here
  // a follow-up that was only offered is not the task yet: its order is written when the task goes on with it, or the agent names it; the close always knows
  const next = o?.next || ctx.ids?.next, named = ctx.offered && taskOpenId(home, ctx.offered) && (ctx.goesOn || (ctx.taskTexts || []).some((t) => t.includes(ctx.offered) || new RegExp(`\\bT${String(ctx.offered).match(/T(\d+)/)[1]}\\.\\d`).test(t)));
  const id = named ? ctx.offered : next;
  adoptPlans(home.dir);
  return id ? writeOrder(home.dir, { id, level, prompts: ctx.taskPrompts, images: ctx.taskImages, texts: ctx.taskTexts, files: orderFiles(files, home.root), by: orderBy(agent.name, ctx.inputs?.model) }) : null;
}
const taskOpenId = (home, id) => fs.existsSync(orderFile(home.dir, id) || ''); // a follow-up goes on in the order of its task
// What a task in progress still owes, read as the end of the turn would read it now (docs/adr/0095): asked by the pre-tool hook when the agent checks its work after changing
// code. `running`: the command about to run, whose own proofs are not asked. What only the Cierre says is left out. → { level, since, items: [{ id, text }] } or null.
const OWED_NOW = {
  suite: () => 'the whole suite, once, after the last code change (`W suite`)',
  build: (S, why) => `the build, once, after the last code change${why.match(/that has none: ([^(]+)/) ? ` (${why.match(/that has none: ([^(]+)/)[1].trim()})` : ''}`,
  review: (S, why) => `code-review of what changed${why.match(/\(([^)]*)\)/) ? ` (${why.match(/\(([^)]*)\)\s*(?:—|$)/)?.[1] || 'the code files'})` : ''}: apply the clear findings and list each with its file:line`,
  spec: (S) => (S.ctx.noTests ? 'the proof of a project with no tests: the same check, failing before the change and passing after it' : S.own.length ? `the test of what changed: ${S.own.slice(0, 2).map((f) => path.basename(f)).join(', ')} already covers that piece, so update it or add its case there` : `a test for what changed (${path.basename(String(S.near))} shows how they are written there)`),
  red: (S) => `${S.observed.tests.notRed.slice(0, 3).join(', ')} was not seen failing before the code: show it in a clean copy (${WAYMARK_CMD} copy HEAD)`,
  eyes: (S) => `the look at the screen after the last change${S.ctx.requests?.images ? `, with one line per element of the ${S.ctx.requests.images} screenshot(s) sent` : ''}`,
  decision: (S, why) => (/finding/.test(why) ? 'the review findings, each with its file:line and what you did' : 'what you decided, one line each: "Decidí: <what> ← <why>"'),
  judgement: (S) => `the judgement of the risk the plan names${S.judgement?.risk ? ` (${S.judgement.risk})` : ''}, or why it needs none: "Juicio: omitido (<why>)"`,
  subtasks: () => '',
};
// The order as soon as there is a plan: at the task's first change, before any check runs.
// The points of a list of three or more that the close answers with no line. A close whose tasks are the points, all done, answers them there.
// A correction answers its own message: what the task asked first was answered in its close.
export const askOf = (rec, ctx, turn) => (/[a-z]$/.test(rec.id || '') ? turn.prompt : ctx.taskPrompts?.[0] || turn.prompt);
function unsaid(prompt, reply) {
  const { items } = pointsOf(prompt);
  if (items.length < 3) return '';
  const answers = pedidoAnswers(reply), subs = subtasksOf(String(reply || ''));
  if (!answers.length && subs.length >= items.length && subs.every((s) => s.state === 'done')) return '';
  const left = unanswered(items, answers);
  return left.length ? `Sin responder de lo que pediste: ${left.slice(0, 6).join(' · ')}${left.length > 6 ? ` (+${left.length - 6})` : ''}` : '';
}
export function openOrder(h, agent, files = []) {
  const cwd = pinnedCwd(h.session_id, h.cwd || process.cwd(), Date.now(), { write: false }), home = projectHome(cwd);
  if (!fs.existsSync(home.memory)) return null;
  const records = readRecords(home.log), start = taskStart(records, h.session_id), lines = readTurns((bytes) => agent.read(h, bytes), 3, 4 * 1024 * 1024, undefined, start);
  const { turn, ctx } = turnContext({ h, agent, cwd, home, lines, since: sessionStart(records, h.session_id), claimed: null, records, quick: true });
  const said = routedLevel(turn.texts, turn.tools), level = (typeof said === 'number' && said) || ctx.inherited?.level || Number(ctx.taskLevel) || 0;
  return keepOrder({ agent, cwd, home, ctx, h, level, files });
}
export function owedNow(h, agent, running = '') {
  const cwd = pinnedCwd(h.session_id, h.cwd || process.cwd(), Date.now(), { write: false }), home = projectHome(cwd);
  if (!fs.existsSync(home.memory)) return null;
  const records = readRecords(home.log), start = taskStart(records, h.session_id), lines = readTurns((bytes) => agent.read(h, bytes), 3, 4 * 1024 * 1024, undefined, start);
  const { turn, ctx, all } = turnContext({ h, agent, cwd, home, lines, since: sessionStart(records, h.session_id), claimed: null, records, quick: true });
  const gaps = cierreGaps(turn, '', all, asksIn(lines), ctx);
  if (gaps) try { keepOrder({ agent, cwd, home, ctx, h, level: gaps.level, files: gaps.changed }); } catch (e) { logHookError('tool-hook order', e); }
  if (!gaps || !gaps.S.code.length || Number(gaps.level) < 1) return null;
  const now = shellRuns(running), runs = { suite: runsWholeSuite(running), build: now.some((p) => p.build) };
  const items = gaps.steps.filter((s) => s.applies && s.pass === false && OWED_NOW[s.id] && !runs[s.id]).map((s) => ({ id: s.id, text: OWED_NOW[s.id](gaps.S, s.why[0] || '') })).filter((x) => x.text);
  // once per project, at its first large task: whether its orders stay on this machine (docs/adr/0100). With no answer they are not shared, and the task closes the same
  const away = readErrand(h.session_id), share = Number(gaps.level) >= 2 && !away && !shareAnswer(ctx.decisions) ? sharePref(home.memory) : 'no';
  if (items.length && share === null) items.push({ id: 'share', text: 'one question, only this once in the project, in your choice window: "¿Comparto las órdenes de trabajo con el proyecto?" · "No, solo en mi máquina (Recomendado)" · "Sí, en este proyecto" · "Solo esta tarea" (what it is: a clean copy in docs/ of what was asked, done, decided and proven; on a yes: `W orders share "<task ID>"` shows it, `--write` writes it, and it goes in the commit of the task)' });
  if (deliveryDue(away, gaps.level)) try { const f = deliveryFile(home.dir, handedIds(cwd, h.session_id).next), lacks = deliveryGaps(f); if (lacks.length) items.push({ id: 'delivery', text: `the delivery for the user who is away, ${path.relative(home.root, f).replace(/\\/g, '/')}: ${lacks.length > 6 ? 'not written yet (form: waymark/templates/delivery.template.md)' : `it lacks ${lacks.map((x) => `"${x}"`).join(', ')}`}` }); } catch (e) { logHookError('stop-hook delivery', e); }
  // how the work went, told to Waymark only if the user wants (docs/adr/0111): once a week at most, with something new, and never while they are away
  if (items.length && Number(gaps.level) >= 2 && !away && !shareAnswered(ctx.decisions) && !items.some((x) => x.id === 'share')) try { if (askDue(home)) { asked(); items.push({ id: 'patterns', text: askText() }); } } catch (e) { logHookError('stop-hook patterns', e); }
  if (share === 'yes') items.push({ id: 'copy', text: 'the copy of its work order for the project: `W orders share "<task ID>" --write`, in the commit of the task' });
  return { level: gaps.level, since: start, items };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const agent = agentFrom();
  let input = '', done = false;
  const run = () => {
    if (done) return;
    done = true;
    let parsed = null;
    try {
      const h = parseHook(input, agent);
      if (!h) return; // Claude Code's hook run by Cursor: Cursor's own hook does the work
      parsed = h;
      tagLatency(h, h.cwd);
      if (h.waymark_probe) { process.stdout.write(PROBE_OK); return; } // waymark.mjs check: this hook runs from where it is registered
      // a session with no status line (the desktop app): what it spent, so the quota's rises are split with it too
      try { if (agent.name === 'claude') recordSpend(h.session_id, h.transcript_path); } catch (e) { logHookError('stop-hook spend', e); }
      const cwd = pinnedCwd(h.session_id, h.cwd || process.cwd()), home = projectHome(cwd); // the session's project: its first prompt's folder
      try { loadKnownValues(home.root, { session: h.session_id }); } catch {} // what the project's .env files and the sensitive files the user allowed hold is masked in everything this hook writes (docs/adr/0045)
      // read back to the task's start (its first prompt), so a task of many prompts or megabytes keeps its start in view
      const logged = readRecords(home.log); // read once: the task's start, the turn's start and the deferral all come from it
      let lines = readTurns((bytes) => agent.read(h, bytes), 3, 4 * 1024 * 1024, undefined, taskStart(logged, h.session_id));
      const prompts = asksIn(lines); // every prompt of this task, read back to its start: a quoted refusal is checked against all of them
      // A turn deferred for a background run that changed files holds its task open (failure 7b, ADR 0060): the prompts after it are the same stretch until a close, so a
      // question asked in between does not end the task with its files unjudged. Read as continuations here; their words stay in `prompts` above.
      try {
        const held = unclosedDeferral(logged, h.session_id), cut = held ? Date.parse(held.at) : 0;
        if (held) lines = lines.map((l) => (isPrompt(l) && (Date.parse(l.timestamp || '') || 0) > cut ? { ...l, isMeta: true } : l));
      } catch (e) { logHookError('stop-hook deferral', e); }
      // A turn counts from its prompt, or from this session's last close when that is later (a background notification
      // resumed the session after the close).
      const since = sessionStart(logged, h.session_id); // a deferral is no close: the turn after its notice still reaches back to the task's prompt
      // A skill or agent still running in the background: the turn is not over (no block, no record); it closes in the
      // notification's turn, which reads the whole stretch from the task's prompt. A Cierre written over a review that still
      // runs is no close either (one Cierre per task, the last): the review's result brings the agent back to judge it.
      h.last_assistant_message ??= h.prompt_response; // Gemini CLI's AfterAgent names the last reply prompt_response
      // a reply with a Cierre waits for a running agent only a while (a review takes minutes): an agent that never notifies must not hold a finished task unrecorded
      const closing = CIERRE_HEAD.test(String(h.last_assistant_message || '').replace(/\*\*|__/g, ''));
      if (pendingBackground(lines, since, Date.now(), closing ? CIERRE_WAIT_MS : undefined).length) {
        // deferred: a record that says so, with the turn's files, and a notice (docs/adr/0044); it is no close, so the next turn still judges this one
        try { if (fs.existsSync(projectHome(cwd).memory)) { let files = []; try { files = turnChanged(h.session_id, cwd); } catch {} if (!files.length) files = [...new Set(currentTurn(lines, since).tools.filter((t) => EDITS.test(t.name)).map(fileOf).filter(Boolean))]; appendRecord(cwd, unevaluatedRecord('deferred: a background task is still running', { agent: agent.name, session: h.session_id, cwd, files, prompt: currentTurn(lines, since).prompt })); } } catch (e) { logHookError('stop-hook deferred', e); }
        return; // silent (ADR 0069): the record keeps it and the turn is judged when the background run's notice arrives
      }
      h.last_assistant_message = effectiveReply(currentTurn(lines, since).texts, h.last_assistant_message); // one Cierre per task
      const claimed = closeId(String(h.last_assistant_message || '').replace(/\*\*|__/g, ''));
      // the stretch since this session's last close holds the decisions; a follow-up's task reaches back to its start
      const records = readRecords(home.log);
      const { turn, ctx, stretch, all } = turnContext({ h, agent, cwd, home, lines, since, claimed, records });
      // every commit of the turn, with or without a trailer and in any repo it committed in, besides the task's own
      let turnAll = [];
      try { if (turn.startedAt) turnAll = turnCommitsAll(turn.tools, cwd, turn.startedAt); } catch (e) { logHookError('stop-hook commits', e); }
      ctx.diffs = []; // filled by scanSecrets: one read of the task's diff for both testigos
      ctx.scanSecrets = (files) => secretSources(files, [...ctx.commits.filter((c) => !turnAll.some((x) => x.h === c)), ...turnAll], cwd, home.memory, turn.startedAt, ctx.diffs);
      ctx.chain = verifyChain(records, records.some(gitNote) ? readNotes(cwd) : null, anchorsFor(cwd));
      let gaps = cierreGaps(turn, h.last_assistant_message, all, prompts, ctx);
      if (gaps?.renamed) { // a new task after all: judged over its own stretch, not the claimed task's
        ctx.taskTools = ctx.stretchTools;
        gaps = cierreGaps(turn, h.last_assistant_message, all, prompts, ctx);
      }
      const meta = { agent: agent.name, session: h.session_id, cwd };
      // a question opens no task and takes no ID: a "## Cierre · <ID>" in its answer names a task that is not recorded, and the next turn then guesses
      // another ID for it. Sent back once, to answer without it.
      // (ADR 0067: a notice, never a block; the turn is left as it is)
      if (!gaps && claimed && routedLevel(turn.texts, turn.tools) === 'Q') {
        answer(agent, agent.out.notice(`Waymark: este turno se enrutó como pregunta (Q): no abre tarea ni lleva ID, así que "Cierre · ${claimed}" nombra una tarea que no se registra (un "Aprendido:" al final sí se guarda).`));
        return;
      }
      if (!gaps) { // the turn ended: no longer open; a question leaves its short record where the project has memory
        const q = fs.existsSync(home.memory) ? questionRecord(turn, { ...meta, last: h.last_assistant_message, unrouted: !ctx.inherited?.level && !!String(turn.prompt || '').trim() && !COURTESY.test(String(turn.prompt || '')) && !turn.tools.some(acting) }) : null;
        // the next task counts from its own prompt: a question, an L0 or an unrouted turn ended with no task (a routed task
        // that stopped before its first change keeps its start)
        const lvl = routedLevel(turn.texts, turn.tools) || ctx.inherited?.level;
        try { if (q) appendRecord(cwd, q); if (q || !(typeof lvl === 'number' && lvl > 0)) { clearStart(h.session_id); clearTaskStart(h.session_id); } } catch (e) { logHookError('stop-hook question', e); }
        try { if (q?.learned && home.dir && !home.legacy) saveQuestion(home, q); } catch (e) { logHookError('stop-hook engram', e); }
        try { refreshTasks(home, closeOpen(home, h.session_id) || !!q); } catch {}
        const unsaved = claimed && !records.some((r) => r.id === claimed) ? `Waymark: el cierre de ${claimed} no se registró: este turno no cambió ni ejecutó nada, así que no cuenta como tarea.` : ''; // never dropped without a word
        try { const n = [unsaved, notesChecked(h.session_id)].filter(Boolean).join('\n'); if (n) answer(agent, agent.out.notice(n)); } catch (e) { logHookError('stop-hook notes check', e); } // after a notes block
        return;
      }
      // a reply with no Cierre that ends asking the user, with options: the task is in progress (a pause, not an end); the
      // next prompt keeps this turn's snapshot and the task's start, and the turn that ends it is judged
      // the quota or the provider cut the turn before a Cierre (docs/adr/0048): nothing is demanded and no testigo is judged (none applies: not ✘), the work is
      // recorded parcial for an external cause, and a handoff is left for whoever continues. A turn that already carries its Cierre is judged as any other.
      // the grace notice of the quota in this turn: a Cierre written in the grace is judged and recorded, never blocked (the quota left no room for more)
      const limit = externalStop(lines), graced = !!limit?.grace;
      const stopped = CIERRE_HEAD.test(String(h.last_assistant_message || '').replace(/\*\*|__/g, '')) ? null : limit;
      if (graced && !stopped && gaps.missing.length) { gaps.findings = [...(gaps.findings || []), `the usage limit's grace ended the turn: ${gaps.missing.length} testigo(s) missing, recorded, not blocked`]; gaps.missing = []; }
      if (stopped) {
        gaps.external = stopped;
        gaps.missing = [];
        gaps.steps = gaps.steps.map((s) => (s.applies ? { ...s, applies: false, pass: null, why: [], na: stopped.cause } : s));
        gaps.findings = [`the turn was cut by the ${stopped.cause}: no testigo was judged`];
      } else if (pausedReply(h.last_assistant_message)) { try { markPaused(h.session_id); } catch {} return; }
      // the only thing missing is the user's sign-in on ego's tab: no block (nothing the agent can do), no record; the task stays open and the next message goes on with it
      if (!stopped && signInOnly(gaps.missing)) {
        try { markPaused(h.session_id); } catch {}
        answer(agent, agent.out.notice('Waymark: la tarea sigue abierta: ego muestra el login de la app, sin sesión. Inicia sesión en esa pestaña y avisa para seguir (el Cierre no se registró).'));
        return;
      }
      // One block per task (decided 2026-10-30): the first close that lacks something is blocked, naming it; a later turn of the same task that still lacks it is
      // recorded in red and let go. A close with no Cierre at all is always blocked: the task cannot end without one.
      // ADR 0067: nothing missing stops the run. It is recorded (✘ or ⚠ with its cause, kept in `unresolved`) and handed back as a suggestion in the notice;
      // `W done` / `W evaluate` close what the user judges finished. Only a real permission blocks, and that is the pre-tool hook's.
      // an L2+ turn with changes and no Cierre is a task still open (an agent pausing mid-task): an unevaluated record keeps its files and the task's start stays, so the
      // next turn continues it and its Cierre is judged whole; the notice says what to do (`W evaluate` / `W done` close it by the user's word)
      if (!stopped && Number(gaps.level) >= 2 && gaps.missing.some((m) => m.startsWith('the "## Cierre'))) {
        try { appendRecord(cwd, unevaluatedRecord('deferred: no Cierre yet, the task is still open', { agent: agent.name, session: h.session_id, cwd, files: gaps.changed, prompt: turn.prompt, plan: gaps.plan })); } catch (e) { logHookError('stop-hook open', e); }
        try { keepOrder({ agent, cwd, home, ctx, turn, h, level: gaps.level, files: gaps.changed }); } catch (e) { logHookError('stop-hook order', e); }
        try { refreshTasks(home, true); } catch {}
        answer(agent, agent.out.notice(`Waymark: la tarea sigue abierta, falta el Cierre (${gaps.changed.length} archivo(s) cambiados).${suggestionLine(gaps).replace(/^ · /, ' ')}`));
        return;
      }
      if (gaps.missing.length) {
        gaps.unresolved = gaps.missing;
        gaps.missing = [];
      }
      gaps.observed.branches = branchesOf(gaps.changed);
      // the turn's tokens plus those of the subagents it launched (a background code-review)
      // the % measured by Claude Code's status line (the quota it reads is Claude's: never another agent's task)
      let measured = null;
      try { if (agent.name === 'claude') measured = measure(h.session_id); } catch {}
      const evaluation = evaluate(gaps, withSubagents(turnUsage(lines, since), subagentUsage(h.transcript_path, turn.startedAt)), ctx.inputs?.model || null, measured, turnLinks(lines, since));
      const rec = provenanceRecord(turn, gaps, ctx, { ...meta, evaluation, cost: { v: 1, byCall: costByCall(lines, since) }, models: modelsOf(lines, since) });
      try { rec.pinned = pinnedRules({ dept: gaps.dept?.declared, root: home.root, reads: all.map((t) => String(t.input?.file_path || t.input?.command || '')) }); } catch (e) { logHookError('stop-hook pinned', e); } // the rules that governed the task, by hash
      try { const p = takePrecedent(h.session_id); if (p) { rec.precedent = { task: p.task, score: p.score, chars: p.chars, files: p.files.length, used: usedOf(p, turn), ...(p.recipe ? { recipe: true } : {}), ...(p.external ? { external: true } : {}) }; keepPrecedent(h.session_id, null); } } catch (e) { logHookError('stop-hook precedent', e); } // what the first prompt was handed, and whether the task used it
      try { const den = deniedSince(h.session_id, turn.startedAt || 0); if (den.length) rec.denied = den.map((d) => ({ ...(d.asked ? { asked: true } : {}), tool: d.tool, path: d.path, at: new Date(d.at).toISOString() })); } catch (e) { logHookError('stop-hook denied', e); } // what the sensitive-path guard stopped
      try { if (ctx.commits?.length) rec.signatures = commitSignatures(home.root, ctx.commits.slice(0, 10)); } catch (e) { logHookError('stop-hook signatures', e); } // git's verdict on each commit: signed, untrusted, bad, unsigned
      try { const repos = taskRepos(ctx.taskTools, cwd, home.root, rec.id); if (repos.length) rec.repos = repos; } catch (e) { logHookError('stop-hook repos', e); } // its note goes in each
      try { if (home.dir && !home.legacy) ensureLocal(home); } catch {} // excluded from git before anything is written there
      // a clean copy never outlives its task: the ones this task made in Waymark's root are removed now and the removal is checked
      let copiesNote = '', told = '', depsNote = '';
      try { const c = closeCopies(taskStart(records, h.session_id, claimed) || turn.startedAt || Date.now() - 6 * 3600000, cwd); if (c.removed.length || c.left.length) copiesNote = ` · copias limpias: ${c.removed.length} retirada${c.removed.length === 1 ? '' : 's'}${c.left.length ? `, ${c.left.length} sin poder retirar (${c.left.map((p) => path.basename(p)).join(', ')}: \`waymark.mjs copy --clean\`)` : ''}`; } catch (e) { logHookError('stop-hook copies', e); }
      // a long turn the agent ran alone never reached the per-prompt hook's soft cap: the user hears it at the close (once per task), before the task's start is cleared
      let capNote = '';
      try { capNote = softCapLine(h, agent, cwd, taskStartMark(h.session_id), Date.now(), undefined, lines, { user: true, level: Number(gaps?.level) || 0 }); } catch (e) { logHookError('stop-hook soft cap', e); }
      try { // the packages it added and what was found of them (docs/adr/0114)
        const first = ctx.commits?.length ? `${ctx.commits.at(-1)}^` : 'HEAD', show = (f) => { const top = gitRoot(path.dirname(f)), at = path.relative(real(top), real(f)).replace(/\\/g, '/'), r = git(top, ['show', `${first}:${at}`], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : ''; };
        const changed = gaps.changed.filter(isManifest).filter((f) => !path.relative(home.root, f).startsWith('..') && gitRoot(path.dirname(f))).map((f) => { let after = ''; try { after = fs.readFileSync(f, 'utf8'); } catch {} return { file: f, before: show(f), after }; });
        for (const n of ['package.json', 'Gemfile', 'requirements.txt', 'pyproject.toml', 'Cargo.toml', 'composer.json', 'go.mod']) { const f = path.join(home.root, n); if (pendingOf(h.session_id) && !changed.length && fs.existsSync(f)) { const now = fs.readFileSync(f, 'utf8'); changed.push({ file: f, before: now, after: now }); } } // an install that failed added nothing
        const { rows, left } = depsOfTask(h.session_id, changed, [...(ctx.taskTexts || []), h.last_assistant_message || ''].join('\n'));
        if (rows.length) { rec.dependencies = rows; const look = rows.filter((r) => r.level !== 'good'); if (look.length) depsNote = `Paquetes añadidos: ${look.map((r) => `${r.name}${r.version ? ` ${r.version}` : ''} (${r.found})`).join(' · ')}`; }
        if (left.length && !process.env.WAYMARK_NO_REFRESH) startLook(h.session_id);
      } catch (e) { logHookError('stop-hook deps', e); }
      try { // the task's work order, whole: its hash goes in the record, so a change made after shows (docs/adr/0100)
        if (home.dir && !home.legacy && rec.id && Number(rec.level) >= 1) { adoptPlans(home.dir); const mine = openTurn(cwd, h.session_id)?.next; if (mine && mine.replace(/[a-z]$/, '') !== rec.id.replace(/[a-z]$/, '') && !records.some((r) => r.id === mine)) joinOrder(home.dir, mine, rec.id, [...(ctx.taskTexts || []), h.last_assistant_message || '']); /* a correction that opened an order of its own */ const o = writeOrder(home.dir, { id: rec.id, level: rec.level, prompts: ctx.taskPrompts, images: ctx.taskImages, texts: ctx.taskTexts, reply: h.last_assistant_message, files: orderFiles(gaps.changed, home.root), commits: ctx.commits, deps: (rec.dependencies || []).map(depRow), result: orderResult(rec), by: orderBy(agent.name, ctx.inputs?.model) }); if (o) rec.order = { file: path.basename(o.file), sha: o.sha }; const a = shareAnswer(ctx.decisions); if (a && !sharePref(home.memory)) setShare(home.memory, a.value === 'yes' ? 'yes' : 'no', a.chosen); }
      } catch (e) { logHookError('stop-hook order', e); }
      try { // the patterns of how it went: worked out once a day by a process of its own, with no network unless the user said "always"
        if (shareAnswered(ctx.decisions) === 'never') setMode('never');
        if (!process.env.WAYMARK_NO_REFRESH && refreshPatternsDue()) startPatterns();
        const news = takeNews(); if (news) told = `Enviado a Waymark, como pediste: ${news} (para apagarlo: «no envíes más a Waymark»)`;
      } catch (e) { logHookError('stop-hook patterns', e); }
      let delivered = '';
      try { // the errand of a user who was not there: how long it took, the windows nobody could answer, and its delivery (docs/adr/0110)
        const e = readErrand(h.session_id);
        if (e && home.dir && !home.legacy && rec.id) {
          rec.errand = { at: new Date(e.at).toISOString(), minutes: Math.round((Date.now() - e.at) / 60000), windows: e.windows || 0 };
          const f = deliveryFile(home.dir, rec.id), at = path.relative(home.root, f).replace(/\\/g, '/');
          if (finishDelivery(home.dir, rec.id, e, { tokens: evaluation.tokens, by: orderBy(agent.name, ctx.inputs?.model) })) { const lacks = deliveryGaps(f); delivered = `Entrega: ${at}${lacks.length ? ` (le falta: ${lacks.join(', ')})` : ''}`; }
          else if (deliveryDue(e, rec.level)) delivered = `Falta la entrega de lo hecho sin ti: ${at}`;
        }
      } catch (e) { logHookError('stop-hook errand', e); }
      try { const s = contextSpan(lines, since); noteGrowth(Number(rec.level), s.from, s.to); } catch (e) { logHookError('stop-hook growth', e); } // what a task of this level adds here, for the advice before the next one
      try { appendRecord(cwd, rec); clearStart(h.session_id); clearTaskStart(h.session_id); } catch (e) { logHookError('stop-hook record', e); }
      try { for (const { root, record } of touchedRepos(gaps.changed, home.root, rec, home.slug)) { appendRecord(root, record); refreshTasks(projectHome(root), true); } } catch (e) { logHookError('stop-hook touched', e); } // each other project it changed files in hears of it
      try { expireGrants(rec.id); } catch (e) { logHookError('stop-hook grants', e); } // a permission given for this task ends with it (docs/adr/0045)
      try { // a clean measure calibrates the estimate (Codex, OpenCode, a session without the status line)
        const u = evaluation.usage;
        if (measured && !measured.shared && measured.pct > 0 && evaluation.tokens) appendPair({ task: rec.id, project: home.slug, model: evaluation.model, agent: ctx.inputs?.agent || null, pct: measured.pct, total: evaluation.tokens, ...(u ? { fresh: (u.input || 0) + (u.cacheWrite || 0) + (u.output || 0), cacheRead: u.cacheRead } : {}), by: 'measured' });
      } catch {}
      // a commit this turn may carry an earlier task's trailer (its work committed now): that record becomes its note
      try { if (turn.tools.some((t) => shell(t) && /\bgit\b[^|;&\n]*\scommit\b/.test(bare(t)))) noteLateCommits(home.root, readRecords(home.log)); } catch {}
      try { if (home.dir && !home.legacy) saveLearned(home, rec); } catch (e) { logHookError('stop-hook engram', e); } // the learned layer: engram, written here, never by the agent
      // the agent pushed (the user asked): in each repo it pushed whose project the user said yes for (`Notes push:`,
      // docs/adr/0035, 0042), the notes the remote lacks go to the same remote, this task's included; with no yes they stay
      // local. A push the hook's process cannot make blocks once, after the record (testigo "notes")
      let pushed = '';
      const failed = [];
      try {
        for (const { root, remote } of pushedRepos(turn.tools, turn.results, cwd)) {
          if (pushPref(projectHome(root).slug) !== 'yes' || !shouldPushNotes(root, remote)) continue;
          const r = pushNotes(root, remote), where = sameDir(root, home.root) ? '' : ` (${path.basename(root)})`;
          if (r.ok) pushed += ` · notas subidas a ${remote}${where}`;
          else failed.push({ root, remote, output: gitError(r.output) });
        }
      } catch (e) { logHookError('stop-hook notes push', e); }
      // the user said yes for this project (docs/adr/0035): its notes go to origin at every close, with no prompt, in a process of their own
      try { if (home.dir && !home.legacy) { const a = startPushNotes(home.root, home.slug); if (a.failed) pushed += ` · las notas del cierre anterior no subieron (${a.failed.slice(0, 60)}): se reintenta ahora`; } } catch (e) { logHookError('stop-hook notes auto push', e); }
      let notesStop = '';
      if (failed.length) {
        pushed += ` · notas sin subir: ${failed.map((f) => path.basename(f.root)).join(', ')}`;
        const all = readPending();
        if (all[h.session_id]?.id !== rec.id) { all[h.session_id] = { id: rec.id, repos: failed.map(({ root, remote }) => ({ root, remote })) }; writePending(all); notesStop = notesBlock(failed); }
      }
      try { writeTaskLine(home, rec); } catch (e) { logHookError('stop-hook memory', e); } // the task's Work in progress line, from its Aprendido
      let relay = '';
      try { relay = writeRelay(home, gaps.external ? { ...rec, cierre: cutCierre(rec, gaps.changed, gaps.external) } : rec) === 'written' ? ' · relevo en .waymark/next-prompt.md' : ''; } catch (e) { logHookError('stop-hook relay', e); } // the steps it leaves, for whoever starts next (any agent)
      try { if (home.dir && !home.legacy) learn(home, rec, readTaskRecords(home)); } catch (e) { logHookError('stop-hook learn', e); } // what it observed: gates, areas, procedures (docs/adr/0023)
      try { if (home.dir && !home.legacy) syncIdentity(home.memory, stackOf(home.root)); } catch {} // Identity names the repo's package manager
      try { saveSnapshot(h.session_id, cwd); } catch {} // a turn resumed without a prompt diffs from this close, not the last prompt
      try { closeOpen(home, h.session_id, rec.id); } catch {}
      try { refreshTasks(home, true); } catch (e) { logHookError('stop-hook tasks', e); } // tasks.md: where the work stands, for any agent (docs/adr/0007)
      let context = 0, health = '';
      try { context = sessionState(lines).context; } catch {}
      try { if (home.dir && !home.legacy) health = healthNote([...records, rec], home.slug); } catch (e) { logHookError('stop-hook health', e); }
      const moved = gaps.renamed ? ` · registrada como ${rec.id}: ${gaps.renamed.why === 'offer' ? `el pedido no sigue ni rehace ${gaps.renamed.from.replace(/[a-z]$/, '')}` : `${gaps.renamed.from} no toca archivos de ${gaps.renamed.from.replace(/[a-z]$/, '')}`}` : '';
      let ask = true; // a Claude session the status line watches is measured: the close never asks its %
      try { ask = !(agent.name === 'claude' && watched(h.session_id)); } catch {}
      answer(agent, agent.out.notice(closeNotice(rec, evaluation, { context, ask, extras: [delivered, depsNote, told, notesStop, moved, gaps.external ? `Turno cortado por ${gaps.external.cause}: ningún testigo evaluado` : '', unsaid(askOf(rec, ctx, turn), h.last_assistant_message), relay, pushed, nativeMemoryNote(nativeMemoryWrites(turn.tools)), copiesNote, capNote, health] })));
    } catch (e) {
      logHookError('stop-hook', e);
      // a turn the hook could not judge leaves a record that says so, and the user sees it: never silence
      try {
        const cwd = pinnedCwd(parsed?.session_id, parsed?.cwd || process.cwd());
        let files = [];
        try { files = turnChanged(parsed.session_id, cwd); } catch {}
        if (parsed && fs.existsSync(projectHome(cwd).memory)) appendRecord(cwd, unevaluatedRecord(e, { agent: agent.name, session: parsed.session_id, cwd, files }));
        if (parsed) answer(agent, agent.out.notice(`Waymark: este turno no se evaluó (${String(e?.message || e).slice(0, 80)}); la causa está en ~/.waymark/hook-errors.log`));
      } catch (e2) { logHookError('stop-hook unevaluated', e2); }
    }
  };
  readStdin((text) => { input = text; run(); });
}
