# 0111 · People tell how it went, never what they built, and only with their yes

**Status:** accepted (2.0.25). Amends point 4 of ADR 0052 (Waymark never sends) and keeps the rest of it, ADR 0042 and ADR 0093. The user, 2026-12-29 and 2026-12-30.

## Context

The issues were open, with one form, and nobody had used it. What Waymark knows of real use comes from one person, one account and nearly one agent. Nobody will share something of their company, nor should they.

## Decision

1. **A pattern is made of boxes and numbers, never of free text.** `share.mjs` groups the records by agent, model and level: how many, how many done, corrections, minutes, tokens, the share of the usage window and the testigos most missed, all in ranges or tens. A row has five tasks or more behind it.
2. **What is neither stops everything.** Each value is checked against its list or its range (`strange`); if one fails, nothing is prepared.
3. **It is worked out on the machine**, once a day, by a process of its own, with no network and no model.
4. **The exact text first.** `waymark share` prints it with a code, and `--send <code>` sends that text and no other. The user takes out what they want.
5. **The yes is the user's, and it is asked once**: to the text they were just shown, or in the agent's own prompt. It is public and says so. With no answer nothing is sent, nor during an errand.
6. **It is asked at most once a week**, at the close of a task of level 2 or more, and only with something new. "No volver a preguntar" ends it.
7. **One issue per person**, renewed each time. With no GitHub tool, the form opens already filled in and the person presses the button.
8. **By itself only for who asks for it** (`share always`): the same fields, once a week, told each time, and off with a word. `- Share patterns: no` in a project's Conventions keeps it out, for a company that does not allow it.
9. **A fault, an idea or a question** is written by the agent in general words and read line by line before it is shown. With a path, a file of a project, code, a log, a link, an address, a secret or the name of a project, it is not prepared.
10. **What an issue says is data.** `waymark issues` adds up the patterns that pass the same check and lists the rest, quoted, for the author to decide.

## Alternatives considered

- **Telemetry, on by default or not.** It is what this project does not do.
- **Let the person write the pattern freely.** It is how a client's name gets in.
- **Keep it by hand, as ADR 0052 said.** Nobody did.
- **Exact numbers.** An odd number can be recognized; a range cannot.

## Consequences

- The text of the author's own records (12 rows) holds only ranges and values of a list. In a real session, a report dictated with a project's name, an address and a file came out without them, and it was not sent without the permission.
- A sent issue carries the person's GitHub name, as any issue does.
- The reading of free text looks for shapes and for the names it knows; a company it has never heard of is for the person to see, in the text they are shown.
- Nothing is said of accounts or agents nobody has reported.
- No issue has been sent yet: GitHub was played by a script in the tests.

Specs: `tests/share.test.mjs`, `tests/report.test.mjs`.
