# 0072 · The model alone does the work, and sub-agents are the user's rule

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27: "todo será solo con el modelo, nada de subagentes o agentes, pero esto tiene que ser flexible: si otra persona quiere hacer las tareas con subagentes está bien".

## Context

In YaloAtiendo-Chat the background launches that ended a turn with a deferral were 34 runs of `code-review` and 27 agents (`Explore`, `general-purpose`) against 22 shell commands. Each sub-agent re-reads its own context on every step and its run defers the turn (ADR 0069). The departments named `Explore`, `Plan` and `claude-code-guide` as default tools.

## Decision

- The departments and procedures no longer name an agent as the default tool: searching is Grep/Glob/Read in the session, planning is done in the session (plan mode when the user must approve), the Claude Code docs come through `library-docs`. The review runs in the session, in the foreground (the checklist says it).
- The rule is written where the hooks read it: a `Subagents: yes` (or `sí`) line in the project's Conventions or in `~/.waymark/preferences.md`. With no line the model works alone; the Stop hook records, as a finding and never a block, an `Agent`/`Task` launch made without it. A user or project that wants sub-agents writes the line and nothing else changes.

## Alternatives considered

- Forbid sub-agents: the user asked for flexibility, and a hook cannot tell a wasteful launch from a useful one.
- Leave the departments as they were and rely on the instructions block: the tool tables are what the agent reads when it picks a tool.

## Consequences

No default launch ends a turn with a deferral. A user who wants agents opts in once, in their words. Specs: `tests/model-alone.test.mjs`.
