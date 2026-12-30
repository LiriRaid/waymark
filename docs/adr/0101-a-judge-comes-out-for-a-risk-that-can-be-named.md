# 0101 · A judge comes out for a risk that can be named, and the work does not stop for what is authorized

**Status:** accepted (2.0.25). Amends ADR 0086 (one judge at every L2, two at every L3), 0027 and 0083 (a review by level or size), 0081 (two agents over a decision). The user, 2026-12-30: the judge and the review come out only for a concrete risk.

## Context

Since 2.0.24 every plan of an L2 had a judge and every plan of an L3 two, and the review ran for an L3, five files or 100 lines. A size says how much there is to read, not what can go wrong: a long change its tests prove paid for agents that found nothing to say, and a short one that changed a contract had none at L1. The agent also asked again for each step of what the user had just accepted, or ended a turn announcing a step it was already allowed to take.

`stuck.md` stopped a task at the second failed fix. In 394 recorded sessions of one machine (2026-12-30), a check that failed, was given a fix and failed with the same message was followed over its next fixes:

| Failed fixes of the same cause | Times reached | The next fix failed the same way |
|---|---|---|
| 1 | 95 | 6 |
| 2 | 6 | 1 |

Of the 95, 35 were seen passing at the next fix, 19 moved on to another failure and 35 were not run again in that session. Stopping at the second would interrupt work that is nearly always about to come out; six cases of two are too few to say more than that. The count sees only checks that print a message, not a screen the user rejects.

## Decision

1. **One rule.** A judge or a review comes out for a risk that can be named, or, light, for a decision with more than one reasonable option. The level and the size call nobody.

   | What the task has | L1, L2 | L3 |
   |---|---|---|
   | A named risk | one judge | two, and a third only when they disagree |
   | Only a decision | one, light | one, light |
   | Neither | none | none |

   The risks: data that cannot be recovered, security and permissions, something others already use, concurrency, deployment and environment, payments, a behavior no test watches.
2. **The plan names it**: `Riesgo: <which, for whom>`, or `ninguno` and why. "Alto" names nothing. The work order keeps the line.
3. **The testigos read that line.** "Juicio" is due at any level when it names a risk, and "Review" at L2 and L3 for that risk or for a sensitive path of `routine.json`, which is a risk with its name. With neither, nothing is owed and nothing is a gap. `routine.json` has no limit of size; a project that wants one sets it in its `.waymark/risk.json`. The notice before a delicate file, which only an L1 had, comes at every level when the plan names no risk; a risk found then, or named later in the chat, is judged when it is found, and that is not late.
4. **After a finding is fixed**, only what the fix changed and what uses it is looked at again.
5. **A short "sí"** answers the last proposal with its necessary steps. The prompt hook says so when the reply before it ended proposing something. What the proposal did not say and cannot be undone, or leaves the machine, is still asked.
6. **A turn does not end announcing a step that is authorized**: it is done.
7. **Three failed fixes of the same cause** stop the task to think again from the root. The real state is looked at from the first one.
8. **A commit holds the tests and the documentation of its change**, also a suggested one.

## Alternatives considered

- **The hook decides the risk from the code.** It sees paths, not contracts or concurrency; the paths it does know still count.
- **Ask for a line that justifies each missing judge as a gap.** The user: if it cannot be named there is no judge, and it does not count as a failure.
- **Keep the stop at the second failed fix.** The measure above.

## Consequences

- An agent that names no risk where there is one gets no judge. The sensitive paths and the tests are what is left to see it.
- That a decision was judged is not checked by a testigo: a hook cannot tell which option was reasonable.
- "Fewer repeated questions" is a goal until it is seen in real tasks.

Specs: `tests/plan-judgement.test.mjs`, `tests/risk.test.mjs`, `tests/order.test.mjs`.
