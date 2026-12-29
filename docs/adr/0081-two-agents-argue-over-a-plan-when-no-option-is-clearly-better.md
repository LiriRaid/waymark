# 0081 · Two agents argue over a plan when no option is clearly better, and the rework seen becomes a skill

**Status:** accepted (2.0.23). The user, 2026-12-29: "un skill donde sea un judgement […] a 2 agentes a pelearse entre ellos para encontrar el plan eficiente"; "crees o mejores las skill para así evitar ese retrabajo".

## Decision

- `judgement` (owner `dept-architecture`): one case with no opinion in it, two agents that do not see each other (one builds the plan with the fewest pieces, one the plan that survives use), one round against each other with evidence, and a verdict checked in the code. It is for an L3 plan, a decision with no clearly better option, or when the user asks. Calling it is the permission for its two agents (ADR 0072 stays for every other sub-agent).
- `loading-states` (owner `dept-frontend`): 34 of the user's 65 corrections in one project were about loading states, and they repeat the same few causes: a copy of the view that drifts from it, invented shapes, regions that arrive apart, and an exit that outlasts the data. The skill holds the rules and the measure. No data of the project is in it (ADR 0042).
- `dept-data` gets one procedure, *Speed up a screen or an endpoint*: the same six points were pasted by hand into task after task.

## Consequences

Two more descriptions in every session (about 390 characters). `judgement` costs two agents and one more round, so it has its limits written: never for a change with one way, never twice for the same question.
