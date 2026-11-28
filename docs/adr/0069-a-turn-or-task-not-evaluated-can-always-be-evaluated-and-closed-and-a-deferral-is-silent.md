# 0069 · A turn or task not evaluated can always be evaluated and closed, and a deferral is silent

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27: "cuando se usa waymark en los proyectos debe permitir evaluar y finalizar las tareas, turnos, testigos, rutinas".

## Context

62 turns in a real project and 59 in another real project stayed "not evaluated" (all "deferred: a background task is still running"); 56 of the 62 had a task of the same session closed afterwards and were still listed, 4 stayed under "Started, not closed" and `W done` could not reach them (no Work in progress line). The user asked the agent six times to evaluate and close them; the agent had no command and read Waymark's code to find a way. Every deferral also printed "este turno se evaluará…" (126 of 277 Stop runs).

## Decision

- `W evaluate [<ID>… | --all]` evaluates and closes what was never closed: it runs the task's checks (`testigos.mjs`: chain, commit, secrets, the typecheck of memory.md), removes the matching open turns from `open.json`, and writes a chained `{kind: "resolved"}` record that covers the turns left not evaluated. It never fails and the hook never blocks the command that closes. `W done <ID>` falls back to the same when the task has no Work in progress line.
- A turn not evaluated is covered, by itself, by a later close of its session, by a later close that holds one of its files (another session finished the work), or by a `resolved` record (`unjudgedRows`).
- A deferral for a background run is silent: the record keeps it with its files and the turn is judged when the notice arrives; no message is shown.

## Alternatives considered

- Only widen `W done`: it confirms a task the user judged done; it does not evaluate, and turns not evaluated have no ID.
- Delete the unevaluated records: the chain forbids editing a record and the history of what was deferred is the evidence of the next reading.

## Consequences

Nothing stays "not evaluated" or "started, not closed" for good: it closes by itself when the work was finished later, or by the user's word with one command. Specs: `tests/evaluate-close.test.mjs`.
