---
name: judgement
description: "owner dept-review. Two agents judge a plan or finished code: \"juicio\", \"dos jueces\"."
---

# Judgement

> **Precondition.** Tool of `dept-review`, usable by any department: the one already loaded keeps the task. If none is loaded in this conversation, load `dept-review` first and use its brief as the input.

## Approach
One agent that writes something also defends it. Two that do not see each other make different mistakes: on a plan, the points where they disagree are the ones worth thinking about; on code, the points where they agree are the ones to fix first. The result is one verdict with less in it, never the sum of both.

## When
- The user asks for it: always.
- **Mode plan:** the plan of an L2 (one judge) or of an L3 or a critical path (two), before the first code change; a decision with no clearly better option (two), before it is asked.
- **Mode code:** a finished change that touches migrations, auth and permissions, payments or CI, or that the user wants judged in depth. It takes the place of the task's `code-review`, never comes on top of it.
- Not for an L1 or a change with one way to do it (`Juicio: omitido (<why>)`), not mid-task, and never twice for the same question.

Calling this skill is the permission to launch its agents, read-only. In an agent with no sub-agents: mode plan, do the judge's pass yourself and say it was one; mode code, do one normal review and say "una pasada, sin segundo juez".

## Mode plan
1. **The case is the plan itself**, by its path or pasted once: no second write-up. For a decision, the ask, what was observed and the limits, with no preferred option. Judges read only the files it names and their callers.
2. **Blind, read-only, in the foreground:**
   - **L2: one judge**, who did not write the plan: what breaks, for whom, with what data, and what of the ask is missing. At most 20 lines, each with its `file:line`.
   - **L3, a critical path or a decision: two**, launched in the same message. *Builder*: what solves the whole ask with the fewest pieces. *Breaker*: what fails in use, and the steps that avoid it. At most 30 lines each, with the evidence of each claim.
3. **A second round,** only when two contradict on something the code cannot settle: give each one the other's plan; it accepts, or refutes with evidence. One round only.
4. **The verdict, yours.** For each point of conflict check the evidence in the code yourself, then decide: evidence first, then what can be undone, then fewer pieces. A tie, or something only the user knows, goes to the user.
5. **The plan, corrected, and its points:** `J1 … J7` at most, each a statement the review can check ("the query uses the index", "the response keeps its shape"). They go in the plan, under *Lo que revisó el juez*, each with the subtask it touches.

## Mode code
1. **The target, frozen.** The change finished, its related tests green. Write once: the ask in the user's words, the points J1 … of its plan, the changed files of every repository (new ones included), what must keep working. Change nothing until both judges are back.
2. **Two judges, blind,** launched together, in the foreground:
   - *Judge A* is the task's `code-review` (an agent without it: `W review <files>`). It is also the review the end-of-turn hook looks for. New files not yet added and other repositories: `W review <those files>` too.
   - *Judge B* is one read-only agent with the frozen target and these duties: read each changed file and the callers of what changed; look for what breaks with real data (empty, null, repeated, concurrent, without permission, half migrated), for whom; no style. Each finding: `file:line`, what goes wrong, the input that shows it, how sure.
3. **Merge** by file, place and cause:
   - both report it → **confirmado**: fix it first;
   - one reports it → **por comprobar**: reproduce it or read the path yourself, then it is confirmed or it falls. Never dropped for being alone, never applied unchecked;
   - they contradict → check it in the code; if the code cannot tell, it is the user's.
4. **Fix and answer** by `../dept-review/procedures.md` → *Answer and fix the findings*: every one listed, a test for each bug, at most two rounds, each looking only at what the fixes touched.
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
