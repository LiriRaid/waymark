# 0097 · The affected tests close a task, and the whole suite only what is shared

**Status:** accepted (2.0.25). Amends ADR 0071 (the suite at the end of a large L2) and 0090 (`code-health`).

## Context

The suite was owed by an L2 of more than five files or on a critical path. The number of files says little: six new files that nobody uses cannot break another feature, and one shared button can. The testigo asked for "a spec next to the changed code", which any spec of the same folder satisfied. And `code-health` saw skipped, empty or repeated tests, but not the ones that stay green and no longer say what the function does.

## Decision

1. **`lib/affected.mjs` reads the imports of the repository** (two git calls, half a second in repositories of 700 files) and answers three questions: which tests cover a piece (its name or an import), which cover what uses it, step by step, and whether the change is shared: configuration, dependencies, the data schema, permissions, or a piece eight files or more use. `waymark affected` prints it.
2. **An L1 or L2 closes with the affected tests.** The new part of the testigo Tests asks for the ones that did not run, by name; a run by folder, by the runner's own related mode or of everything covers them.
3. **The whole suite is owed once, at the end of an L3 or when something shared changed**, and the reason is said.
4. **A change of a function updates its test.** The testigo names the test that already covers it. A change that does the same as before says so (`Tests: igual (<why>)`) and counts only with that test green after it. A new test file for a piece that already had one is written down.
5. **`code-health` finds five kinds of test to clean:** of what nobody else uses, half made, left behind (its piece changed five times and it did not), repeated in another file, and false, which stays green with the function broken and is proven by breaking it in a clean copy.

## Alternatives considered

- **Coverage data.** Exact, but it needs a full run first and a tool per stack.
- **Always the runner's related mode.** Only Vitest and Jest have one.
- **Delete what the scan finds.** A test that disagrees with the code may be right.

## Consequences

- What is joined with no import (a template, a route, an injection by name, a query) is not seen; the protocol asks for the tests of that area by hand.
- A closing with code reads the graph: about half a second more, none for styles and documents.
- An alias is read from the root `tsconfig`; other aliases are found only by name.

## What it gave

Real sessions (Claude Code, Sonnet), a small, a medium and a large task over a function that the API and the web share, whose change broke a report two imports away. All three saw it before closing, and the whole suite passes on what they left on disk. A task of two things, taken as small, ran by hand four of the six affected test files, and the close named the two left; with the affected tests in the short path, it ran them all. A second change of the same function wrote no new test file. The affected tests took 0.25 s; the whole suite, 2.8 s with its files at once and 16 s one by one.

In a repository with the five kinds of bad test put there on purpose and three good ones that look bad, the cleaning took out or rewrote the five and kept the good ones: of twelve functions broken one at a time, their own tests noticed six before and twelve after.

Specs: `tests/affected.test.mjs`, `tests/scans.test.mjs`.
