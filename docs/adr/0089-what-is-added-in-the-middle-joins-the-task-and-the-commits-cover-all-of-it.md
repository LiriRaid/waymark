# 0089 · What is added in the middle joins the task, and the commits cover all of it

**Status:** accepted (2.0.24). Extends ADR 0071. The user, 2026-12-29: "cuando ves que querías agregar algo más que se te olvidó, que no detenga la tarea y pase eso dentro de las tareas y subtareas dependiendo a dónde pueda ir, o si no al final"; "cuando termine una tarea sugiera commits en base a su funcionalidad".

## Context

A message sent while a task runs reached the agent with a new task number and no word on what to do with it. Only the first `Subtareas:` line was read, so a subtask added later was in no record, and a parent could close as done without it. The commits were suggested from memory: what was added in the middle was the part left out, and a list that was missing was only noted in the record, where the agent never saw it.

## Decision

- With a task in progress, the prompt hook says that the message adds to it: `Subtareas: + T<n>.<next> <what>`, beside the subtask it touches or last if it is on its own, built in the same task, with its own commit. A stop, a thanks, "go on" and a question are not additions.
- Every `Subtareas:` line counts. One that was added and not answered leaves the parent `parcial`.
- The close compares the changed files with the suggested commits, and records the ones in none.
- A task that closed with no list, or with one that leaves files out, is named to the agent at the next prompt of that session, to complete it and ask. The commits are made on the user's yes, one per function; the push stays the user's.

## Alternatives considered

- **Open a second task for the addition.** Two tasks on the same files, two closes, and the first one's context lost.
- **Commit without asking.** The user decides what enters the history (ADR 0071).

## Consequences

What the hook reads is the shape of a message: an addition said in other words gets no line, and the way of working handed at the first change still says it. Specs: `tests/level-flow.test.mjs`.
