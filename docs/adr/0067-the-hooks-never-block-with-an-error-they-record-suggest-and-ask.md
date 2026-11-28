# 0067 · The hooks never block with an error: they record, suggest and ask

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27: "que el hook no ande bloqueando cada vez y tire un error que bloquee solo lo que en verdad es necesario pero sin mostrar un error sino que consulte, que pregunte, que sugiera".

## Context

The reading of 2.0.21's real use (2k of `docs/plans/2.0.22.md`): 57 of 277 Stop runs were a block (21 %); in a real project 18 of 34 tasks and in another real project 7 of 33 recorded one, each an extra round of the agent that the user saw as "Stop hook feedback: …". The causes were proofs owed after the Cierre was written (build, review, Ojos), a Cierre missing, review findings that "never reached the user" and a failed gate. The block did not make the work better; it made the task end twice and left turns "not evaluated".

## Decision

- Every testigo of `routine.json` has `enforce: record`; the ones that were `block` carry `owed: true`. The Stop hook does not answer with `decision: block` (nor a Cursor followup, an Antigravity `continue` or a Gemini deny) for anything missing. What the close lacks is recorded in red (✘ or ⚠ with its cause, kept in the record's `unresolved`) and handed back as a **suggestion** in the notice of the close, with the way to finish it (`W done "<ID>"`). An L1 reply with no Cierre is recorded under the ID the hook assigned and says the Cierre is missing; an L2+ turn with changes and no Cierre is a task still open (an unevaluated `deferred: no Cierre yet` record with its files, the task's start kept) so the next turn continues it and its Cierre is judged whole; a Q that prints a Cierre gets a notice.
- The checklist (`owedAtClose`) is handed at the first change of an L2+ task. It says the review and the tests run in the foreground (a background run defers the turn), and that the review's findings are listed to the user and asked in the choice window, all of them, in the same turn and **before** the Cierre.
- The pre-tool hook still stops, asking, what is a real permission: a sensitive path or credential, a repository the task does not name, a push or a pull request (`Push:` and `PRs:` are the user's), a migration, a structural move, and the first change before the choice window. A commit whose message lacks the `Waymark-Task` trailer is no longer denied: the hook adds the way to write it as context and the commit goes through.
- The prompt hook's brake stays opt-in advice (`WAYMARK_BRAKE_MODE`), as before.

## Alternatives considered

- Keep one block per task, for the proofs only: it still costs the extra round and shows the error the user asked to be rid of.
- Ask every gap in the choice window: more steps and tokens for what the record and the notice already carry; the window stays for decisions that change the work.

## Consequences

No Stop run ends a task twice. A close that lacks something is honest in the record (the score and the red testigo say so) and the user closes it with `W done`. The cost is that an agent that skips the checklist is no longer pushed back: the quality of the close now rests on what the hook hands at the first change and on the measure of the card. Specs: `tests/zero-blocks.test.mjs`; the conformance cases of the Stop (`stop.no-cierre-is-recorded-and-suggested`, `stop.second-stop-never-blocks`, `stop.gate-after-the-last-change-is-judged-not-required`) now hold for every adapter.
