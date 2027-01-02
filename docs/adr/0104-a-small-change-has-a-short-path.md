# 0104 · A small change has a short path

**Status:** accepted (2.0.25). Amends ADR 0071 and 0099 (the commits asked in a window, the plan sent back to be written) for an L1, 0096 (who prepares a project) and 0008 (the weekly check before the task). The user, 2026-12-30: make the short path.

## Context

ADR 0103 measured four small tasks with and without Waymark: the same work done, several times the cost, because of the responses. Read one by one, the runs with Waymark took 9 to 13, and three or four of them were the task:

| What took responses | How many | Whose it is |
|---|---|---|
| Making the project's memory: its template, how to detect the project, writing it, its row in the index | 2 to 4 | the hook's: it is all in the repository |
| `waymark check` before the task, and a window about skills or servers nobody asked for | 1 to 2 | not the task's |
| Reading the order the hook had just opened, to write the plan in it | 1 to 2 | the hook opened it too soon |
| A window for the commits, and then the commits | 1 to 2 | the user can say it in the next message |
| Starting a server and a browser to look at a change of one line | 2 to 4 | the user's to ask: the front-end department said the contrary of the rest |

## Decision

1. **An L1 goes in about four responses,** and the hook says it when the department loads: read together; the plan, the test and the change in one; the related test and the gate of the touched files; the Cierre. If something bigger appears it goes up to L2, said.
2. **The hook makes the project's memory** at the first change of a task, from the template and what the repository shows, each thing "(to confirm)". One that exists is never touched, and a question makes none.
3. **The weekly check waits.** It is offered in one line when the task is done.
4. **The plan of an L1 is a new file written with the change.** One that began without it is not sent back: its order is written from the Cierre.
5. **The commits of an L1 are listed in the Cierre,** with no window. The user's "sí" makes them.
6. **`prepare` is asked from L2 on.** An L1 runs the test of what it changed.
7. **The browser only when the user asks,** in the front-end department as everywhere else.

L2 and L3 do not change, nor what a task is checked for at its close.

## What it gives

The same four tasks, Sonnet, before (three runs each) and after (two each); every run got its task right.

| Task | Without Waymark | With it, before | With it, now |
|---|---|---|---|
| A discount in a total | 26k | 131k | 56k |
| Accents and hyphens in an address | 26k | 118k | 56k |
| The size and the focus of a button | 31k | 101k | 58k |
| The label of a field | 23k | 128k | 56k |

In cost units; the median goes from 4.8 times the cost without Waymark to 2.2, and from 10 responses to 5. The plan was written beside the change in 7 of 8 runs. What is left is mostly what Waymark says in the conversation and one response more to close. The repositories are new and of a few lines: a project that already had its memory gained less, because half of what is gone was done once per project.

The harness of that measure registered an old list of hooks, without the one that runs when a department loads: `run-agent.mjs` now registers what an install does.

## Alternatives considered

- **No order for an L1.** The user wants every task to keep its plan and its close; written with the change it costs no response.
- **Load no department at an L1.** It goes beside the first reading and costs no response; without it nobody owns the task.
- **Make the memory when a session opens.** Every folder opened to ask something would get one.

## Consequences

- An L1 cut before its first check has no order yet; it is still in the open tasks.
- A project that only ever has small tasks is never prepared, unless someone runs `waymark prepare`.
- The first change of a new project takes about a second more, once.

Specs: `tests/short-path.test.mjs`.
