# 0086 · The level comes from the risk, and the plan is judged before it is built

**Status:** accepted (2.0.24). The user, 2026-12-29: "primero se arma el plan y aquí entra el juicio […] y de ahí cuando se completa se lanza el review para ver si todo lo del juicio pasa"; "un juez en L2 y dos en L3"; "menos tiempo, menos consumo de tokens".

## Context

146 tasks were measured (medians): an L1 takes 1.6 minutes and 8 model responses, an L2 15.9 and 42, an L3 25 and 66. Each response reads the whole context again, about 195k to 285k tokens, so the number of responses is the largest cost. Three things added responses without adding proof:

- The level was counted: a third changed file made a small task an L2, with its build and its review.
- The plan was a line of subtasks. What was found while exploring was not written, so it was explored again, and the judgement of the plan was rare and never answered by the review.
- The eyes were asked to come back at every step, and each test of a task had its own run.

## Decision

1. **The level is risk and clarity.** L1: understood, one behavior, low risk, however many files. L2: several steps or a decision. L3: structure, migration, a new module, or more than a session. The declared level stands; the hook raises an L1 only for a fact, and says which: a critical path of `routine.json`, or non-test code over its `risk` limits.
2. **The plan by level.** L1: one line. L2: in the chat. L3, or an L2 over several sessions: `.waymark/plans/<task ID>.md`, from one template. *Encontrado* is the map, not explored again. The card, `tasks.md` and `W tasks` point at an open plan; it leaves when its task closes as done.
3. **The judgement comes before the code.** One blind judge at L2, two at L3 or on a critical path. It leaves at most 7 checkable points, `J1 … J7`.
4. **The review answers them** (`J1 ✔ <evidence>` or `J1 ✘ <file:line>`) and then looks for new bugs. It is still one review.
5. **The testigo "Juicio"** records whether the judgement ran before the first code change and whether each point was answered. It never blocks; a stated skip is an exception.
6. **Fewer and fuller responses.** Read together, edit together, the specs of a task seen red in one run, one look at the screen at the end.

## Alternatives considered

- **Two judges at every level.** A judge costs about 90k tokens; at L2 the second was not shown to pay.
- **The hook runs the judgement, or stops the code until it ran.** It would drive the agent; the hooks record and advise (ADR 0067).
- **Drop the levels.** The records, the testigos and the measures of older versions are read by level.

## Consequences

- An L1 of a few small files no longer owes a build or a review. An L1 on a critical path now does.
- The `Juicio` testigo reads the points the agent wrote; that a judge is right is not something it can know.
- "ego was revisited N times for M steps" is no longer recorded: it asked for the opposite.
- Faster is a goal, not a result: the next 10 to 15 tasks are measured against the figures above.

Specs: `tests/plan-judgement.test.mjs`.
