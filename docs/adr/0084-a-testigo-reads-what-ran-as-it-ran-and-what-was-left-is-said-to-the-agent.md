# 0084 · A testigo reads what ran as it ran, and what a task left undone is said to the agent

**Status:** accepted (2.0.24). The user, 2026-12-29: "ya que no bloquean, espero que las rutinas, testigos […] Revisión, Build, Test […] ahora sí pasen y se hagan correctamente; compara con las sesiones viejas de la versión 2.0.22".

## Context

The tasks of 2.0.22's real use were judged again from their transcripts. Most of the ⚠ of Suite, Build, Evidencia and Enrutar were wrong: the work was done and the hook did not see it.

| Cause | What it hid |
|---|---|
| `2>&1` and `> file` were read as test files | every whole suite with its output piped or saved |
| Of several builds in one command only the last repository counted | the other repository's build |
| A scratch file, or a folder removed, after the gates counted as a code change | every gate before it |
| A script that names no file gave the change no place to count from | the build; the gate passed without one |
| Codex inside VS Code writes no `CommandExecution` item | every command: no department, no test, no gate |
| A task the user cut (`bloqueado`) owed the final suite, build and look | read as failures |
| An inline script that opens its files by a variable, or a `sed` in a loop, was a change of code whatever it edited | every gate before it |
| CRLF turned into LF changed the hash of a file | a task that only commits was judged for code of an earlier one |
| A repository where only a spec changed owed a build; a spec a script wrote had no place in the order | read as not built, not seen red |
| An open turn was believed for two hours, whoever left it | a warning of another session that was not there |

## Decision

- Each cause is fixed in its detector, with a spec of its shape and a counter-example. Nothing is loosened: a real red is still ✘ (two were hidden before and show now).
- What is owed once, at the end (suite, build, red proof, look), waits for the turn that closes the task.
- The hook blocks nothing (ADR 0067), so the agent never heard what it left. The next task's first prompt now names it, once, from the session's last record.
- A whole suite run again with nothing changed since it passed is said in the record. It is not owed, and a run after a change, after a red or of another folder is no waste.
- Codex: its own guide asks to leave a question open and wait; our note told it to end the turn at once, and the window closed. It now waits once, up to 60 s, and leaves the options numbered in the chat; a number typed there is the pick.

Judged again on 53 tasks of the real use, the marks went from 11 to 5 (gate), 15 to 3 (suite), 12 to 4 (build), 7 to 1 (evidence), 11 to 0 (procedure) and 17 to 11 (tests); the review went from 3 to 5, with changes made after it that were not seen before.

## Consequences

Older records keep the verdict they were given. The wait in Codex was not seen live. Specs: `tests/real-use-2022.test.mjs`, `tests/review-department.test.mjs`.
