# dept-qa · Procedures

Loaded on demand from `SKILL.md` → *Procedures*. Read only the section the task needs.

### Quick bug triage (L1)
1. **Recall:** the learned memory by symptom (`engram search "<symptom>"` or mem_search); known → apply it.
2. **Reproduce the symptom precisely** from the user's words or screenshot: what, where, when it works and when it does not (e.g. "works after refresh, fails after navigating").
3. **Locate the exact target** (element, file, selector, function) and read only the relevant lines.
4. **Stale view after an action?** Check what reloads it: another tab or window (`window.open`, `target="_blank"`), a cache in a service or store, a reused route or component that does not re-fetch. Rule this out before blaming the backend.
5. **Explain every symptom** with one cause; a cause that explains only some of them is not the cause yet.
6. **Evidence:** observe the real state, or give the user the one-line check (*When stuck* → plan B).
7. **Smallest fix**, then the L1 gate (lint/typecheck of changed files); symptom, cause and fix go in the Cierre's Aprendido (the hook saves it).

### Test pyramid — choose the level
1. **Unit** (most): pure logic, services, state, mappers. No network, DB or browser.
2. **Integration** (fewer): component + template, endpoint + DB, repository + real store. Test the seam.
3. **End-to-end** (fewest): critical journeys only (login, checkout, main CRUD), with `browser-verify` when the user asks.
4. Put each assertion at the lowest level that can prove it.

### Which test: update, add a case, or a new file
Before writing one, look for the tests that already cover the function (`W affected <file>`, the file of the piece and of who uses it) and say it in the plan: «actualizo», «añado un caso» or «nueva».

| The ask | The tests |
|---|---|
| Changes how something works | **update** its test to what is asked, see it red, build |
| Fixes a failure | correct the test that should have seen it; with none, a case more in the **same file** |
| Adds to the same function | a case more in the same file |
| Takes a function away | its tests go with it, in the same commit |
| A new function | a new file, only here |

An updated test says what it checked before and what it checks now. A test that fails and the ask did not touch → the code is wrong, not the test. A change that does the same as before (a refactor) keeps its test untouched and green: `Tests: igual (<why>)`.

### New feature or behavior (TDD: red / green / refactor)
Per task of the plan, in three steps:
1. **RED:** by function, never by file or by inner detail; each test prepares its data, does one action and checks what its user sees or receives, in the project's own style (`test model` in memory.md). One test per rule asked and one per existing behavior the change touches, no more; an edge case (empty, null, limit, error, permission) only where the rule has one. Write the specs of the task together and run them once: each fails for the expected reason (an assertion, not an import).
2. **GREEN:** the minimum code for all of them, in one response where it can be, and the same run once. No branches "for later".
3. **REFACTOR:** only when there is something to clean; the same run again after it.
4. While working, only the test of the subtask. At the end, once and in one command per repository: typecheck, build and the affected tests; the whole suite at L3 or when something shared changed, with `W suite`: it starts with what failed, does not repeat a pass of the same code and names the slow and the unstable tests. What is joined with no import (templates, routes, injection by name, queries) is not in `W affected`: add the tests of that area by hand.
5. A slow or flaky test is written down and mended apart: never skipped, loosened or run again until it passes.

### Bug fix
1. **Reproduce:** exact steps, input, observed vs expected. UI: reproduce with a failing spec (or the eyes of `browser-verify` for what only a screen shows).
2. **Root cause:** hypothesis, confirm with logs, debugger or a minimal test. Do not patch the symptom.
3. **Failing regression test** at the lowest pyramid level. Run it; it MUST fail.
4. **Fix:** smallest change that addresses the root cause. The regression test MUST now pass.
5. **Gates:** run the gates for the level; rerun the original reproduction steps.
6. Structural cause → hand off to `dept-architecture` and note it in the report.

### Run the quality gates yourself
Commands come from project memory → *Quality gates* (`<project>/.waymark/memory.md`), else `../waymark/stacks/<stack>.md` → *Commands*. Never invent a command; if none is verified, discover it per the stack profile, run it once and record it in project memory.

| Level | Gates |
|---|---|
| L1 | typecheck · lint (changed files) · affected tests |
| L2 | L1 + build |
| L3 | typecheck · lint · full test suite · build |

1. Run non-interactively (no watch mode). Read the first error; fix top-down: typecheck → lint → test → build.
2. Erroring file in your diff → it is yours, fix it.
3. Not in your diff → prove it is pre-existing in a clean copy of HEAD that never touches the user's changes: `W copy HEAD` (a short folder Waymark owns; it prints the install step for a Node repo, from the store, never a link to the repo's `node_modules`) → rerun the exact failing command there → `W copy --remove <path>`. Fails there too = pre-existing; quote command and error ("comprobado en copia limpia de HEAD: falla igual"). Never `git stash` the user's work (staged state and new files can be lost). The command is not allowed (permission denied, no git) → do not retry: write "previo: no comprobado (sin permiso para <command>)".
4. Never skip, comment out or loosen a test or lint rule to get green.
5. After 3 honest attempts, stop and report the remaining failures verbatim; do not claim done.

### Browser verification (the eyes: only when the user asks)
When the user asked to look, the eyes run once, at the end of the task that changes something seen: `browser-verify` → `modes/eyes.md` (localhost only, the user already logged in, never credentials; ego-browser first, the agent's panel next, Playwright where the project declares it). Beyond them it is never offered; when the user asks:
1. Start the app with `run` (dev command from project memory or the stack profile).
2. With `browser-verify`: golden path, then at least two edge cases (empty, error, long content, slow network).
3. Console and network: no new errors or failed requests.
4. Check narrow (mobile) and wide (desktop) viewports, keyboard navigation and visible focus.
5. Screenshot visual changes and mention them in the report.

### Code review
It is `dept-review`'s: the depth, the review and the answer to each finding (`../dept-review/procedures.md`). What QA gives it: the related tests green before, and the test a fixed bug was missing after.

## Anti-patterns
- Declaring done without running the app or the tests.
- Tests that assert on mocks instead of outcomes.
- Flaky tests "fixed" with retries or sleeps.
- Claiming "pre-existing" without the clean-copy proof, or stashing the user's changes to get it.
- Using gate commands that were never verified in this project.

## References
- ISO/IEC/IEEE 29119 (Software testing) · ISO/IEC 25010 (Product quality)
- ISTQB Foundation Level: https://www.istqb.org
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- Kent Beck, *Test-Driven Development: By Example*
