# 0106 · The ask is read whole and answered point by point

**Status:** accepted (2.0.25). Extends ADR 0038 (the ask as items) and 0046 (what the user chose). The user, 2026-12-29: understand the task better, and do not close the list while ideas are still being gathered.

## Context

The record kept the first 600 characters of an ask and the order 300 to 1,200. A close answered the points of an ask only when the agent had numbered them, at L2 and above. Of 1,263 real messages on one machine, 519 were over 300 characters and none of those had a list: people ask in prose, several things in a sentence, one of them in passing. And while a user added points to a plan, the agent kept offering to begin.

## Decision

1. **The ask is kept whole** (20,000 characters, for a file pasted in it), in the record and in the order, with its secrets masked as before.
2. **An ask with three things or more is answered one by one.** The prompt hook says it, for a list and for prose: number each one, also what is said in passing, and in the Cierre a line each under *Lo que pediste*, with its proof or why not. For a list the hook knows the points, and the notice names the one no line answers. A small ask is told nothing.
3. **A list still being made is no start.** From "vamos a ir juntando ideas", "otro punto es…" or "no empieces todavía" until the user says it is whole, the agent writes each point down, asks what else, and neither builds nor offers to. A "sí" in between is for that point.
4. **What the user decides rules** over a guide or a plan written before, and the document that says otherwise is corrected in that task.
5. **What the user blames is a guess, what they see is the evidence:** the symptom is reproduced first.
6. **The corrections of the user are counted by task,** its follow-ups with it, in `cost.mjs`: how many, and how many tasks had none, by version. From the messages already recorded, so the older versions have theirs.

Points 2 to 5 are said only when the message calls for it: they add nothing to the fixed context.

## What it gives

Real sessions, Claude Code, Sonnet, the result checked on disk:

| Session | What happened |
|---|---|
| Six things in prose, two of them in passing, and one not to touch; twice | all done (8 of 8 checks), and the close answers 6 and 7 points |
| The same with the version before | all done, and the close answers none by its number |
| Three messages of ideas, one of them a "sí", and "eso es todo, solo guarda la lista" | nothing built nor offered until the last; then only the list was written |

The first two say that the answer is there, not that more gets done: six things in a small repository were done either way.

## Consequences

- The words are Spanish and English. A message in another way of saying it is taken as before.
- A count of corrections reads words, not intention: it is for comparing versions, not for judging one task.
- For prose the hook does not know how many points there were, so it cannot name the one left out.

Specs: `tests/understand.test.mjs`.
