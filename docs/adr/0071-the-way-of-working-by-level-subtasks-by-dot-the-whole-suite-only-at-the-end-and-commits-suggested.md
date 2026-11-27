# 0071 · The way of working by level: subtasks by dot, the whole suite only at the end, and commits suggested by function

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27 (decided in the window: "T2.1, T2.2 con punto", "L3 siempre; L2 grande", "Lista en el Cierre + ventana"): the levels, the tests and the commits of the supply chain.

## Context

The whole suite was most of the time of a task (Waymark's own gate takes minutes; in another real project 54 test runs were launched in the background and 289 minutes were spent waiting for notices; the median task of a real project spends 28 M tokens). An L2 or L3 was one undivided task; `T10b` already means a follow-up of the same ask, and the commits followed no convention beyond the trailer.

## Decision

- **L1** is one task with no subtasks: its tests first, only the related ones, never the whole suite; a commit is suggested.
- **L2 and L3 are a parent task.** Before the first change the agent declares its subtasks in one line, `Subtareas: T<n>.1 <what> · T<n>.2 <what>`, and runs them one at a time, each with its related tests written and run in the foreground before its code. A subtask is named with a **dot** (`T2.1`); a follow-up keeps its **letter** (`T2b`): they are told apart at sight. The Cierre answers each one, `Subtareas: ✔T2.1 … · ▶T2.2 …`. The parent keeps **one chained record and one ID**: its subtasks are a field of that record (`subtasks: [{ id, state, text }]`), so no ID shape, trailer or note changes. A parent that says `hecho` with a subtask open or failed is recorded **parcial** ("a subtarea is not done"); tasks.md shows `hecho · 3/3 subtareas`. The testigo `Subtareas` applies only when the subtasks were declared (⚠ when not answered or not done), so a task that never split carries none.
- **The whole suite** runs once, at the end, only in an **L3** and in a **large L2** (more than 5 files or critical code): the testigo `Suite` (`when: fullSuite`) is ✔ when a test command with no target (or only globs) passed after the last code change, ✘ when it failed, ⚠ when it was not run. An L1 and a small L2 never owe it; the tests of a subtask are the related ones.
- **Commits are suggested, never made by themselves.** The Cierre ends with `Commits sugeridos:`, one `- <type(scope): message> — <files>` line per finished function (Conventional Commits, one commit per function); the agent asks the user in the choice window which to make and makes only the accepted ones, each with `Waymark-Task: <task ID>` next to `Co-Authored-By`, staging nothing it did not change and nothing secret, and never pushes nor opens a pull request (`Push:` and `PRs:` are the user's). The record keeps `suggestedCommits`; a change whose Cierre lists none records a finding. The checklist handed at the first change says all of it per level (`owedAtClose(files, level)`, now also at L1).

## Alternatives considered

- Subtasks as records of their own (`T2.1` chained, with its own trailer and note): the Stop hook runs once per turn, not per subtask, so it could not record them as they finish; and every place that reads an ID would change. A field of the parent's record keeps the chain as it is.
- `T2a, T2b` as asked: it is the follow-up's form; renaming follow-ups would change records and history already written.
- The suite at every close: it repeats the cost measured above for what the related tests of each subtask already prove.

## Consequences

An L2 or L3 shows its progress as subtasks and ends parcial only when one is open; the time of a task drops to the related tests plus one suite at the end of the large ones. The hook cannot tell which tests ran for which subtask: it judges the task's last code change and the suite. Specs: `tests/level-flow.test.mjs`.
