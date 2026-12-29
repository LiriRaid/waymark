# 0090 · Two skills for the work that was asked again and again, each with a scan

**Status:** accepted (2.0.24). The user, 2026-12-29: "una skill […] para refactorizar donde sugiere encontrar deuda, boundaries, duplicidad de código, duplicidad de estilos, código muerto, test muerto […] y lo más importante sobreingeniería"; "optimizaciones de querys […] bajo los 6 pasos […] para no estar repitiendo este proceso".

## Context

The messages of 53 sessions of real use were counted. The six points for the queries were asked in 30 of them, although a procedure of `dept-data` already held them: a procedure is read when its department asks for it, and no phrase of the user led there. Cleaning and refactoring had `simplify`, which works on a change already made and finds nothing by itself.

## Decision

- **`query-tuning`** (`dept-data`): the six points for each query of a screen, on to the last screen of the list, with the measures before and after. The procedure points at it and keeps no copy.
- **`code-health`** (`dept-architecture`): debt, boundaries, duplicate logic and styles, dead code, classes and tests, over-engineering. It reports, the user picks, and each group is a subtask and a commit.
- **Each has a scan with no dependency**, that reads and connects to nothing, and names candidates by file and line. Its result is where to look, never a verdict.
- **The suggestion** goes in the notice of the close, to the user: after 20 tasks that changed code with no review, once a week at most.

## Alternatives considered

- **A linter or an analysis tool.** Each needs an install and a configuration per project and language.
- **Run the review by itself.** It would spend the user's tokens on work nobody asked for.

## Consequences

The scans were tried on two real repositories (a front and an API) and three kinds of false finding were removed. They know JavaScript, TypeScript, HTML and CSS; `query-tuning` also reads SQL in other languages, and relations only in Prisma. A name used from another repository or built from strings shows as unused. Specs: `tests/scans.test.mjs`.
