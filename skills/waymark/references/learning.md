# Learning loop

Part of the `waymark` core skill. Paths are relative to the core skill folder (`<skills-dir>/waymark/`). Read only when the instructions file or a department points here.

Run at the end of every L1+ task (Exit → Learn). **Work in progress** is written by the end-of-turn hook, never by hand: one line per task, `- ✔|▶ [<task ID>] <Aprendido>` (≤200 characters), taken from the Cierre's Aprendido, while the task is open (▶: parcial, bloqueado, or hecho with a testigo unresolved); a task done leaves the section, its whole record stays in git and `tasks.md`. An open one whose last step was only its delivery leaves when a release holds its commits, and one whose steps a later task took up leaves for it (`docs/adr/0119`). A follow-up replaces its task's line; longer or older lines move whole to `history.md`. `tasks.md` is generated from those lines and the records (git notes + `provenance.jsonl`); a line without an ID at its head is a note.

**What the hook learns by itself (docs/adr/0023).** At each close it writes into `memory.md` only what it observed:
- *Quality gates*: a gate that passed after the last change dates its row. A gate with no row of its own fills an empty row of its kind with the part of the command that was the gate. A command already written is never replaced.
- *Project map* → *Areas*: each folder the task touched, with the task and its Aprendido, at most 12 lines.
- *Repeated procedures*: the kinds of task that repeat: asks alike, in different sessions and on other files (docs/adr/0107).
- The recipe of each finished task (how it was left, what the user corrected, its proofs) in `~/.waymark/recipes/` and, once the user gave it as good, in its order. The first prompt of a like task is handed it.

The rest is only proposed, and the session card says each proposal once (`W check` lists them):
- a kind of task that repeats → a skill, already written (§5); a skill no task used in the next 30 → its removal;
- an incident repeated 3 times → a Learned rule of the owner department;
- a correction the user made in 2 tasks → `preferences.md`.

Offer each in the choice window and write it only after a yes.

After each L1+ task, collect what was **non-obvious and new**: something you had to discover, a correction from the user, a command or flag that was needed, a library quirk, a mistake you made. Discard anything already stated anywhere in Waymark.

**1. Novelty check (mandatory before writing anything).** Grep the candidate concept in: the department `SKILL.md`, the stack profile, the tool skill, the project memory and the learnings file. Already covered → write nothing. Covered but wrong or outdated → fix it in place and say so.

**2. Place it where it belongs** (exactly one destination):

| The lesson is about… | Write it to |
|---|---|
| this machine or environment (OS, shell, missing tools, how to edit files) | `~/.waymark/profile.md` → *Environment* |
| a problem that took more than one attempt | the Cierre's Aprendido (symptom, cause, fix, dead ends): the end-of-turn hook saves it to engram |
| this project only: a convention, path or command every task needs | `<project>/.waymark/memory.md` (the project manual) |
| a project rule that must apply to **every** task there and the team should share | `<project>/<project-instructions-file>` — ask first (see `project-detection.md`) |
| a stack/framework, valid in any project of that stack | `stacks/<stack>.md` → matching *Conventions* section |
| an architecture, valid in any project that uses it | `architectures/<arch>.md` → *Placement rules* or *Conformance checklist* |
| a library fact verified in official docs | `library-docs/facts/<library>.md` (per version) |
| how to use a tool skill (ui-build, ui-refine, …) | that skill's `## Learned notes` |
| a general rule of the department, valid in any stack | the department's `## Learned rules` |
| how the user wants answers or code delivered (a correction) | `~/.waymark/preferences.md` → *Learned preferences* |
| searching or delegating to subagents | `~/.waymark/subagents.md` → *Learned rules* |
| not sure yet / seen once | `~/.waymark/learnings/dept-<dept>.md` (staging) |

Format: `- [YYYY-MM-DD] <lesson> — <why> (source: <project>)`.

**2b. A rule the user states is written by scope, never in the agent's own memory** (`~/.claude/projects/*/memory/` and its equivalents: other agents never read it, and it contradicts "a rule exists only where it is written"). A style or delivery rule valid everywhere → `~/.waymark/preferences.md` → *Learned preferences*. A rule of one project (migrate with its script, who deploys or opens PRs, commits by topic) → that project's `.waymark/memory.md` → *Conventions specific to this project*. Each line carries the date and the user's own phrase. When a newer rule contradicts an older one, mark the older `(expired <date>: <the new rule>)` instead of leaving both. The end-of-turn hook says so in its notice when a turn wrote into an agent's native memory.

**3. Promotion.** A staged learning seen a second time (any project) is promoted to its final destination from the table and removed from staging. A user correction is promoted immediately.

**4. Consolidation (the skills evolve).** When a `## Learned notes` / `## Learned rules` list passes ~10 items, fold them into the body of the skill (the Procedure, Rules or Anti-patterns they refine), keep the meaning, and clear the list. Report it in the closing report.

**5. Project skills.** When a kind of task repeats, `W recipes draft <name>` shows its skill and `W recipes create <name>` writes it after the user's yes (`W recipes` says later what it gave). When the user asks for one, generate it **inside the project**: `<project>/.agents/skills/<slug>-<topic>/SKILL.md`, its `name` equal to the folder, from `templates/project-skill.template.md`, with the trigger phrases the user actually used. That is the only real copy: every agent reads it, and the session hook links it into `.claude/skills` for Claude Code. Never write it into an agent's own folder. Both folders stay out of git, like `.waymark/` (docs/adr/0017). Register it in project memory and run `node scripts/sync.mjs`. Ask before writing into the repository.

**6. Three layers (docs/adr/0015).** git holds what was done (commits, notes); engram what was learned (the hook saves each Aprendido in engram's local store, titled with it; a follow-up writes its task's topic, so it replaces that task's lesson; a Q whose reply ends with an `Aprendido:` line is saved too, marked Q; `.engram/` stays out of git, docs/adr/0017); memory.md the project manual. Never `mem_save` by hand what the Cierre holds.

**7. Memory hygiene (memory points, the code decides).** Persistent memory makes an agent hallucinate when it is stale, retrieved for the wrong project, too large, or holds guesses written as facts. So:
- Write only what was verified, with its evidence (`decision ← evidence`, `file:line`, the command that proved it) and the date; a hypothesis is written as one (`hipótesis: …`) or not at all.
- When a memory entry and the code disagree, the code wins: fix or delete the entry in the same task and say so.
- A learned memory whose file, component or dependency no longer exists, or whose fix was reverted, is corrected in a follow-up's Cierre (`<task ID>b`: same topic, it replaces the lesson) or deleted with `engram`. *Work in progress* entries the session hook flags as old are confirmed with the user or closed (`Status: idle`).
- The code is the source of truth, then git (what was done), then engram (what was learned). memory.md holds only the manual: Identity, map, gates, conventions.
- Keep memory.md short: conventions every task needs; one-off lessons belong in engram.

Mention in the closing report every file written by this loop.
