---
name: code-health
description: "owner dept-architecture. Find debt, dead and duplicate code, over-engineering: \"refactoriza\", \"limpia\", \"código muerto\"."
---

# Code health

> **Precondition.** Tool of `dept-architecture`. If that department skill is not loaded in this conversation, load it first and use its brief as the input.

## Approach
A project gets heavier by what nobody takes out. The scan names candidates in seconds; the judgement is reading each one before calling it dead. The best result is less code with the same behavior.

## Steps
1. **Scan**, from the repository's root (each repository of the workspace): `node "<skills-dir>/code-health/scripts/scan.mjs"`. It only reads. `--all` shows every line; `--json` for a script.
2. **Check each candidate** in the code, and in the other repositories: a name built from strings, a template, a public API, a seed or a config may use it. What cannot be shown unused stays.
3. **Look for what no scan sees**, in the areas that change most: two ways of doing one thing, a parameter with one value, a layer that adds nothing, a pattern for a case that never came, a component that wraps one element, a calculation done in two places.
4. **Report**, by what it saves and what it risks: the table below. Nothing is changed yet. The user picks the groups, once, in the choice window.
5. **Clean by groups**, each one a subtask and a commit: characterization tests first where the code has none; take out, then merge, then simplify. A test is judged against what the function does today and the task that changed it:
   - it tests what is gone, or a function only its own test calls → both go · the function changed → update it · it repeats another → keep the better one · half made and the function matters → finish it · unclear whether the test or the code is right → ask: it may be a real failure.
   - **False:** green with the function broken. In a clean copy (`W copy HEAD`) break the function on purpose (its result, its condition) and run only its test; still green → it proves nothing: rewrite it. Do it for the functions of the group being cleaned.
   - Fewer tests is not the goal: no function is left without its own.
   A boundary is mended by its public way in, never by a new layer. A move between folders is its own window (`dept-architecture` → *Structural change*).
6. **After each group:** the related tests and the typecheck; at the end the suite, the build and the scan again, with the count and the time of the tests before and after.

## What each part means
| Part | It is | It is not |
|---|---|---|
| Debt | a note, a silenced rule or a very long file that slows the next change | a style the project chose |
| Boundaries | a module that reads another's data access or inside | using its public service |
| Duplicate logic | the same rule in two places that must change together | two pieces that look alike by chance |
| Duplicate styles | the same rule under two names: one shared class or token | a component's own two lines |
| Dead code, styles, tests | nothing reaches it | what only another repository uses |
| Test left behind | its piece changed 5 times and it did not | a stable contract that still holds |
| Over-engineering | an abstraction with one use, a wrapper that only passes on | an interface at a real border (a provider, a port with a test double) |

## Output contract
In the user's language:
```
Health: <repo> · dead <n> · duplicate <n> · boundaries <n> · tests <n> · styles <n> · over-engineering <n> · debt <n>
| Group | What goes or is merged (file:line) | Saves | Risk | How it is proven |
Discarded: <candidate ← what uses it>
```

## Learned notes
_Grows with use (waymark `references/learning.md`)._
