# dept-review · Procedures

Loaded on demand from `SKILL.md` → *Procedures*. Read only the section the task needs.

### Choose the depth
| Depth | When | What runs |
|---|---|---|
| None | no risk can be named, whatever the size or the level: the hook records `riesgo bajo` | nothing: the tests are the check; text, docs and styles with no effect on behavior are read again |
| Plan | before the first code change: a risk the plan names, or a decision with several reasonable options | `judgement`, mode *plan* (how many judges: its table) |
| Normal | L2 or L3, at the end: the plan names a risk, or the change touches a sensitive path (`waymark/routine.json` → `risk`) | one `code-review` |
| Deep | the user asks ("juicio", "a fondo", "dos jueces"), or an L3 whose risk appeared while building | `judgement`, mode *code* |

An L1 with a named risk has its judge before the code and no review after it: read it again and answer the points J. Say the depth and the risk in one line before starting.

### Normal code review
1. Wait for the end of the task: the code and its tests done, the related tests green.
2. Run `code-review` once, in the foreground, over the whole change.
3. It reads the changes git already tracks in this repository. New files not yet added, and other repositories the task changed: `W review <those files>` as well, and read their diff with its checklist.
4. No `code-review` in this agent: `W review <all the task's code files>`; read the diff against the checklist and write each finding with its `file:line`.
5. Give it the points of the plan's judgement: it answers each one first, `J1 ✔ <evidence>` or `J1 ✘ <file:line>`, and then looks for new bugs.
6. Go to *Answer and fix the findings*; a ✘ is a finding.

### Deep code review (two blind judges)
1. Load `judgement` and follow its mode *code*. It contains the normal review: do not run another.
2. No sub-agents here: one pass, reported as one ("una pasada, sin segundo juez"); nothing is called confirmed.

### Judge a plan or a decision
1. Load `judgement` and follow its mode *plan*.
2. The verdict is the corrected plan and its points J1 … J7, never the sum of both; the review at the end answers them.
3. Skipped (the user says so, with a risk named) → `Juicio: omitido (<why>)`. What is left for the user goes in the choice window, once, with the recommended option.

### Answer and fix the findings
1. Verify each one in the code: reproduce it, or read the path that leads to it and its callers. A finding nobody can show falls, and is listed as left with that reason.
2. Fix those with a clear fix, the smallest change each. One that changes behavior nobody asked for goes to the user.
3. A bug fixed gets the test that would have caught it, seen red first.
4. List every one, none dropped: `Decidí: <applied | left> <file:line> ← <why>`.
5. Run the related tests and the gate again. Look again at only what the fixes changed and what uses it, never at the whole change. After two rounds with something still open, stop and give it to the user as it is.

### Quality score (L3 or explicit request only)
Define the unit (module, feature, context). Score each area 1–10 against the project's own profiles. For every area < 8 give a fix with `path:line`. ≥ 8 everywhere = healthy · 6–7 = log and schedule · < 6 = fix before merge.

| # | Area | Evaluate |
|---|---|---|
| 1 | Architecture conformance | Checklist of `architectures/<arch>.md` passes; names reveal the domain |
| 2 | Boundaries & dependencies | No forbidden imports; shared code truly shared |
| 3 | Framework best practices | Stack profile idioms; no deprecated APIs |
| 4 | State & data flow | Single source of truth, explicit ownership, no hidden mutation |
| 5 | Clean code | Small units, no dead code, clear names |
| 6 | Maintainability | Single responsibility, low coupling |
| 7 | Type safety | No untyped escapes or needless casts |
| 8 | Testing | Logic, edge cases, regressions covered; low mocking |
| 9 | Styling architecture (UI, else N/A) | Tokens over literals, no specificity hacks |
| 10 | Config & secrets | Injected per environment, nothing hardcoded |
| 11 | Error handling & observability | Handled at boundaries, logged with context |
| 12 | Scalability & performance | No god units, N+1 or unbounded work |
| 13 | Regression risk | Changes isolated, no silent coupling |

Output: table `# · Area · Score · Verdict`, then `Overall: XX/130 (X.X/10)` (exclude N/A and say so), then `Issues to fix (score < 8)` as `[Area] — problem — path:line — fix`.
