# dept-devex · Procedures

Loaded on demand from `SKILL.md` → *Procedures*. Read only the section the task needs.

### Layout of Waymark
- `<skills-dir>/waymark/` — core (live copy, real folders, portable): `SKILL.md` (protocol), `skill-map.json`, generated `skill-registry.md`, `scripts/sync.mjs`, `stacks/`, `architectures/`, `templates/`.
- `<skills-dir>/dept-<dept>/SKILL.md` — one skill per department (`templates/department.template.md`).
- `<skills-dir>/<tool>/` — owned tool skills (`"owned": true` in skill-map, provenance in `NOTICE.md`, evolve via `## Learned notes`).
- Source repository (clone of the published repo): `skills/`, `adapters/`, `INSTALL.md`, `scripts/export.mjs` (copies the live skills back into the repo to publish improvements).
- `~/.waymark/` — private layer, self-filling (templates in `../waymark/templates/private-layer/`): `agent.md`, `profile.md`, `preferences.md`, `subagents.md`, `projects.md`, `learnings/`, `projects/`, and `coexistence.md` only when another agent framework is installed (`../waymark/references/coexistence.md`). Never shared or published.
- `<project>/<project-skills-dir>/<slug>-<topic>/` — project skills. `<skills-dir>` / `<project-skills-dir>` per agent: `~/.waymark/agent.md`.
- As a plugin, names are prefixed (`waymark:dept-qa`); use the form the session lists.
- Enforcement: description triggers + the instructions block (Rule 0) + the per-prompt Rule 0 reminder hook (`scripts/rule0-hook.mjs`) where the agent supports hooks. The hook reminds (one line once the last reply followed the routine) and, once, stops a costly resume of a large idle session; it never orchestrates.

### Write a trigger description (any skill)
1. Single line, double-quoted, inner quotes escaped as `\"`.
2. Start with what it is (`Waymark · <Dept> department.`), then `Use FIRST` + what it precedes when it must run before tool skills.
3. List concrete phrases the user actually types, in the user's language (Spanish here) plus key English terms.
4. Say what it is not for when confusion is likely (e.g. L0 edits).
5. Avoid generic words ("code", "help"): they cause false triggers or misses.
6. **≤ ~300 characters.** Every description is listed in every session; procedural notes belong in the body.
7. Test: a fresh prompt with one listed phrase must load the skill; an unrelated prompt must not.

### Registry: skill-map.json + sync
1. Edit only `../waymark/skill-map.json` (`skills` or `mcp`): `type`, `departments`, `capability`, `when`, `level`, `source`, optional `patch` (department whose precondition is injected), optional `stack`.
2. Run `node ../waymark/scripts/sync.mjs` (`--dry-run` preview, `--unpatch` remove patches). It re-indexes user, plugin and project skills plus MCP servers, auto-assigns new skills (`auto: true`), re-applies the precondition block to tool skills and regenerates `skill-registry.md`.
3. Review every `auto: true` entry and `Unassigned` row; fix department, capability and level, rerun sync.
4. After every `npx skills add`, run `sync.mjs --vendor <name>` so the new skill becomes an owned real copy in `<skills-dir>` (no links, portable).
5. Never edit `skill-registry.md` by hand; never reference a name absent from the registry or the session listing.

### Install a missing skill or MCP
1. Follow `waymark` `references/skills.md`: propose in one line with name and source; wait for an explicit yes.
2. Skill: `npx skills add <source>` (check `npx skills --help` if syntax differs). MCP: configure via `update-config` or `claude mcp add`, verifying with `claude-code-guide`.
3. Add or fix its entry in `skill-map.json`, run sync, confirm the status reads `installed` / `configured`.

### Generate a project skill
1. Trigger: a procedure counted twice in project memory (*Repeated procedures*), or the user asks.
2. Copy `../waymark/templates/project-skill.template.md` (`skill-creator` for wording): description = the user's real phrases; procedure = real paths and verified gates.
3. Ask before writing `<project>/.agents/skills/<slug>-<topic>/SKILL.md`, its `name` equal to the folder. That is the only real copy, in every agent's folder: Codex, OpenCode and Gemini CLI read it, and the session hook links it into `.claude/skills` for Claude Code. Never write a project skill into an agent's own folder (`.claude/skills`, `.opencode/skills`, `.gemini/skills`). Both folders stay out of git (docs/adr/0017).
4. Register it in project memory → *Project skills*, run sync (it appears under `## Project skills`).

### Private layer maintenance
1. Learnings: one line each, `- [YYYY-MM-DD] [project] <lesson> — <why>`; only non-obvious, reusable facts.
2. Past ~150 lines: merge duplicates, drop lessons already in department rules, promote stable ones into the department skill or stack profile.
3. Project memory: keep `templates/project-memory.template.md` sections; update gates, gotchas, decisions as learned.

### Add a stack, architecture or department
1. Copy the matching file in `../waymark/templates/`; keep the exact section order.
2. Stack: start from `W stack-new <repo>` (a draft, every command "to verify once"); concrete *Detect* signals; *Commands* for every gate, run once for real; add the signal to `waymark/references/project-detection.md`.
3. Architecture: From / May import / Must not import table; conformance items verifiable by Grep.
4. Department: Quick ref ≤ 6 lines, Brief questions, stack-agnostic rules, DoD starting with the Exit protocol, `SKILL.md` ≤ ~8,000 characters with the Procedures index, steps in `procedures.md` (`templates/procedures.template.md`); add it to `waymark` SKILL.md §2 and the `depts` list and keywords in `sync.mjs`.

### Add an agent
Trigger: `W check` reports `agents: … no Waymark adapter` (an agent in `agents/agents.json` with hooks and no module, or an unknown one), the session card says *New agents on this machine*, or the user asks. Each step after the user's yes, one agent at a time (docs/adr/0022).
1. Minimal level first: `connect-agents.mjs` (plan, then `--apply`) writes the pointer to `.waymark/tasks.md` in its instructions file, so "¿por dónde voy?" works there from the first prompt. If it does not read `~/.agents/skills`, tell the user where it reads skills.
2. Unknown agent: find its documentation with `library-docs` (else the official site): folder and the variable that moves it, global instructions file, skills folder, hooks (user-level file, format, events, whether they need trust, whether a hook can add context or block). Add its entry to `skills/waymark/scripts/agents/agents.json` with `docs` and `checked`, `adapter: null`.
3. Hooks: `node "<skills-dir>/waymark/scripts/waymark.mjs" adapter-new <key> --shell <tool> --edit <tool|tool> --read <tool>` drafts the adapter from `templates/agent-adapter.template.mjs` with the tool names the docs give and runs the conformance suite on it; adapt the draft until it passes, then `--install` (the user's yes; a failing draft never installs). By hand: copy the template to `scripts/agents/<key>.mjs`, fill every TODO, add it to `agents/index.mjs`, set `adapter` and `hooks` in `agents.json`. A format other than nested or flat (a plugin, its own JSON) also needs its branch in `install-hooks.mjs`, as OpenCode's plugin has.
4. Its driver in `tests/conformance/agents/<key>.mjs` (documented payloads and transcript; `caps` says what it cannot do), a spec for what is its own (the Cursor tests in `tests/agents.test.mjs`), `adapters/<key>.md` from `adapters/cursor.md`, then `install-hooks.mjs --agent <key>` (plan, `--apply` on yes; trust the hooks if the agent asks).
5. Unconfirmed points (no live session yet) go to `adapters/<key>.md` as checks for its first live session.

### CLAUDE.md hygiene
1. Short (target < 3,000 chars): stack summary, package manager, project-specific rules, and one line pointing to the `waymark` skill.
2. No "skip", "ignore", "optional for small tasks" wording that contradicts the levels; levels decide what is mandatory.
3. Do not duplicate department, stack or registry content; no tool names absent from the registry.
4. One configuration root per workspace; no nested agent config folders in subdirectories. Use `init` for a new project CLAUDE.md.

### Settings, MCP and memory
1. Settings, permissions, env vars: `update-config`; behavior: the Claude Code docs (`library-docs`).
2. Load deferred tools via tool search first. Never move or remove the user's MCP servers. A framework's server is blocked per project where it is not used (`../waymark/scripts/mcp-fit.mjs` plans the deny rule and applies it after a yes).
3. `engram`: the end-of-turn hook saves each task's Aprendido (docs/adr/0015); search it (`engram search`, mem_search) before re-reading context. Never `mem_save` by hand what the Cierre already holds.

### Documentation of a task
1. Search README, `docs/`, CHANGELOG and comments for each file, command, option and exported name the task touches.
2. Something new: extend the page that covers it; a new page only when none does, of one Diátaxis type, linked from the README.
3. Something changed: correct every line that is no longer true. Something gone: delete the text, the page and the links that name it. Same commit.
4. History stays: a released CHANGELOG entry or an accepted ADR is never edited or deleted; another ADR supersedes it.
5. An ADR is for a large or structural decision (L3, `dept-architecture`); any other change, only its documentation. Use the project's doc language.
6. Nothing → `Documentación: nada ← <why>` in the plan or the Cierre.

## Anti-patterns
- Editing `skill-registry.md` by hand, or leaving a newly installed skill as a link instead of vendoring it.
- Vague trigger descriptions.
- CLAUDE.md growing into a second protocol or a copy of departments.
- Installing skills without asking.
- Learnings that duplicate department rules.

## References
- Claude Code docs: https://docs.claude.com/en/docs/claude-code
- Diátaxis: https://diataxis.fr
