---
name: judgement
description: "owner dept-architecture. Two agents argue over a plan or a hard decision: \"juicio\", \"judgement\", \"cuál es el mejor plan\"."
---

# Judgement

> **Precondition.** Tool of `dept-architecture`, usable by any department. If no department skill is loaded in this conversation, load the owner of the task first and use its brief as the input.

## Approach
One agent that writes a plan also defends it. Two that do not see each other make different mistakes, and the points where they disagree are the ones worth thinking about. The result is one plan with less in it, never the sum of both.

## When
- The user asks for it: always.
- An L3 plan, before it is shown to the user.
- A decision at any level where no option is clearly better, before it is asked: the user then gets a tested recommendation, or the one real doubt.
- Not for a change with one way to do it, and never twice for the same question.

Calling this skill is the permission to launch its two agents. In an agent with no sub-agents, write both positions yourself, one after the other, and say so.

## Steps
1. **The case.** Write once, at most 40 lines: the ask in the user's words, what was observed with its `file:line`, the limits (what must not change), and what done looks like. No opinion and no preferred option: it would tilt both.
2. **Round 1, blind.** Launch both agents in the same message, read-only, with the same case and a different duty:
   - *Builder*: the plan that solves the whole ask with the fewest pieces. Steps, files, tests, cost.
   - *Breaker*: the plan that survives use. What fails, for whom, with what data; then the steps that avoid it.
   Each returns at most 30 lines: the plan, its three weakest points, and the evidence for each claim (`file:line`, a measure, official docs).
3. **Round 2, against each other.** Give each one the other's plan: what it accepts, and what it refutes with evidence. A claim with no evidence falls. One round only.
4. **The verdict, yours.** For each point of conflict check the evidence in the code yourself, then decide: evidence first, then what can be undone, then fewer pieces. A tie, or something only the user knows, goes to the user.
5. **The plan.** Tasks and subtasks as the level asks, each with its test.

## Output contract
```
Juicio: <the question> · <n> puntos en disputa
Plan: <subtasks>
Decidí: <point> ← <the evidence that settled it>
Descartado: <what> ← <why>
Para ti: <the question left, with the recommended option> | nada
```

## Learned notes
_Grows with use (waymark `references/learning.md`)._
