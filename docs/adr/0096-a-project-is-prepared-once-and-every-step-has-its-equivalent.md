# 0096 · A project is prepared once, and every step has its equivalent

**Status:** accepted (2.0.25). Extends ADR 0015 and 0023 (what the project's memory learns by itself).

## Context

In a project with an old framework the tests were not well set up: Waymark adapted, but slowly, and each task found the commands out again. On this machine a project of that kind has its typecheck, lint, tests and build rows still empty after many tasks, because a row is only filled by a gate that passed. The rules for old stacks existed and left the agent to discover everything in the middle of a task.

## Decision

1. **`waymark prepare` makes the project's card, once.** It takes the commands the project declares, for its ecosystem and version, runs each with the runtime it needs, and writes in *Quality gates* the command, the date and the seconds; `none (<why>)` for what the project does not have; `baseline`, the test files that already fail with no change pending; and `test model`, a recent test that passes. A row somebody wrote stays. A test script that keeps watching is written in the form that ends.
2. **The hook asks for it at the first code change** of a project with no verified command, or whose manifest or lockfile is another since. It reads files only.
3. **Each step has an equivalent, and none disappears in silence** (`stacks/generic.md`). With no tests, the proof is a check that failed before the change and passed after it, the same command; the testigo reads it and gives ✔ only for that.
4. **A failure the baseline already had is not the task's**, by its file; a new one is.
5. **Nothing is upgraded, changed or installed** without the user's yes.

## Alternatives considered

- **Keep filling the rows as gates pass.** It is what left them empty where they were most needed.
- **Prepare in the session's first hook.** A build of minutes in a hook that has seconds.
- **Offer to set up tests in the first task.** It is another task; it is proposed once.

## Consequences

- The first task of a project pays the time of its commands once; a long one runs in the background.
- A command nothing declares (a script known only by the team) is not found: the user or the agent writes its row.
- An unknown ecosystem gets `none` rows with their reason, and the equivalents.

Specs: `tests/prepare.test.mjs`.
