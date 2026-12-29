# 0085 · The eyes use the browser the user has, and doctor speaks to the person

**Status:** accepted (2.0.24). The user, 2026-12-29: "si otro usuario que lo use no tiene ego […] le funcione correctamente". Extends ADR 0047.

## Context

The eyes were due only with ego or a Playwright the project declares. With neither, the testigo went off, even in the Claude desktop app, which has a browser of its own. And `waymark doctor` printed the text `check` writes for the agent, in English, after 15 silent seconds.

## Decision

- The provider is the first the user has: ego → the agent's own browser (the desktop app, or a browser tool listed or called in the session) → the project's Playwright → the Chrome, Edge or Chromium of the machine.
- For the last one, `W look <local page> --select "<css>"`: it drives that browser through its DevTools protocol, prints what each element measures, clicks if asked and saves a capture. No dependency, a temporary profile, only the local host. It needs Node 22 (its WebSocket) and cannot see a page behind a login.
- When they are due did not change: a seen change, and the user asked for the screen.
- `waymark doctor` writes one plain sentence and one command per item, in the system's language, and says it changed nothing; `--full` adds the agent's text. It is also `W doctor`. The hooks are probed four at a time and the reading of 30 days of sessions is kept a day.
- `waymark install` and `update` refresh the rules and hooks Waymark had written in each Kiro project.

## Consequences

`doctor` went from about 15 s to 3 s on this machine (11 s the first time in a day). Specs: `tests/look.test.mjs`, `tests/doctor.test.mjs`, `tests/cli.test.mjs`.
