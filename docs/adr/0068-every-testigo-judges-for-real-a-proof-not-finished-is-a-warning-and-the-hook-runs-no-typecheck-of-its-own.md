# 0068 · Every testigo judges for real: ✔ passed, ✘ failed, ⚠ not finished, and the hook runs no typecheck of its own

**Status:** accepted (2.0.22, in the making). Supersedes the skip of ADR 0065. The user, 2026-11-27: "la idea es que los turnos, rutinas y testigos ya no salgan con X o con el triángulo, que todos salgan con Check … el triángulo es cuando no se terminó, que es por permisos o porque no se probó; la idea es que todo se pruebe dentro de la tarea".

## Context

ADR 0065 made the Stop hook skip a typecheck that took 10 s or more and ask the agent to run it. A real project's typecheck takes 11 s, so the skip became Verificar ✘ with a block (3 tasks there, 1 in another real project) and the user asked "hacer la rutina de verificar qué falló para cerrar ese turno". More widely, a testigo marked ✘ both a proof that ran and failed and a proof nobody ran, so a red record could not tell a broken change from an unfinished one.

## Decision

- The Stop hook no longer re-runs the repo's typecheck when the agent ran no gate (no `ctx.rerun`): the task runs its own typecheck and its related tests (the owed checklist says so), and the hook judges what ran. The threshold and the kept time of ADR 0065 (`WAYMARK_SLOW_GATE_S`, `.gate-time.json`) are removed; `rerunGate` stays for the manual `W testigos` and `W evaluate`.
- ✘ means a proof that ran and failed (the gate or a test after the last change, a secret) or a rule broken after the fact (the first window after the first change). Every other gap (no gate ran, no review, no build, no memory search, a field of the Cierre missing) means the proof was not finished: the step is **⚠**, `pass` stays false for the gaps and the record, and `evaluate()` scores it as ⚠ (not counted as ✔, not a failure). The cause stays in `unresolved` and in the suggestion of the notice.
- A testigo that does not apply does not appear (`when` conditions of `routine.json`, kept): an API-only task carries no Ojos.

## Alternatives considered

- Keep the hook's typecheck and only drop the time threshold: every close would wait 8 to 40 s again, the dominant cost ADR 0065 removed, for a proof the task should run itself.
- Count ⚠ as ✔ in the score: it would hide what was not tested; ⚠ is shown and left out of the passes.

## Consequences

A close with no gate says Verificar ⚠ in seconds instead of waiting for a typecheck or reporting a false ✘. The score reads "n/m · k ⚠" with k the proofs not finished. Specs: `tests/honest-testigos.test.mjs`; the old slow-gate specs were removed.
