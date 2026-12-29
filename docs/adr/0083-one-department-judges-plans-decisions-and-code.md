# 0083 · One department judges plans, decisions and code, and a deep judgement contains the code review

**Status:** accepted (2.0.24). The user, 2026-12-29: "una mejor forma de judgment y que tenga un departamento […] que funcione junto al code-review, porque si no tendríamos 2 cosas diferentes, y mejor unificarlas". Extends ADR 0081.

## Context

`judgement` (2.0.23) judged plans only and belonged to `dept-architecture`; `code-review` belonged to `dept-qa`. `code-review` is a skill of Claude Code: it cannot be edited, and other agents do not have it. The plan was argued by two agents (`judgement` itself), blind; both said one department, one review for the hook, and a second judge only where it pays.

## Decision

- `dept-review` owns how deep something is judged, the review, and the answer to each finding. `dept-qa` keeps tests and gates; `dept-architecture` keeps the L3 and its ADR; `security-review` stays in `dept-security`.
- Four depths, said in one line with the reason: none (low risk), normal (one `code-review`), deep (the user asks, or the change touches migrations, auth, payments or CI), plan.
- Deep is a mode of `judgement` and contains the normal review: judge A is the `code-review`, judge B one blind read-only agent. Both report it: confirmed. One reports it: checked in the code, never dropped for being alone nor applied unchecked. At most two rounds of fixes.
- The end-of-turn hook counts what it counted: `code-review` or `W review <files>`. A `judgement` alone is no code review, since it may have judged a plan.
- `dept-review` comes at the end of another department's task and does not become its owner, unless the route names it or no other was called.

## Alternatives considered

- *A section of `dept-qa`*: less to route, but the user asked for a department, and judging a plan is not testing.
- *Two judges always*: a whole agent on every risky task, with no measure that it finds more.
- *Two judges with the same prompt, only what both report is fixed* (other public tools do it): the two may be the same model and share a blind spot, so a real bug seen by one would be left.

## Consequences

One more description in every session (about 100 characters); the instructions block did not grow. That the second judge finds more is not measured yet. New files and other repositories are covered by the procedure (`W review <those files>`), not by the hook. Specs: `tests/review-department.test.mjs`.
