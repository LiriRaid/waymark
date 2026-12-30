---
name: judgement
description: "owner dept-review. Blind agents judge a plan or finished code: \"juicio\", \"dos jueces\"."
---

# Judgement

> **Precondition.** Tool of `dept-review`, usable by any department: the one already loaded keeps the task. If none is loaded in this conversation, load `dept-review` first and use its brief as the input.

## Approach
One agent that writes something also defends it. Two that do not see each other make different mistakes: on a plan, the points where they disagree are the ones worth thinking about; on code, the points where they agree are the ones to fix first. The result is one verdict with less in it, never the sum of both.

## When
- The user asks for it: always.
- **Mode plan**, before the first code change: a risk the plan names (`Riesgo: <which, for whom>`), or a decision with more than one reasonable option.
- **Mode code:** the user wants a finished change judged in depth, or an L3 whose risk appeared while building, so no judge read it in the plan. It takes the place of the task's `code-review`, never comes on top of it.
- Not for a size or a level. The risks that count: data that cannot be recovered, security and permissions, something others already use (an API, a contract), concurrency, deployment and environment, payments, a behavior no test watches. No name for it → no judge, and nothing is missing.
- Not mid-task, and never twice for the same question.

| What the task has | L1, L2 | L3 |
|---|---|---|
| A named risk | one judge | two, and a third only when they disagree |
| Only a decision with several reasonable options | one, light | one, light |
| Neither | none | none |

Calling this skill is the permission to launch its agents, read-only. In an agent with no sub-agents: mode plan, do the judge's pass yourself and say it was one; mode code, do one normal review and say "una pasada, sin segundo juez".

## Mode plan
1. **The case is the plan itself**, pasted once with its risk, plus the evidence you already have: the lines of code it changes and of who uses them, cut, each with its `file:line`. For a decision, the ask, what was observed and the limits, with no preferred option. Never what you think of it.
2. **A judge starts small.** In Claude Code launch it as `subagent_type: "Plan"` (read-only, without the project's rules: it starts with about half the context of a general agent, `docs/adr/0103`). Its prompt ends with: "Read only what the case names and who uses it, in at most three rounds of reading, each with every read together. Load no skill. Answer only a list: what breaks, for whom, with what data, `file:line`, how sure. No prose."
3. **Blind, in the foreground:**
   - **One judge**, who did not write the plan: told the risk, what breaks, for whom, with what data, and what of the ask is missing; told a decision, which option holds and what the others cost. At most 20 lines, each with its `file:line`.
   - **Two (an L3 with a risk)**, launched in the same message. *Builder*: what solves the whole ask with the fewest pieces. *Breaker*: what fails in use, and the steps that avoid it. At most 30 lines each, with the evidence of each claim.
4. **A third only when** the two disagree on something the code cannot settle: it gets both answers and their evidence, not who wrote them, settles that point and does not read the project again. No other round; after a correction only what it changed is looked at.
5. **The verdict, yours.** For each point of conflict check the evidence in the code yourself, then decide: evidence first, then what can be undone, then fewer pieces. Something only the user knows goes to the user.
6. **The plan, corrected, and its points:** `J1 … J7` at most, each a statement the review can check ("the query uses the index", "the response keeps its shape"). They go in the plan, under *Lo que revisó el juez*, each with the subtask it touches.

## Mode code
1. **The target, frozen.** The change finished, its related tests green. Write once: the ask in the user's words, the points J1 … of its plan, the changed files of every repository (new ones included), what must keep working. Change nothing until both judges are back.
2. **Two judges, blind,** launched together, in the foreground:
   - *Judge A* is the task's `code-review` (an agent without it: `W review <files>`). It is also the review the end-of-turn hook looks for. New files not yet added and other repositories: `W review <those files>` too.
   - *Judge B* is one read-only agent with the frozen target and these duties: read each changed file and the callers of what changed; look for what breaks with real data (empty, null, repeated, concurrent, without permission, half migrated), for whom; no style. Each finding: `file:line`, what goes wrong, the input that shows it, how sure.
3. **Merge** by file, place and cause:
   - both report it → **confirmado**: fix it first;
   - one reports it → **por comprobar**: reproduce it or read the path yourself, then it is confirmed or it falls. Never dropped for being alone, never applied unchecked;
   - they contradict → check it in the code; if the code cannot tell, it is the user's.
4. **Fix and answer** by `../dept-review/procedures.md` → *Answer and fix the findings*: every one listed, a test for each bug, at most two rounds, each looking only at what the fixes changed and what uses it.
5. **The verdict:** `aprobado`, or `para ti` with what is still open and the recommended option.

## Output contract
One thing a line, never points in a row. A part with nothing in it is left out.
```
## Juicio · <the question or the change>
**Veredicto:** aprobado | para ti: <the question left, with the recommended option>

**Lo que revisó el juez**
- **J1** · <statement> → <the subtask it touches | plan corregido>      (mode plan)
- ✔ **confirmado** · <file:line> — <what goes wrong, for whom>          (mode code)

**Decisiones**
- Decidí: <point, or applied | left file:line> ← <the evidence that settled it>

**Descartado**
- <what> ← <why>
```

## Learned notes
_Grows with use (waymark `references/learning.md`)._
