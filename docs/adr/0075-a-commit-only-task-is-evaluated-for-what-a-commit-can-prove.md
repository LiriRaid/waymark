# 0075 · A commit-only task is evaluated for what a commit can prove

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27, in the choice window: "evalúa lo que se puede".

## Context

A task that exists only as a commit with its `Waymark-Task` trailer (a merge, a change made by hand; the record has `fromCommit`) has no turn, no gate and no Cierre. In the 2.0.21 real use 24 of 57 tasks of another real project were recorded "solo commit" with no evaluation, and the list kept showing them as if something were pending.

## Decision

- `W evaluate --all` and `W evaluate <ID>` evaluate each commit-only task once: they scan what its commits added for secrets (the value is never kept; a later commit with the same trailer is scanned too, only the new one) and write one chained `{kind: "commit-evaluated", task, commits, secrets}` record. It carries `task`, not `id`, so it is no task and shifts no ID.
- `tasks.md` shows `solo commit ✔` (no secret) or `solo commit ✘` (a secret found). No routine is invented: no gate, review or build is judged on a commit that cannot prove them.
- A second run adds nothing: the commits scanned are kept in each record.

## Alternatives considered

- Count them as they are: the list never says whether the commit was looked at.
- Rebuild a full routine over the commit: slower and it judges what the commit cannot prove.

## Consequences

Specs: `tests/commit-only.test.mjs`.
