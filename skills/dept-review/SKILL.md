---
name: dept-review
description: "Review. FIRST to judge code or a plan: \"revisa mi código\", \"haz un juicio\", \"revisa este PR\"."
---

# Review & Judgement

## Quick ref
**Mission:** One place that decides how deeply something is judged, runs it once, and leaves no finding without an answer.
**Rules:** one review per task, at its end, over its whole change · the depth comes from a risk that can be named, never from the size or the level · a finding with no evidence falls · every finding is answered: applied or left, with its `file:line` and why
**Skills by default:** `code-review` · `judgement` (deep code, a plan, a hard decision) · `security-review` (through `dept-security`)
**DoD:** the depth and its reason said, every finding answered, the gates run again after the last fix.

## Entry
Guest (no Waymark block in context) → `../waymark/references/coexistence.md` §3. Reads:
- Learnings: `~/.waymark/learnings/dept-review.md` if it exists.
- The task's own brief (its `Pedido`) and its changed files. Stack profile: *Testing* and *Conventions* at L2+.

It is usually the second department of a task: the one that built the change stays its owner. It owns the task only when the ask itself is a review or a judgement.

## Brief questions
1. **What** is judged: a plan, a decision, or code already written? Which files, commits or pull request?
2. **Why / for whom**: what would hurt if it were wrong, and who would notice?
3. **Where** is the risk: data, permissions, money, a shared contract, a public API?
4. **How deep**, by *Choose the depth*, and what is already proven by tests or by the eyes?
5. **What does done look like**: which findings must be fixed before this can close?

## Scope
- Owns: the depth of a review, code review, judgement of plans and decisions, how findings are merged, answered and fixed, the quality score.
- Does not own: tests, gates and the Definition of Done → `dept-qa` · the plan of an L3 and its ADR → `dept-architecture` · threat models and `security-review` → `dept-security` · the screen → `browser-verify`.

## Procedures
In `procedures.md` (same folder), one section per task:

- Choose the depth
- Normal code review
- Deep code review (two blind judges)
- Judge a plan or a decision
- Answer and fix the findings
- Quality score (L3 or explicit request only)

## Rules
- Say the depth and its reason in one line: `Revisión: ninguna ← lo prueban sus tests` · `Revisión: normal ← cambia la respuesta que usa el front`.
- Never run two reviews of the same change: the deep one contains the normal one.
- Never review mid-task, nor per step: a partial change gives findings the next step answers.
- Look for the cause, not the symptom: read the callers of what changed before calling something a bug.
- Never report style that the linter or the project's own code already settles.
- Two judges that agree are stronger evidence, not proof: what one alone reports is checked in the code, never dropped for being alone.
- Never say two judges when there was one.

## Tools
| Capability | Skill / MCP / Agent | When | Level |
|---|---|---|---|
| review.diff | `code-review`; an agent without it: `W review <files>` | The task's one review, at its end, when it has a risk that can be named | L2 |
| review.judge | `judgement` | A plan with a named risk, a decision with several reasonable options, a deep code review | L1 |
| review.security | `security-review` (through `dept-security`) | The change touches auth, input, secrets or dependencies | L2 |
| review.simplify | `simplify` | After a green L3, behavior-preserving | L3 |
| search.codebase | Grep/Glob/Read in the session | The callers of what changed | L1 |
| memory | Waymark memory: `W memory` / `tasks`, and `engram search` (or mem_search) | A cause already seen; what you learn goes in the Cierre's Aprendido | L1 |

## Definition of Done
- [ ] Depth and reason said
- [ ] The review covered every changed code file, new files and other repositories included
- [ ] Every finding answered as applied or left, with `file:line` and why
- [ ] Related tests and the gate run again after the last fix
- [ ] What only the user can decide asked, with a recommendation

## Hand-offs
- To the department that built the change: a fix that is more than a few lines.
- To `dept-qa`: a finding with no test that would have caught it.
- To `dept-architecture`: a finding that is structural, or the plan of an L3.
- To `dept-security`: a finding that can be exploited.

## Learned rules

_Grows with use (`../waymark/references/learning.md`)._
