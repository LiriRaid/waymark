# 0109 · A cut task goes on at the exact point

**Status:** accepted (2.0.25). Extends ADR 0088 (where was I) and ADR 0100 (the work order). The user, 2026-12-30: when the quota of one agent ends they go on in another.

## Context

A session that is cut writes nothing more: neither the agent nor the end-of-turn hook has the chance. What was left was the order as of its last check, with no word of the file in hand. On one machine 11 sessions ended at the usage limit. Of its 1,573 records 14 are of Codex, for 3 sessions of Codex since October: it does record, and it is little used.

A second fault came from the same place: a correction in the same session opened an order with the next number (T2), closed as the follow-up of its task (T1b), and the order T2 stayed open for ever.

## Decision

1. **The last real step is written as it happens.** The pre-tool hook keeps it beside the order, in `<date>-T<n>.step.json`: each changed file with its line, each check, the agent and the time. File names, lines and commands, never content. It leaves when the task is finished.
2. **The exact point comes first** in the answer to "where was I?": what is done, where it stopped and doing what, what is half done, what that subtask lacked, what comes after, what is decided and what waits for the user. The subtask is the one that names the file in hand, not the first open one.
3. **What changed meanwhile is said.** A file whose time is later than the last step was touched by somebody else; the agent says it and goes on with what there is.
4. **"Continúa" goes on, it does not plan again**: what was half done first, then the rest in order, with the same goal and decisions, and one Cierre with the same number.
5. **More than one cut: the user chooses**, in the window or in words ("T4", "la última"). None: it is said, and no work is invented.
6. **Everything is in the project's `.waymark/`**, so another session, another account and another agent read the same. The order lists who did each part.
7. **Near the limit** (90 % of the window) the agent is told once to finish the subtask in hand and open no other.
8. **One task, one order.** When a session closes a task whose number is not the one it opened, what it opened joins the task's order as added subtasks.

## Alternatives considered

- **Hash each file to know if it changed.** It would read every file at every change; its time says enough.
- **Give a correction the order of its task from the start.** Whether an ask is a correction is known for certain only at the close; many are new tasks.
- **Read every "te dije" as a correction.** Over 521 messages that followed a close it would have offered 33 more follow-ups, nearly all wrong. Only "no era así" was added.

## Consequences

- No hook takes longer: at a change, a check and a prompt the medians before and after are the same.
- Two real tasks cut in the middle of a subtask were finished whole: a medium one by Codex, a large one by another session of Claude.
- An agent whose hooks do not run leaves no step; its order still gives the point by its boxes.
- `.waymark/` is on one machine: going on in another one needs that folder and the changes with no commit.

Specs: `tests/exact-point.test.mjs`.
