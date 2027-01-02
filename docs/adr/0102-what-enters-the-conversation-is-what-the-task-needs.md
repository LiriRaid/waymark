# 0102 · What enters the conversation is what the task needs, and a cut never hides an error

**Status:** accepted (2.0.25). Extends ADR 0016 (the size advice), 0027 and 0071 (what the hooks hand over); keeps 0088 (Waymark proposes no other model, no bigger window and no summary of the conversation). The user, 2026-12-29: a session should be enough for more tasks, by each one adding less, not by summarizing after.

## Context

`node bench/context.mjs` reads this machine's own transcripts (30 days, 188 sessions, 558 closed tasks; it prints numbers only):

| Level | Tasks | It adds (median) | Responses |
|---|---|---|---|
| L1 | 229 | 10k tokens | 6 |
| L2 | 225 | 60k | 34 |
| L3 | 104 | 162k | 82 |

| What enters during a task | Share of the characters |
|---|---|
| Commands and code the agent writes | 30 % (12 % of all of it, scripts written inside a shell command) |
| Files read, by the shell and by Read | 29 % |
| Searches | 11 % |
| Other commands | 10 % |
| Tests and builds | 5 % |
| `git diff`, `show`, `log` | 4 % |
| What Waymark's hooks add | 4 %, about half of it said before in the same session |

Three things were not as the plan supposed. The agent already asks for part of most outputs (`head`, `cut`), so little is left to cut in them. The exact repetition of a reading is rare (44 of 2,342), because Claude Code already avoids it. And **a hook's text over 10,000 characters does not reach the model**: Claude Code keeps it in a file and shows 2 KB. It happened to 68 of 371 deliveries of a department's procedures, which Waymark counted as read.

Claude Code documents `updatedToolOutput` (PostToolUse), and there were reports that Bash ignored it. Tried on 2.1.358: it works in Bash, PowerShell and Read. It is ignored when the command failed (PostToolUseFailure), whose output Claude Code already limits to 10,000 characters.

## Decision

1. **A hook of its own, `output-hook.mjs`, only where a hook can change an output** (`hooks.trims` in `agents.json`: Claude Code). It loads four small files and starts no process.

   | Output | What enters |
   |---|---|
   | A check that passed, over 4,000 characters | every line that is not a passed test; if that is still long, its start, its summary and every line that may name a problem, with its neighbours |
   | A file over 20,000 characters opened whole | its first lines and its map: each piece with its lines |
   | A `git diff` or `show` over 12,000 | the files that fit, whole; the others by their count and their lines in the saved diff; a lockfile never |
   | Lines already read of a file that has not changed; the same text printed again | that they are there, and the first ones |

2. **A cut is never a loss, and does not invite to undo it.** It says who cut, what was left out and where the whole is (`~/.waymark/outputs/`, 7 days, this machine only), and the same call sent again comes whole (over 30,000 characters only the file has it: Claude Code itself would show 2 KB). A command that failed, also behind a pipe that hides its exit code, one that does more than the check, a range the agent asked for, and a subagent's reading are not touched. Whatever the hook cannot read it leaves as it was. `WAYMARK_TRIM=0` turns it off.
3. **The map starts at 20,000 characters.** Opening the part afterwards costs a response, which reads the conversation again: at 200k tokens that is worth about 5,000 tokens of new text.
4. **The advice comes before the task.** The end-of-turn hook notes what each task added (`~/.waymark/growth.json`, the last 20 of each level). When a new one would pass 300k, the agent asks once whether to go on or to save and open a new session, with the recommended one marked: go on for a small task, a new session for one that needs a plan. The 200k for an L2 or L3 and the 500k in the middle of a task stay. The size can be set for all models or for one in `preferences.md`.
5. **What Waymark hands over fits, and once.** The whole of what the pre-tool hook says stays under 9,600 characters: the procedures give way, with the sections nearest to the ask whole and the others named with their lines. The way of working and what the close asks for are handed whole at the first task of a level and in one line at the next ones, until the conversation is summarized.
6. **The agent is told to write less:** small edits, no file rewritten and no long script in the shell; `W map <file>` before a long file.

## What it gives

- **Errors hidden: none.** Over the 727 recorded checks that passed and the 96 diffs, 42 lines that name a problem (told by another rule than the cut's) were in outputs that would be cut, and all of them stay (`node bench/context.mjs --trim`).
- **What the cuts alone would have saved in those 30 days: about 2 %** of what entered (maps 1.6 %, diffs 0.4 %, the rest under 0.1 % each). They are for the bad case, not for the usual one.
- **Latency.** The new hook takes 70 to 95 ms per call (Node alone, 45 to 55). The pre-tool and the prompt hooks do not change beyond the noise (107 → 123 ms for a Read, 187 → 203 for a command, 145 → 140 for an edit, 684 → 704 for a prompt; medians).
- **In real sessions, no saving is shown.** Claude Code 2.1.358, Sonnet, a test repository, the version before this change against this one; the answers and the code were checked on disk by a script the agent never saw.

  | Session | What it added, before | Now | Right |
  |---|---|---|---|
  | Three tasks in a row (an L1, two L2), a module of 460 lines | 62k · 43k | 46k · 56k | 14 of 14, all |
  | The same, a module of 1,040 lines | 42k · 49k | 53k · 52k | 14 of 14, all |
  | Read a long module, run a suite of 773, look at a big diff; first design | 39k | 45k · 72k | all |
  | The same, asked in plain words; the design kept | 9k · 20k | 17k · 21k · 20k · 10k | all |

  The two groups overlap, and so few sessions cannot tell a small difference. What each one weighs most is which department the agent picks (one or two, about 4k tokens each), not the outputs. The pieces do what they say (49,644 characters of a file became 2,006 and a range of 241 to 578; 61,000 of a suite, 1,758, with its one warning; the second list of an L2, 3,396 to 300), but the agent already avoided most of it by asking with `grep` and `head`.
- **The goal of the plan, half of what a task adds, is not met,** and cutting outputs cannot meet it: the most is what the agent writes and the readings it asks for in parts.

## Alternatives considered

- **Rewrite the command before it runs** (a filter added to it): it changes what the user is asked to allow and what the agent believes it ran. Not needed where the output can be changed.
- **The same in the pre-tool hook, with no second process:** it cannot see an output.
- **Cut searches and long lines:** the match may be in what is cut.
- **Offer the whole in each cut** ("send the same call again and it comes whole"): the first design. The agent repeated the call every time, and the task grew: the third row above. It is offered only for lines already read, which a summary may have taken away.
- **A map for every file over 8,000 characters:** it loses more in responses than it saves.
- **Recommend exploring in a subagent:** it spends more in all; it stays optional until measured.

## Consequences

- An agent that has only Codex's or another's hooks gets the advice, the map command and the shorter handover, not the cuts.
- A tool that reads a transcript sees the cut output, with the summary and the errors that the testigos look for.
- A file rewound or a result the agent itself cleared may no longer be in the conversation: that is why the second call comes whole.

Specs: `tests/context.test.mjs`.
