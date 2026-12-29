# 0091 · A secret file is asked in the choice window, with how long the yes lasts

**Status:** accepted (2.0.24). Amends ADR 0079. The user, 2026-12-29: "me gustaba más cuando te daba una serie de opciones de la decisión […] en esta sesión, en esta tarea, no […] acá solo me salió yes y no".

## Context

Since 2.0.23 every permission is asked in the agent's own prompt, where a yes runs the same call. That prompt has two answers, yes and no, and no place for how long the yes lasts: it was one file for one session, always. The four answers of the choice window were left to the agents with no prompt.

## Decision

- In Claude Code's main session a secret file (`risk.sensitive`) is asked in the choice window: `Solo esta tarea · Esta sesión · Siempre este nombre de archivo · No`. The hook returns the command with the question, reads the answer from the transcript, keeps it with its scope and lets the same command run.
- Several files of one command are several questions of one window. Any other permission of that command is asked after, in the prompt.
- Everything else (a push, another repository, a pull request, a new site) keeps the prompt: its yes has one meaning.
- A subagent has no window, so its call is asked in the prompt. The other agents do not change.

## Alternatives considered

- **Both, the prompt and then the window.** Two questions for one permission.
- **The four answers for every permission.** A push allowed "always" is not something to give by a click.

## Consequences

The first use of a secret file in a task costs one more response, and Claude Code shows the returned command as an error, although it is a question. Specs: `tests/asks.test.mjs`.
