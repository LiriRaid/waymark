# 0110 · The work goes on while the user is away

**Status:** accepted (2.0.25). Builds on ADR 0095 (a call set aside), 0100 and 0109 (the work order and its exact point) and 0101 (a judge for a risk). The user, 2026-12-29: "voy a salir 2 horas, trabaja en todo lo que te pedí".

## Context

A task that asks something stops until somebody answers, and the user is not always at their computer. ADR 0095 already set aside, in a session marked as an errand, the calls that need a yes, but nothing marked one.

## Decision

1. **The user's words start it, in any agent.** Two things have to be said: that they will not be there and that the work goes on. `lib/errand.mjs` reads both by their sense. With only the first ("me voy a dormir") the agent judges the sense and may start it with `W errand on`; "no empieces todavía" starts nothing. It ends when the user writes again.
2. **The agent is told once how to go on alone**: one first reply with what it will finish and any doubt, without waiting; then to the end in the same turn. It takes the option that meets what was asked, then the one that can be undone, then the simplest. A doubt of the user's is marked «por confirmar»; what cannot be decided without inventing is left prepared.
3. **What cannot be undone, or leaves the machine, is not done alone**: a push, a pull request, publishing, deploying, a database, deleted folders, unsaved work, data sent outside, a secret file. The hook sets aside that call only, and the agent leaves it ready under "Te espera". The user's words allow each one ("y haz push al terminar").
4. **A choice window is answered to decide and go on.** Nobody would answer it, and it would hold everything.
5. **The delivery** is a document beside the order, written as the work goes on: at L3, over an hour, or when asked. The hook names the parts that are missing before the close, adds the time and the use, and says where it is.
6. **Waymark directs nobody.** It keeps what was asked, what was decided, by whom it was judged and how it is undone.

## Alternatives considered

- **A command to start it.** One more thing to learn, and the moment of leaving is when nobody looks it up.
- **A list of phrases.** People say it in too many ways; and in 1,430 real messages the words of an app ("al salir", "cuando regreso") looked like leaving five times until the two senses were asked for and long messages read only at their ends. One is left, which speaks of this same function.
- **Send the agent back when it ends its turn with something left.** No hook holds the end of a turn (ADR 0095). In the real errands it was not needed.
- **Let everything run.** A push or a migration has no way back.

## Consequences

- Two real errands of Claude (a medium and a large one) ended with no question and no window, with no commit nor push; a percentage only the user knew was left empty and prepared, and a doubt was marked to confirm. "No empieces" changed nothing.
- An agent whose own permission mode asks before each change still waits: the first reply says so. A computer that sleeps stops it.
- A command the list does not know runs. It covers the common tools, not every one.
- A small errand with no large task gets its account in the chat only.

Specs: `tests/errand.test.mjs`.
