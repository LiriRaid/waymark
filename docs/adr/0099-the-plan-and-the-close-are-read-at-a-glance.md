# 0099 · The plan and the close are read at a glance

**Status:** accepted (2.0.25). Amends ADR 0071 (the subtasks in one line), 0081 and 0086 (the judgement's points and the plan's parts). The user, 2026-12-29: no more points in a row.

## Context

A real plan came out as `T5.1 … · T5.2 …` and `J1 … · J6 …` in one paragraph, with nothing that said what the whole was about, because the protocol, the judgement and the hook's reader asked for that line. The close and the hook's notice had the same shape: ten marks, the tokens, the quota by the name of a model no longer used, a command to copy and a question, in one line.

## Decision

1. **One form for the plan and the close**, at every level, one thing a line: the parent task first (what is asked, what it is about, the goal, what does not change, when it is met), then a box a line for each subtask with what is done, where and when it is ready; decisions and what the judge said when they exist. The close repeats that same list. A part with nothing in it is left out. A small task has the parent alone; a question, its answer first. `templates/plan.template.md` holds it; the instructions block, the short form.
2. **One reader**, `lib/order.mjs` (`readPlan`), gives the parent, the subtasks with their last state, the decisions and the points J, from the new form and from the older line. `subtasksOf` and `pointsOf` read both.
3. **The close is put in the form the rest of the hook already read** (`canon`) before anything looks at it, so the testigos, the records, the memory line and engram receive what they received before.
4. **The notice** says first whether the task is complete, then what is missing in the user's words, then the proofs, the cost and the context, a line each. It names no model and no command. How much the quota marked is asked once per model, in words ("la cuota marcó 3 %"), and the hook keeps the answer.
5. **The plan is written in the task's work order, once, and the hook shows it.** In real sessions with the 5.6 models the agent did write its plan, and neither the user nor the transcript got it: the long text between two calls is left as a one-line summary. A file is not lost. The hook gives its place and its form when the department loads, says it again at the first change of a task that has none, and shows the plan to the user as it is written. An agent whose words arrive may still say it in the chat: the reader takes both. For the same reason, decisions and finished subtasks go in the close.
6. A judgement left out with its reason is a decision and leaves no mark.

## Alternatives considered

- **The plan as text in the chat, copied by the hook.** It was the first design. In the four real sessions whose agent wrote one, it reached nobody.
- **Only change the hook's output.** The chat is where the user reads the plan.
- **A second reader for the new form.** Two readings of one text end up differing.

## Consequences

- The instructions block is shorter than before: the long list of what each testigo wants gave way to the form, since the hook now tells it in time (ADR 0095).
- The estimate of the quota still has few measures: outside a terminal with the status line nothing on the machine holds the reading. It was looked for in the transcripts and the agent's own files.

Specs: `tests/order.test.mjs`.
