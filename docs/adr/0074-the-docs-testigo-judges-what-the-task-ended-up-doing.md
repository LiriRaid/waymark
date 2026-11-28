# 0074 · The Docs testigo judges what the task ended up doing: ✔ when it worked it out, ⚠ when it ended without passing

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27, in the choice window and in the plan: every task is evaluated and worked on until it passes and ends with ✔; the triangle is only for something that was really not considered.

## Context

The Docs testigo (`routine.json`, `docs`) asks that a command that failed twice runs again only after consulting the docs. When the third run had already happened without the docs, the Stop recorded the testigo ✘ whatever came after, even if that run passed: the task had worked it out, and the record said it had failed. ADR 0068 reserves ✘ for a proof that ran and failed.

## Decision

- A command that failed twice and ran again without the docs is still recorded as a finding ("failed twice and ran again without docs"), but the testigo is ✔ when the last run of that command in the task passed (`fixed`).
- When that last run still fails, or the docs are owed and the command was not run again, the testigo is ⚠ (not finished), never ✘, and the hook never blocks.

## Alternatives considered

- ✘ for a rule broken after the fact: it marks as failed a task that ended well and invites to close it by hand.
- Dropping the finding when the command passes: the next reading of the real use needs to count how often a command is retried blind.

## Consequences

Specs: `tests/docs-resolved.test.mjs`; `tests/hooks.test.mjs` (docs by action) says the same.
