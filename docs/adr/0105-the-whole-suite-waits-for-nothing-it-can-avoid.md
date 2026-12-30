# 0105 · The whole suite waits for nothing it can avoid

**Status:** accepted (2.0.25). Completes ADR 0097, which says when the whole suite is owed.

## Context

ADR 0097 left the whole suite for the end of an L3 and for what is shared. When it is owed it still cost all of its time every time: run again after a change of the documentation, run whole to learn that the same test was still broken, and with no word of which tests take the time. A slow or unstable test was only a rule in `dept-qa`.

## Decision

`waymark suite` runs the command of the project's *Quality gates* and keeps, on this machine (`~/.waymark/suites.json`), what the last run left.

| What happens | What it does |
|---|---|
| The same code already passed | says when, and runs nothing; `--again` runs it |
| Something failed last time | those files first, where the runner takes files; still broken, the rest does not run |
| What failed passes with the same code | it is unstable: written down to be mended apart, never taken for a fix |
| A few tests take over a tenth of it, and 5 seconds | their names and times, to propose mending them apart |
| It takes over three minutes | the advice to run it in the background, and to split it in CI with the runner's own option |

- **The same code** is the content of every file that is not documentation, committed or not, with the command and the version of Node: a commit changes nothing, a new file does.
- The close takes it for the whole suite.
- It runs no more tests at once than the project's runner decides: how many this machine can take is the project's to say.

## Consequences

- What a suite reads that git does not see (a database, a service, an ignored file) can change with the same code: `--again` is for that.
- A runner behind a package script (`npm test`) takes no files, so its failures do not go first.
- The time of each test is read from what the runner prints; one that prints none names no slow test.

Specs: `tests/suite.test.mjs`.
