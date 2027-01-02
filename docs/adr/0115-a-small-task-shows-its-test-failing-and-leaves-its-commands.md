# 0115 · A small task shows its test failing, and leaves its commands

**Status:** accepted (2.0.25). Amends ADR 0096 (when a project's commands are written) and 0104 (the short path of an L1).

## Context

Point 25 of the plan asks for the same routine in any repository: every step taken, the second task finding no command out again, and no step gone without a word. Four real sessions (Claude Code, Sonnet), a small task and then a larger one, in a repository with no tests and in one with Angular 10 whose dependencies are not installed, did the work right and showed where the routine did not hold:

- Nobody saw the test of a small task fail before the change, and the record said it had been seen: a change made by the shell (`sed -i … && node --test`) was not read as a change of code. The short path itself asked for the test and the change in one response.
- The small task left no command in the project's memory, because `prepare` is asked from L2 on, so the second task looked for them again.
- With no dependencies installed, the close said that types and lint were left to do, when nothing could run them there; and `prepare` ran the scripts and wrote them down as failing.
- "I need three things", in prose, was taken for a small task.

## Decision

1. **The short path keeps the order: the test and its run, which fails; then the change, the affected tests and the gate.** It is the same number of responses.
2. **A test nobody saw failing is said, not asked for again.** The close shows `✔ Pruebas (sin verla fallar antes)`, for a test written after the code and for one whose first run came after the change, whatever tool made it. From L2 on, a test written first and never seen failing is still something left to do.
3. **The memory is born with the commands the project declares,** each "to confirm", from its manifest and with nothing run. The first test of a project that had none leaves its command and itself as the model at the close. The first larger task still runs `prepare` once, which verifies and times them.
4. **What is not installed cannot fail.** With dependencies declared and none installed, `prepare` writes "not run here" and runs nothing, and the close gives that reason for the checks that could not run. A check that did run and failed is still a failure.
5. **An ask the user counted** ("necesito tres cosas") is routed as L2, as a list of three is.

## Alternatives considered

- **Owe the red proof at L1 as from L2 on.** A small task would be sent back to a clean copy for a change already seen working, which is what the short path took away.
- **Run `prepare` in the first small task.** A build of minutes for a change of a line.
- **Count the clauses of an ask in prose to set its level.** Long messages have many clauses about one thing; the number the user says is certain.

## Consequences

- A command "to confirm" may turn out wrong; the first task that runs it says so.
- A project of another ecosystem than Node's says "not installed" only through its own failing command, as before.
- Of 118 recorded tasks judged again with both versions, one changed: an L3 with a test written by a script and never seen failing.
- The same four sessions, repeated with this: the small task saw its test fail, the second found the commands in the memory, and what could not run said why.

Specs: `tests/prepare.test.mjs`, `tests/short-path.test.mjs`, `tests/truth.test.mjs`, `tests/real-use-2021b.test.mjs`.
