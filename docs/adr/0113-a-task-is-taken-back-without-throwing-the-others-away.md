# 0113 · A task is taken back without throwing the others away

**Status:** accepted (2.0.25). Builds on ADR 0112 (which commits are of a task) and ADR 0097 (the tests of what changed). The user, 2026-12-30.

## Context

In a supply chain a faulty batch is withdrawn, not the whole warehouse. With an agent it was "undo what you did", done by hand: it forgot a file, broke what came after, or rewrote the history.

## Decision

1. **First what it is.** `waymark recall T5` shows what the task touched, its decisions, who worked on those files later, and what git does not undo. It tries the reversal in a copy that it removes, and changes nothing.
2. **What is built on it is said with the file and the line**: the lines another task changed too, a file that would leave and is still imported, a name nobody would declare any more.
3. **Two ways when there is something on top**, and the user chooses: take both back (`--with`), or only this one and correct those lines (`--fix`).
4. **A new commit reverts it; the history is never rewritten.** `--apply` leaves it in the files with no commit and names the tests to run; `--commit` closes it; `--undo` leaves everything as it was. With unsaved changes it does not start.
5. **It is the user's to allow**: the agent's own prompt says which task, how many commits and files. In an errand it waits.
6. **A migration stays.** It may have run somewhere; it is undone by another one. A published version, a deployment and a dependency are listed apart, with what to do.
7. **The task is not deleted from the chain.** A signed `recall` record says when, why and by which task; its order and `tasks.md` say so, and it is no longer an example for a like task.
8. **Also in words**: "quita lo que hiciste en la T5". The verb has to fall on the task, not on a piece of it.

## Alternatives considered

- **`git revert` by the agent.** It is what this uses, but alone it does not know which commits are of a task, nor sees a name that is gone with no clash.
- **Run the tests by itself before the commit.** The agent already runs them its project's way, and its result stays in the record.
- **Reset the branch.** It throws away the later tasks.

## Consequences

- A name used through a template, a route or an injection by name is not seen; the tests are. A very common name is asked only where it is imported, in JavaScript.
- In a real session the first of three tasks was taken back while the third used its code: the agent saw both clashes in the plan, kept what the third needed and left the other two passing, in 31 seconds.
- A file another task deleted, a commit that carries two tasks, and what the user changes meanwhile are never decided in silence.
- A task never committed cannot be taken back: it is said, with its files.
- In 1,339 real messages the words started it zero times, and none asked for it: how people really say it is still to be seen.

Specs: `tests/recall.test.mjs`.
