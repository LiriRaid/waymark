# 0103 · A hook does not wait for the disk or the network, and a judge starts small

**Status:** accepted (2.0.25). Amends ADR 0035 (the push of the notes at a close) and 0101 (how a judge is launched). The user, 2026-12-30: find why some hooks take more than ten seconds, a judge that spends little, and which place spends least.

## Context

**Hooks.** On one machine (Windows, 16 threads, the system antivirus on), 3,300 runs in two days: half of the end-of-turn runs under 0.8 s, 5 % over 5.7 s, 12 runs of all hooks over 10 s and one of 52 s. Two causes were reproduced:

| Cause | Measure |
|---|---|
| A file opened right after it was written waits, whatever its size | 0.25 to 2.3 s for files of 0.1 to 4.6 MB; milliseconds when nothing changed it, and again 1.5 s later in nearly every try |
| The close pushed the task's notes and waited for the remote | 43 closes with a push, 5.1 s (median); 561 without, 2.1 s. 6 of the 44 closes over 10 s |

The first is what a real-time antivirus does; it was not turned off to prove it. The end-of-turn hook wrote the project's log and read it back to write `tasks.md`. With the whole suite running beside it, that one read took 1 to 1.7 s of a run of 3 to 3.7.

The load of the machine multiplies all of it: with tests or a build running, 5 % of the pre-tool runs pass 2.9 s, against 1.0 s without. Engram was not a cause: its search for a new version was already off (0.1 s a call).

**The judge.** A judge launched as a general agent starts with the project's rules and the list of every skill: 39k tokens before it reads anything.

## Decision

1. **What a hook has just written, it does not read back.** The log keeps in memory the text it last read or wrote, with the file's size and time; another session's line, a cut or a removal is seen by them and read from disk.
2. **The notes go up in a process of their own.** The close does not wait. How it ended stays in `~/.waymark/.notes-push.json`, and a push that failed is said at the next close, which tries again. The user's yes per project does not change.
3. **A run over 5 s says where its time went:** `~/.waymark/slow.log` keeps the programs it ran and the files it read or wrote, by name only, and `waymark check` names the piece that comes first most often. The runs that could not be reproduced (the one of 52 s among them) will say it themselves.
4. **A judge starts small.** In Claude Code it is launched as `Plan`, a read-only agent without the project's rules, with the case and its evidence already cut, at most three rounds of reading and an answer that is only a list. The third of an L3 gets both answers and does not read the project again.

## What it gives

- **The close:** 1.35 s before, 0.97 s now (median of five, the same recorded session of 20 MB, with other sessions running). A close that pushed no longer waits for it.
- **The judge:** three plans with ten known faults among them (a contract others use, data that cannot be recovered, two processes at once), Sonnet, once each way.

  | | Starts at | Cost of the three judges | Faults found |
  |---|---|---|---|
  | General agent | 39k tokens | 168k | 10 of 10 |
  | `Plan`, with its limits | 19k | 99k (41 % less) | 10 of 10 |

  They are small repositories and one run of each: it says that it loses nothing there, not what it saves in a large one. The goal of 0.5 % of the 5-hour window per judge has not been measured in a real project.
- **The place** (`node bench/surfaces.mjs`, 157 sessions of 90 days): each response costs about the same everywhere (Sonnet 5.5: 37k in the terminal, 42k in the desktop app), and the desktop app starts with some 20k tokens more. In closed tasks of the same model the terminal took more responses in the small ones (Sonnet 5.5, L1: 12 against 5; L2: 36 against 30; L3: 87 against 88), so it spent more there. They are not the same tasks, nor the same versions of Waymark: it is a trace of what the user noticed, not a proof that the place causes it. The status line spends no tokens and takes 0.13 s each time it is drawn.
- **With and without Waymark** (`tests/ab/ab.mjs`, Sonnet, 4 small tasks, 3 times each way, 24 runs): both ways got all of them right, and with Waymark each cost 3.3 to 5.5 times more. It is not mainly text: of the task looked at in detail, 9 responses against 3, each reading some 55k tokens again; two of the nine were choice windows. In one run with Waymark the count holds only its last response; the medians do not depend on it. The tasks are too small to show what the routine is for, and no saving is claimed. ADR 0104 acts on it and has the measure after.

## Alternatives considered

- **Ask the user to exclude `.waymark/` from the antivirus:** it lowers a protection for a cost that can be avoided.
- **Wait a second and a half before reading:** the wait is the problem.
- **Push the notes only when the session ends:** a session that is never closed would keep them.
- **An agent of its own for the judge, installed in `~/.claude/agents`:** one more file to install and to keep; `Plan` comes with Claude Code.

## Consequences

- A notice that the notes went up no longer comes in the same close; only a failure is said.
- An agent without a `Plan` type launches its judge as before, with the same limits of reading.
- The fair comparison of the three places (the same tasks, three times each) needs a person in VS Code and in the terminal: it is not done.

Specs: `tests/slow-hooks.test.mjs`, `tests/verify-remote.test.mjs`.
