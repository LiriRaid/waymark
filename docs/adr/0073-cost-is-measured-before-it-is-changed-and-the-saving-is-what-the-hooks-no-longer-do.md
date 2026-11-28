# 0073 · Cost is measured before it is changed, and the saving is what the hooks no longer do

**Status:** accepted (2.0.22, in the making). The user, 2026-11-27: "necesitamos mejorar esa parte en que consuma menos tokens en base al trabajo y la velocidad de ejecutar todo"; the rule of the project: Waymark must be faster, never slower, and a change goes in only if it is measured and justified.

## Context

Measured on 2026-11-27 (the real use of 2.0.21 read in plan 2k, and this machine's `~/.waymark/latency.log`, 2,222 runs): a median task of 28.0 M tokens in a real project against 2.2 M in another real project; Stop p95 7.7 to 8.2 s; PreToolUse median 0.45 s on the user's machines (90 to 177 ms here, node's own start is 80 ms); SessionStart p95 29 s there. Here the Stop's p95 is 6 s, all of it in runs over 8 MB of transcript, where the repo's typecheck was re-run. `W cost`: the routine is 5 to 20 % of a task by cost units, the fixed context 2,652 tokens; the work is 73 to 95 %.

## Decision

Only what the measures justify:

- The Stop hook runs no typecheck (ADR 0068): a 9.5 MB synthetic transcript closes in about 750 ms with none (it took 8 to 40 s with it).
- A deferral for a background run says nothing (ADR 0069): 126 of 277 Stop runs printed a message that nobody needed.
- No Stop run asks the agent for another round (ADR 0067): each block cost a response over the whole context, 57 of 277 runs.
- The checklist is handed once, at the first change, and says per level what to run (ADR 0071): tests by task and subtask, the whole suite only at the end of an L3 and of a large L2, in the foreground so no turn is deferred.
- The model alone does the work (ADR 0072): the sub-agents' re-read context leaves the default.

Nothing else was changed. The Stop's budget of git processes in `tests/latency.test.mjs` went from 19 to 21 because its scenario now closes the task (the old one returned at the block); no hook got a new process in the common path. Left as measured, not changed: the prompt hook's read of the repository's notes (about 190 ms of a 600 ms run on a repository with 172 notes) and a session start of 0.75 to 1 s; neither has a change that is safe and measured yet.

## Alternatives considered

- Cache the notes read across hooks on disk: a second source of truth for the chain; not justified by one 190 ms read.
- Cut the card: it is 1 % of a task; the measured cost is the rounds and the suite, not the card.

## Consequences

The savings are the hooks' absence from the common path, not new code. The next reading (`W cost`, `W check`, `latency.log`) of tasks of the installed 2.0.22 says whether the median task and the p95 moved; the check of the card for "tasks closed with no block after the Cierre", per level, is left for that reading.
