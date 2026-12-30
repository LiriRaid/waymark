# 0100 · Each task has a work order that grows with it

**Status:** accepted (2.0.25). Amends ADR 0086 (the plan of an L3 in `.waymark/plans/`, removed when its task closed) and 0089 (what is added in the middle).

## Context

Only an L3 kept its plan in a file; the agent wrote it a second time by hand, the hook deleted it at the close, and one nobody touched in 14 days stopped being mentioned. A user had one with two of six steps done, waiting for a real test, when they were about to update. What was added in the middle of a task became one more subtask, but nobody looked at whether the one it belonged to was already done.

## Decision

1. **`.waymark/orders/<date>-T<n>.md`**, for every L1, L2 and L3. A work order says what was asked, what was done, with what proof and who looked at it. It is local. A question leaves none.
2. **The agent writes the plan in it and the hook the rest**, from what the agent already said: at the first change, when it checks its work, and at the end of the turn. No second writing and no call of a model. What has not happened is not written.
3. **It stays.** Its hash goes in the task's record, so a later change shows. A task with a step left is not finished, whatever its close says. An order with something open is always shown, with its date and its first open step.
4. **The plans of 2.0.24 go on**: they are copied to the orders byte for byte, and the original leaves only once the copy is the same.
5. **What is added in the middle has its place.** The hook tells the agent what is done, what is left and the next free number: a line more in a subtask that is left, a new one when its subtask is done or there is none, and "no me gusta" reopens the one it is about. The subtask in hand is finished first, numbers never change, and what was done and is touched again passes its tests again.
6. **A message sent while the agent works counts.** Claude Code puts it in the running turn and not as a prompt: it is read as one more ask of the task, in the order and in the record.
7. **"Continúa" keeps the number.** In a session that has closed nothing, "continúa" (or "sigue con T4") goes on with the order left open: the task takes its number, also in the commit and the close, and the hook hands the order whole. Before, a plan taken up another day was closed as a new task and stayed half done for ever.
8. **Shared only if the user wants.** The first large task of a project brings one question; the answer stays in its Conventions and changes with words. What is shared is a clean copy in the project's documentation, with no literal message, path of the machine, commit or name of another project.

It is no ADR: the order tells one task and stays; a decision that will hold after it goes to the project's ADRs.

## Alternatives considered

- **The agent keeps the file as it goes on.** It is the second writing that was left undone. It writes only the plan there (ADR 0099); the rest is the hook's.
- **One file for the project.** It would grow without end, and two sessions would write in it.
- **Orders in git from the start.** They hold the user's own words.

## Consequences

- An agent that writes no plan leaves an order with its ask, its files and its result.
- In a project with no memory yet the task gets its number at its first change, once the agent has written `memory.md`: when the prompt arrived there was no folder to keep it.
- A hook that writes on the first change reads the transcript once more: the cost was kept with no git process.

Specs: `tests/order.test.mjs`.
