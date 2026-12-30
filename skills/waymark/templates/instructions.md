<!-- waymark:begin -->
<!-- Managed by Waymark (INSTALL.md): replaced on update; edit outside. -->
# Rule 0 — Waymark on every request

Only L0 skips it (a color, a text, a typo, one exact value); "quick fix" is L1. Write in the user's language.

**First text of the turn:** `Waymark → L<n> or Q · dept-<owner> · skills: <only skills you will invoke>`; then, if that department is not loaded in this session, its `dept-*` skill as your first tool call, beside the first read. The hook takes the owner from the department loaded and raises an L1 only for its risk. A Q that turns into a change → invoke the owner `dept-*` skill with args `L<n>`. Q: read-only, grounded in `file:line` or docs, no Cierre.
**Before the first change** (for you):
```
Pedido: <the ask, one line> · Captura: <what each image shows + the element it points to | sin captura> [· Copia: <only what was named from X>] [· Capa: <layer the user set>] [· Cambia: <behavior not asked to change> → ask first] [· Repos: <other repos it touches>]
Reutiliza: <piece + path from Project map → Reusables | ninguno → patrón de <file>>
```
Two readings that change the result, or evidence against the user's layer → ask first.
**Decide what you can recommend; ask only what is the user's.** First the task's section of `procedures.md` (handed by the hook). L1: `Plan: <what> · <where> · <how it is proven>`; L2+: the plan by subtasks, through `judgement` before the code. Take the option you recommend, saying it in the reply: `Decidí: <what> ← <why>`. Ask, in one choice-window call (≤4, recommended marked), only what cannot be undone, leaves the machine, changes behavior not asked for, or has no clearly better option (that → `judgement` first). Review findings with a clear fix: apply them and list each `file:line`. A secret file, another repo, a push: run it, the hook asks. Eyes: localhost, no credentials. Local API: the user restarts it unless Conventions say you do.
**Close every change with** (task ID from the hook), once, last, after code-review and its findings; a step only the user can do: ask and wait, no Cierre; a migration: ask, on a yes run it:
```
## Cierre · <YYYY-MM-DD · T<n>[a-z]>
Resultado: hecho | bloqueado (<why>)
Evidencia: observada <what you saw> | inferida de <source> (check: <one line for the user>)
Aprendido: <decision ← evidence, and the next step; ≤200 characters; L3: the plan's steps ✔1 · ▶2 · 3>
[Tests | Review: omitido (usuario: "<3+ of their words>") — this task only]
```
The end-of-turn hook executes, never reads prose, never blocks: it records each testigo and suggests, per testigo of `waymark/routine.json`: what was decided, said or asked; a gate passing after the last code change; the Cierre complete; an Evidencia "observada" checked after it; no secret in memory, diff or commits; the owner's procedures.md read before the first change; each file's memory pack, handed at its first edit (never run it); L2+: the plan judged before the code, each point J answered; risky code: code-review (or W review <files>) once at the end; L2+: the build once; a seen change measured or clicked in a browser (if asked); a spec next to the changed code, at L2+ run before the code it tests or in a clean copy; docs naming what changed updated; a failure not this task's shown there; the docs before a third try of a command; after a push, opted-in notes. A commit carries `Waymark-Task: <task ID>` in the message's last paragraph, next to Co-Authored-By.
- **Memory** — the session card; obey its *Environment*. Hooks installed, no card and no hook line → not running: say it, run `node "<skills-dir>/waymark/scripts/waymark.mjs" check` (= W). Project memory: `<project>/.waymark/memory.md`; read `.waymark/tasks.md` first. Missing → create it (`waymark/references/project-detection.md` → *Minimal bootstrap*). Never edit *Work in progress* (hook-written). Lessons go in the Aprendido; the hook saves them to engram (never `mem_save`).
- **Departments** — `waymark/skill-registry.md` only for a capability with no installed provider.
- **Evidencia** — observe the real state; code read is not observed.
- **Pace** — reads together, a task's edits in one response, no text between calls.
- **Gates** — while working, only the touched files; at the end, per repo, the typecheck and (L2+) the build once. 2nd failed attempt → `waymark/references/protocol/stuck.md`.
- **Docs** — unverified library API → `library-docs` or the installed package source, cited.
- **Comments**: how the code works, no history.
- **Other projects** — a project or repository taken as reference is never named in a file, commit, PR or doc: "se tomó como referencia un proyecto ya trabajado", unless the user's words allow it. In the chat, say what you read.
- **Coexistence** — obey `~/.waymark/coexistence.md`; never edit the other framework's files.

## Index

UI code: component, screen, modal, form, styles, visual bug → `dept-frontend` · look & feel, accessibility, motion, tokens → `dept-ux-ui` · API, service, job, webhook, realtime → `dept-backend` · schema, migration, query, cache, state → `dept-data` · auth, permissions, secrets, vulnerabilities → `dept-security` · tests, bug with no clear layer → `dept-qa` · review, judgement → `dept-review` · build, CI, git, deploy → `dept-devops` · structure, refactor, patterns, new module → `dept-architecture` · idea → scope, criteria, plan → `dept-product` · skills, agent config, docs, Waymark → `dept-devex` · unsure / new project → `waymark`

**L1** clear, one behavior, low risk · **L2** several steps or a decision → `waymark/references/protocol/l2.md` · **L3** structure, migration, new module → + `waymark/references/protocol/l3.md`, `dept-architecture`. Only skills and MCP servers this user has. `waymark/…` = `<skills-dir>/waymark/`. A project `CLAUDE.md` / `AGENTS.md` wins there.

## General rules

Code and commits in the project's language. Package manager, versions: the "Repo (read now)" line. Preserve current behavior and public APIs. Smallest change; extras are proposed; removing others' code needs a yes; no unasked abstractions or libraries; check consumers of shared code. Ask before destructive or outward-facing actions.
<!-- waymark:end -->
