# 0088 · A new session is handed the last work whole, and the model stays the user's

**Status:** accepted (2.0.24). The user, 2026-12-29: "puedo preguntar en qué quedamos, cuál fue lo último trabajado o por dónde voy […] necesito que haga el resumen de todo lo que se trabajó del plan: las tareas, subtareas, decisiones, contexto"; "que no le sugiera cambiar a los modelos su contexto de 1M […] que respete el contexto de los modelos".

## Context

Work moves to a new session when the context grows. The session card holds pointers, bounded in size, so "where was I?" cost several calls and minutes of looking, and the answer had what the agent happened to read. The plan of a task lived in the chat: once it closed, or was left half done, it was in no record.

## Decision

- **The question brings its answer.** When a short prompt asks where the work stands, or to go on from there, and the session has no task in progress, the prompt hook hands the last work: what was left with no close first, then the last closed task with its follow-ups, and the three before it in a line. Parts: ask, plan, tasks and subtasks, decisions (the user's and the agent's), judgement, files, evidence, next step, what was not done. At most 4,000 characters; `W resume` prints up to 12,000.
- **The plan is kept in the record** (up to 3,000 characters, secrets masked), from its file or from the chat, and also in the record of a turn that ended with no Cierre.
- **The model is the user's.** Waymark never proposes or changes the model, its context window or its compaction. The advice on a large session says it is about cost.

## Alternatives considered

- **Hand it in every session.** It would cost every session what only some ask for.
- **Let the agent read `tasks.md` and the records.** It is what it did: more responses, and an answer with gaps.

## Consequences

Tasks closed before 2.0.24 have no plan in their record: their answer has the rest. The size at which the advice is said did not change. Specs: `tests/resume.test.mjs`.
