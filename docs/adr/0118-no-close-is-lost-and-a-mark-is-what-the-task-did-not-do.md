# 0118 · No close is lost, and a mark is what the task did not do

**Status:** accepted (2.0.26). Amends ADR 0027 (the procedures the hook hands) and 0095 (what a mark means).

## Context

The first tasks done with 2.0.25 installed were reviewed by hand: five tasks, one right, one lost and three with a false ⚠.

- A task that reinstalled Waymark wrote its close and left no record. Its reply opened with the routing line between backticks, as the rules show it; the hook read no level, the task had changed no file of the project, and the turn was dropped without a word. The next task got the same number. Two lines of about 1,190 in the recorded sessions were written that way.
- Three tasks closed with "no se cargó el departamento de la tarea", and it had been loaded. What was missing was `procedures.md`, which the hook hands at the first change it can see, and which the short path tells the agent not to open. The hook had not seen the change: a script made it, or the command also wrote the task's order, and a command that named `.waymark/` anywhere was taken for one that changes nothing of the project.
- A `sed -i`, `mv` or `cp` on the second line of a command was not seen either: only the first line, and what follows `;`, `&` or `|`, was read.

## Decision

1. **The line that opens a reply routes it, also dressed** in backticks, bold or a quote. Only where the text opens: a line quoted further down is an example.
2. **A close that carries its task's number is a task,** with its routing line or without it, as an L1. A question still opens none. When a close is not recorded, the user is told.
3. **Each part of a command is judged by where it writes.** Naming Waymark's own memory, or a temp folder, says nothing of the other parts, and every line of the command is read.
4. **What the hook did not hand is not the task's fault.** When no call of the task was a change the hook could see, the procedures are not owed: no mark, and the record says why. A department never loaded is still a mark.
5. **Each mark names what is missing:** no department, or its procedures not read.

## Alternatives considered

- **Hand the procedures at the load of the department.** A turn that changes nothing would carry them, which ADR 0027 avoids.
- **Hand them when the end of the task finds the change.** They would arrive when there is nothing left to guide.
- **Take any script run for a change.** Most scripts of a task only read, and every gate that looks for changes would see one where there is none.

## Consequences

- A task whose only change is made by a script works without its department's procedures. The record counts how often it happens.
- More commands are read as changes of the project than before, so the checks that follow a change ask after them too.
