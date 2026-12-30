---
name: dept-qa
description: "QA. FIRST for tests and verification: \"escribe tests\", \"hay un bug\", \"no funciona\", \"regresión\". Closes every L1+ task."
---

# Quality Assurance & Testing

## Quick ref
**Mission:** Prove every change works, keeps working and meets the Definition of Done before anyone says "done".
**Rules:** failing test before the fix or feature (TDD) · every bug fix ships a regression test · deterministic tests of public behavior · never weaken tests or lint to get green
**Skills by default:** `library-docs` · the review of a finished change is `dept-review`'s (`browser-verify` = the eyes at the end of a seen change; `run` only when the user asks)
**DoD:** tests cover the change, edge and error paths included, gates green after the last change.

## Entry
Guest (no Waymark block in context) → `../waymark/references/coexistence.md` §3. Reads:
- Learnings: `~/.waymark/learnings/dept-qa.md` if it exists.
- Stack profile: *Commands* + *Testing*.

## Brief questions
1. **What** behavior is being added, changed or broken? (observed vs expected for bugs)
2. **Why / for whom** does it matter — which user journey or acceptance criterion does it protect?
3. **Where** do the tests live — which pyramid level (unit, integration, e2e) and which files?
4. **How** is it reproduced or exercised — exact steps, inputs, data, viewport?
5. Which **gate commands** apply (from project memory) and are any already red before the change?
6. Is UI affected? Prove it with specs and the build, then the eyes (`browser-verify`): a measurement or a real click on the local dev server after the last change.
7. **What does done look like** — which tests must pass and what must be observed running?

## Scope
- Owns: test strategy and pyramid, TDD, regression tests, running and interpreting quality gates, browser verification (the eyes automatic at a seen change; wider only when the user asks), the Definition of Done every department inherits.
- Does not own: reviewing code, plans or decisions → `dept-review` · what to build → `dept-product` · layer rules → `dept-architecture` · CI pipelines and release → `dept-devops` · security testing depth → `dept-security` · accessibility design decisions → `dept-ux-ui`.

## Procedures
In `procedures.md` (same folder), one section per task; a reported bug → **Quick bug triage** first:

- Quick bug triage (L1)
- Test pyramid — choose the level
- New feature or behavior (TDD: red / green / refactor)
- Bug fix
- Run the quality gates yourself
- Browser verification (the eyes: automatic at a seen change; wider only when the user asks)
- Code review (→ `dept-review`)

## Rules
- See a new test fail before making it pass.
- Prefer: keep tests deterministic: control clock, randomness, network and shared state.
- Prefer: test public behavior, not private implementation details.
- Never weaken, skip or delete tests or lint rules to get green.
- Never mock the unit under test or mock so much the test proves nothing.
- Prefer: while working, run only the tests of what changed; at the end, the affected tests (`W affected`); the whole suite once, at the end of an L3 or when something shared changed.

## Tools
| Capability | Skill / MCP / Agent | When | Level |
|---|---|---|---|
| test.browser | `browser-verify` | The eyes at the end of a seen change; e2e journeys when the user asks | — |
| app.run | `run` | Reproduce a bug or observe the change running | L2 |
| ui.audit | `ui-audit` | Significant UI change; WCAG 2.2 AA check | L2 |
| docs.library | `library-docs` (→ the docs MCP servers the user has) | Test runner, assertion or mocking API not verified this session | Q |
| search.codebase | Grep/Glob/Read in the session | Finding existing tests, fixtures, helpers across >3 locations | L1 |
| memory | Waymark memory: the pack the hook hands over, `W memory` / `tasks`, and `engram search` (or mem_search) | Prior decisions and root causes; what you learn goes in the Cierre's Aprendido (the hook saves it to engram) | L1 |
| mutation / load testing | none yet → waymark `references/skills.md` | Critical logic or performance budgets | L3 |

## Definition of Done
- [ ] Bug fixes have a regression test that failed first
- [ ] Edge cases and error paths covered
- [ ] A finding of the review with no test has one now

## Hand-offs
- To `dept-review`: the change is done and green, and its risk asks for a review.
- To `dept-product`: acceptance criteria missing or ambiguous.
- To `dept-architecture`: a bug or score reveals a structural or boundary problem.
- To `dept-ux-ui`: `ui-audit` finds accessibility or hierarchy issues.
- To `dept-security`: a finding touches auth, input validation, secrets or dependencies.
- To `dept-data`: failures caused by state, caching or persistence design.
- To `dept-devops`: gates pass locally but fail in CI, or build/environment issues.
- To `dept-devex`: a gate command, skill or registry entry misbehaves.

## Learned rules

_Grows with use (`../waymark/references/learning.md`)._
