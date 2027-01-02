# 0107 · A finished task is the recipe of the next one, and one that repeats becomes a skill

**Status:** accepted (2.0.25). Extends ADR 0033 (precedent) and 0100 (the work order); replaces the *Repeated procedures* of ADR 0023. The user, 2026-12-29: if something alike was done and corrected until it was right, do not begin from zero nor repeat its mistakes; and what repeats becomes a skill.

## Context

- The precedent hands 400 characters of an earlier task found by its words. In the records of one machine the tasks that used it took as long as the ones that did not. It does not say what had to be corrected nor how the work was left.
- A repeated procedure was a run of 3 to 5 commands in two tasks. Over 200 tasks of one project it found one, a run of the browser's setup, and no skill ever came from it.
- Measured on the same records: what tells a kind of task that repeats from work that goes on is the files. Both asks are alike; the repeated one changes other files.

## Decision

1. **The recipe.** At each close the hook derives from the project's records, for each finished task with its follow-ups: the files it left, its steps, each correction of the user with what fixed it, its proofs, its time. None from a task left undone, or whose last correction nobody closed. It says whether the user gave the task as good (a commit, a confirmation, or going on with something else). Kept in `~/.waymark/recipes/<project>.json`; a task given as good also keeps it in its order.
2. **The hand-over.** The first prompt of a like task gets the recipe in place of the precedent, up to 1,300 characters: start from that final code, say in the plan what is equal, what differs and what is new, check what went wrong before closing, offer a better idea in one line and never add it unasked. The code of now rules.
3. **Likeness** is lexical: the cosine of the words, a common word weighing little, chat words out, and letters swapped by typing in a hurry counted as the same word. It asks for words in common between the two asks, not only in what was learned.
4. **Between projects only the way of doing it travels:** steps, fixes and lessons, with addresses, paths, files, code, long numbers and the names of projects taken out. Nothing leaves the machine.
5. **What repeats is a skill, already written.** Two finished tasks alike, of different sessions, each with a changed file the other does not have: a skill of the project; in two projects, one of the user. `waymark recipes draft <name>` shows it, `recipes create <name>` writes it after the user's yes. One whose phrases an installed skill already answers to is not proposed.
6. **Once the skill exists,** a like task is told its name in one line, in place of the recipe.
7. **What does not help goes.** A recipe used twice with no less time and the same corrections is no longer handed. `waymark recipes` compares each skill with the like tasks before it; one unused in the next 30 tasks is proposed for removal.

## What it gives

Real sessions, Claude Code, Sonnet, one task each, the result checked on disk. The first task (a CSV export) was corrected once by the user: the accents came out broken and a cell could run as a formula.

| The next task | With the recipe | With the version before |
|---|---|---|
| The same kind in another application, two sessions each | 8 of 8 checks both times; 41 and 44 s | 6 of 8 both times: the two mistakes already corrected came back; 29 and 35 s |
| The same kind in the same project, two sessions each | 8 of 8; 41 and 51 s | 8 of 8; 37 and 40 s |

- **It does not repeat the mistake, and it does not save time.** The goal of half the time is not met: tasks this small take under a minute either way. In the same project the code already shows what was corrected, so both came out right; from the second session on, that pair also had notes of the earlier runs in git, so it is weaker evidence.
- **A skill made from the repetition:** drafted and written by the command, linked by the session hook, loaded and followed in the next session (0.7 minutes and no correction, against 0.9 and one, one task against two: it says that the measure works, not that the skill saves).
- The first of these sessions showed what the specs did not: a correction that begins with "está mal" was not counted, a follow-up carries the messages before it, and what fixes a mistake is in the close's field of what changed. Each is a test now.

## Consequences

- A correction is counted once for a task and its follow-ups, also in `cost.mjs` (ADR 0106), which counted it again in each.
- It speaks seldom: over 424 real tasks it would have handed a recipe to 5, all five right on reading them, and none from another project; the others go on with the precedent. The minimum is high on purpose, because a recipe directs the plan.
- On those records the one kind of task that repeats is one the user had already made a skill of by hand.
- The names it takes out are the ones Waymark knows (`~/.waymark/projects.md`, `project-names.md`). A client nobody listed, written in a lesson, would pass to another project's session on the same machine.
- The first prompt costs about 12 ms more with 260 recipes.

Specs: `tests/recipes.test.mjs`, `tests/learn.test.mjs`.
