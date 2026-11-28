# 0076 · "Closed clean" per level is a measure beside parcial, and the lock of the card does not move

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27, in the choice window: measured beside parcial, no new check.

## Context

The plan (2e) asks for the share of tasks that close with nothing owed after the Cierre, per level. The scorecard's weights, criteria, checks and thresholds are locked by ADR 0049; a new check would need a new lock and would move the 99 %.

## Decision

`closedCleanByLevel` (`scorecard.mjs`) gives, for L1, L2 and L3, the judged tasks and the share that closed with no `unresolved` testigo; `scorecard.mjs --projects` prints it as "closed clean". It is not a check: `docs/scorecard.json` and its lock are untouched. With 2.0.22's zero blocks, an unresolved item is what the Stop would once have blocked on.

## Consequences

Specs: `tests/closed-clean.test.mjs` (includes that the lock holds and no check was added). A check with a threshold waits for the reading of real tasks of 2.0.22.
