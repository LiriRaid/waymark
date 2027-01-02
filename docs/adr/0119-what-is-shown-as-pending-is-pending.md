# 0119 · What is shown as pending is pending, and a task is named by what it did

**Status:** accepted (2.0.26). Amends ADR 0007 (`tasks.md` and the handoff) and 0088 ("where was I?").

## Context

The first session after 2.0.25 asked "¿por dónde voy?" and read as pending a handoff and three open tasks whose work had been published the day before. Nothing took them away: a handoff left only with the close of its own task or after seven days, and an open task waited for somebody to run `done`. In the 832 records of that project, 93 of 437 questions were notices of the app, and 38 of 311 tasks were named by the context another session had put before their ask. And each task that touched only plans kept out of git was followed by a request to propose its commits, though it had been answered.

## Decision

1. **An open task leaves by itself when what it waited for happened.** Two cases, both read from what was written, with no model: its last step names only a delivery (push, CI, pull request, signature, tag, publication) and the newest release holds its commits, found by their `Waymark-Task` line; or a later task took up every step it had left. Its line goes to `history.md`, its record is not touched, and the next session is told in a line.
2. **The handoff of a finished task goes** when its release is out and another task closed after it. That of an unfinished one stays.
3. **Git is asked only when something may leave.** A project with nothing open pays nothing at the start of a session.
4. **What a close says stays out of git is kept** in `.waymark/out-of-git.json`, as the file or folder git lists as untracked. No commit is asked for it again, until git follows it.
5. **A list names a task by the title of its close;** with none, by its ask, and by what it learned when the ask is only the context of another session. The record keeps the ask whole.
6. **A notice of the app is no question,** and a task left open for several turns is one line.

## Alternatives considered

- **Close every open task a release holds.** A task half done and published would vanish with its steps left.
- **Ask the user which ones are done.** `waymark check` already does, and the list had grown stale all the same.
- **Hide the files of `docs/` or `plans/` by their name.** Other projects keep them in git.

## Consequences

- A project with no release tags, or whose commits have no `Waymark-Task` line and were rewritten, closes them by hand as before.
- A finished task that leaves a step for later loses its handoff once it is released and another task has closed; the step stays in its record.
