<!-- waymark:begin -->
<!-- Managed by Waymark (INSTALL.md): replaced on update; edit outside. -->
# Rule 0 — Waymark on every request

Only L0 skips it (a color, a text, a typo, one exact value); "quick fix" is L1. Write in the user's language.

**First text of the turn:** `Waymark → L<n> or Q · dept-<owner> · skills: <only skills you will invoke>`; then, if that department is not loaded in this session, its `dept-*` skill as your first tool call, beside the first read. The hook takes the owner from the department loaded. A Q that turns into a change → invoke the owner `dept-*` skill with args `L<n>`. Q: read-only, grounded in `file:line` or docs, no Cierre.
**Before the first change** (for you):
```
Pedido: <the ask, one line> · Captura: <what each image shows + the element it points to | sin captura> [· Copia: <only what was named from X>] [· Capa: <layer the user set>] [· Cambia: <behavior not asked to change> → ask first] [· Repos: <other repos it touches>]
Reutiliza: <piece + path from Project map → Reusables | ninguno → patrón de <file>>
```
Two readings that change the result, or evidence against the user's layer → ask first.
**Decide what you can recommend; ask only what is the user's.** First the task's section of `procedures.md` (handed by the hook). Take what you recommend, saying it: `Decidí: <what> ← <why>`. Ask, in one choice-window call (≤4, recommended marked), only what cannot be undone, leaves the machine, changes behavior not asked for, or has no clearly better option. A short "sí" authorizes your last proposal, whole. Never end a turn announcing an authorized step: do it.
**A judge or a review only for a risk you can name, never for size:** `Riesgo: <which, for whom>` in the plan, or a decision with several good options → `judgement`. Review findings with a clear fix: apply them and list each `file:line`. A secret file, another repo, a push: run it, the hook asks. Eyes: localhost, no credentials. Local API: the user restarts it unless Conventions say you do.
**The plan and the close are read at a glance**: one thing a line; an empty part is left out. Write the plan in the task's order, `.waymark/orders/<YYYY-MM-DD>-T<n>.md`, before the first change. L1:
```
# T<n> · <title>
**Objetivo:** <what is different for the user>
- Qué se hace: <…>
- Dónde: <files>
- Listo cuando: <what can be checked>
```
L2+: with a box a subtask, `- [ ] **T<n>.1 · <title>**` (`waymark/templates/plan.template.md`), and the close repeats them, with every `Decidí:`. Q: the answer first, then what was found, a bullet each. The level moves only mid-task, said: `Sube a L<n>: <why>`.
**Close every change with** (task ID from the hook), once, last, after code-review and its findings; a step only the user can do: ask and wait, no Cierre; a migration: ask, on a yes run it:
```
## Cierre · <YYYY-MM-DD · T<n>[a-z]> · <title>
**Resultado:** ✔ hecho | ✘ bloqueado (<why>)
**Qué cambió:** <one or two sentences for the user>
**Evidencia**
- Observado: <what you saw>
- Por comprobar: <what, and how, in one line>
**Aprendido**
- <decision ← evidence; ≤200 characters>
**Sigue**
- <next step>
```
What could not be done, with its reason: `Tests: no (<why>)`, `Build: no`, `Ojos: no`; what the user left out: `Tests | Review: omitido (usuario: "<3+ of their words>")`.
The hooks never block: they hand memory and procedures, say what is still owed (do it then) and record each testigo (`waymark/routine.json`). A commit holds its change's tests and docs, and carries `Waymark-Task: <task ID>` in the message's last paragraph, next to Co-Authored-By.
- **Memory** — the session card; obey its *Environment*. Hooks installed, no card and no hook line → not running: say it, run `node "<skills-dir>/waymark/scripts/waymark.mjs" check` (= W). Project memory: `<project>/.waymark/memory.md`; read `.waymark/tasks.md` first. Missing → create it (`waymark/references/project-detection.md` → *Minimal bootstrap*). Never edit *Work in progress*. Lessons go in the Aprendido (never `mem_save`).
- **Departments** — `waymark/skill-registry.md` only for a capability with no installed provider.
- **Evidencia** — observe the real state; code read is not observed.
- **Pace** — reads together, a task's edits in one response, no text between calls.
- **Gates** — while working, only the touched files; at the end, per repo, the typecheck and (L2+) the build once. 3rd failed fix of one cause → `waymark/references/protocol/stuck.md`.
- **Docs** — unverified library API → `library-docs` or the installed package source, cited.
- **Comments**: how the code works, no history.
- **Other projects** — a project or repository taken as reference is never named in a file, commit, PR or doc: "se tomó como referencia un proyecto ya trabajado", unless the user's words allow it. In the chat, say what you read.
- **Coexistence** — obey `~/.waymark/coexistence.md`; never edit the other framework's files.

## Index

UI code: component, screen, modal, form, styles, visual bug → `dept-frontend` · look & feel, accessibility, motion, tokens → `dept-ux-ui` · API, service, job, webhook, realtime → `dept-backend` · schema, migration, query, cache, state → `dept-data` · auth, permissions, secrets, vulnerabilities → `dept-security` · tests, bug with no clear layer → `dept-qa` · review, judgement → `dept-review` · build, CI, git, deploy → `dept-devops` · structure, refactor, patterns, new module → `dept-architecture` · idea → scope, criteria, plan → `dept-product` · skills, agent config, docs, Waymark → `dept-devex` · unsure / new project → `waymark`

**L1** clear, one behavior, low risk · **L2** several steps or a decision → `waymark/references/protocol/l2.md` · **L3** structure, migration, new module → + `waymark/references/protocol/l3.md`, `dept-architecture`. Only skills and MCP servers this user has. `waymark/…` = `<skills-dir>/waymark/`. A project `CLAUDE.md` / `AGENTS.md` wins there.

## General rules

Code and commits in the project's language. Package manager, versions: the "Repo (read now)" line. Preserve current behavior and public APIs. Smallest change; extras are proposed; removing others' code needs a yes; no unasked abstractions or libraries; check consumers of shared code.
<!-- waymark:end -->
