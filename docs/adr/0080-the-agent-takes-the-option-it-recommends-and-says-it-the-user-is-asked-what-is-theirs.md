# 0080 · The agent takes the option it recommends and says it; the user is asked only what is theirs

**Status:** accepted (2.0.23). The user, 2026-12-29: "son muchas decisiones que me tira por cosas que a veces el mismo agente puede decidir que pueden ser las recomendadas y refutarlas"; "que decida lo recomendado". Replaces the rule "the user decides, never you" and ADR 0010's window before every first change.

## Context

From 2026-12-16 to 2026-12-29 the user answered 373 questions. Where one option was marked as recommended and they picked an option, it was the recommended one 255 times of 256. Their 70 typed answers were mostly more instructions, not a different option. The window was costing a wait and almost never changing the work.

## Decision

- The agent takes the option it would recommend and says it in one line, again in the reply: `Decidí: <what> ← <why>`. The user refutes what they do not want.
- It asks, in one call, only when the action cannot be undone, leaves the machine, changes behavior not asked for, or has no clearly better option.
- L2 and L3 start with the plan by subtasks; the decisions are the plan's.
- Review findings with a clear fix are applied, and every finding is listed with its `file:line`, applied or left.
- The Decision testigo passes with a `Decidí:` line, an answered window or, at L1, a `Camino:`; the lines are kept in the record (`observed.decided`). A structural change stays a question of its own (ADR 0043).
- A permission window (`Sensitive allow:`, `Eyes allow:`) owes no recommended option.

## Consequences

Fewer waits, and a decision that was wrong is found by reading a line instead of a diff. The cost is that a wrong one is found after it was built: that is why what cannot be undone is still asked. Whether the user refutes many is to be read in the next real use.
