# 0095 · A task closes in ✔ because it was asked in time, and nothing stops the work

**Status:** accepted (2.0.25). Amends ADR 0067 and 0068 (what the hooks record), 0079 and 0091 (how a permission is asked), 0086 (an L1 judged as an L2) and 0016 (the brake that stopped a prompt).

## Context

In 2.0.22 and 2.0.23, 85 to 94 % of the tasks closed with no ✘, but a third with everything in ✔. `bench/rejudge.mjs` judges the recorded tasks again from their transcripts: of 88, half still had a ⚠. Read one by one, they were of three kinds.

- **Not done in time.** The suite, the build, the review or the look were really missing. The list of what a task owes was handed with its first change, in one long paragraph, and not again: the agent learned what was missing at the next task.
- **Not owed.** A decision asked of an L1 that had nothing to decide; the memory the hook itself could not hand; the tests of an L2 that nobody announced, because an L1 was judged as an L2 at the end.
- **Read wrong.** A suite in the background, the project's own test script, a reason ("Tests: no (…)") that was read only after a block, when no hook blocks since 2.0.22.

Four places could still stop the work: a secret file in Claude Code, refused to open a window; every permission in an agent that cannot ask; a "sí" that never reached the model; and `WAYMARK_BRAKE_MODE=block`.

## Decision

1. **The list arrives when it can still be done.** When the agent runs a check or a commit after changing code, the pre-tool hook tells it, in a few lines, what the task still owes. It is read by the same code that judges the close (`owedNow`), with no git process; a list already said is not repeated, and a task hears three at most. Before the first change it says when no department is loaded.
2. **What is not owed does not appear.** `Decisión` in an L1 only when something was decided. A memory that could not be handed is written down as the hook's failure.
3. **⚠ is for what could not be done, with its reason**, which the record keeps (`evaluation.reasons`). What the user left out in their words is `omitted`, neither ✔ nor ⚠.
4. **The level is the one the task said.** It moves only during the task, in a line with its reason ("Sube a L2: …", "Baja a L1: …"). An L1 about to change a delicate file is told before the change. What the hook sees otherwise at the end is recorded and changes nothing; a question that changed files is the smallest task.
5. **No hook refuses a call that can wait for a yes, stops a prompt or holds the end of a turn.** Claude Code asks for a secret file in its own prompt, whose yes runs that call. Where the agent cannot ask, or the user left it an errand (`~/.waymark/.errands.json`), only the call that cannot be undone or leaves the machine (a secret, a push, a pull request, the account) is set aside, and the text says to go on with the rest; anything else is told and runs.

## Alternatives considered

- **Send the agent back at the end of the turn.** One more round on every task, and the "Stop hook feedback" error the user asked to remove.
- **A command the agent runs before it closes.** One more step to remember, which is what failed.
- **Drop the testigos that fail most.** They were right in most cases: the proof was missing.

## Consequences

- The window that asked how long a secret's yes lasts (ADR 0091) is gone: a yes lasts the session. The user's words, or `Sensitive allow:` in `preferences.md`, still give another length.
- A task that runs no check at all after its change gets no list, and closes with its ⚠.
- That the lists turn into more ✔ is measured only in new sessions: the recorded tasks never received them.

Specs: `tests/closes-green.test.mjs`, `tests/zero-blocks.test.mjs`, `tests/asks.test.mjs`.
