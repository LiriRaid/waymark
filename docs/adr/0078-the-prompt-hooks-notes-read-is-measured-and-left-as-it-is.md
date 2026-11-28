# 0078 · The prompt hook's read of the notes is measured and left as it is

**Status:** accepted (2.0.22, in the making). Completes ADR 0073.

## Context

ADR 0073 left one candidate: the prompt hook's read of the repository's notes (190 ms with 172 notes). Measured on 2026-11-27 on this checkout (152 notes, a clean `WAYMARK_HOME`): the hook runs in 340 to 740 ms against 117 ms of an empty `node` process; in a CPU profile the time is the git processes it spawns (`spawnSync`, about 380 ms in the cold run) and `readLines` of the notes only 54 ms. `~/.waymark/latency.log` holds the 2.0.21 hooks (installed), so it cannot say anything about 2.0.22: the last 1,500 runs give tool-hook p50 142 ms / p95 459 ms, rule0-hook p50 203 ms, stop-hook p50 922 ms / p95 3.5 s, session-hook p95 9.5 s.

## Decision

Nothing is changed: no measured, safe saving exists in the notes read (54 ms), and a cache of it would be a second source of truth for the chain. The measure after the reinstall (`W cost`, `W check`, `latency.log` on 2.0.22) decides.

## Consequences

Waymark stays as fast as measured. A saving, if any, will come from fewer git processes in the prompt hook, to be measured on a project with the installed 2.0.22.
