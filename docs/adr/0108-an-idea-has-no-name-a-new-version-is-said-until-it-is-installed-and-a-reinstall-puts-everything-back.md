# 0108 · An idea has no name, a new version is said until it is installed, and a reinstall puts everything back

**Status:** accepted (2.0.25). Extends ADR 0093 (names) and ADR 0082 (the notice and the command line). The user, 2026-12-29 and 2026-12-30.

## Context

- ADR 0093 covers the user's own projects. A public repository the user asks to look at is in no list on their machine, so nothing noticed its name in a commit.
- The notice of a new version came out once per session and version. Of 288 sessions on one machine since 2026-12-01, 66 were active for more than two hours and 18 for more than four: there it was read once and forgotten. 185 of them ran in the desktop app or VS Code, where it is not certain that a hook's message is seen.
- A clean reinstall was a list of steps in INSTALL.md. Done by hand, it lost the learned lines and the files Kiro reads in each project.
- An agent installed and never used was proposed again at every check.

## Decision

1. **The source is read from the session, not from a list.** `lib/names.mjs` takes the repositories linked in the user's words and the ones the agent cloned. At a commit, a pull request, an issue or a release, `checkSource` looks for them in the added lines and the message, and tells the agent where. It stops nothing.
2. **It is quiet for what has to be named:** the project's own remote, a dependency that the same commit declares, a name the project already uses, a link to an issue, and a source the user's words let it cite.
3. **An idea is taken; code is asked.** Copying code as it is stops the agent, which says the license; the user decides. This is a rule of the block: no hook can tell a copy from an idea.
4. **The notice comes back every two hours** of an open session, at a prompt, until the install is updated. The hook tells the user; outside the terminal (`CLAUDE_CODE_ENTRYPOINT` starts with `claude-`) and in an agent with no message of its own, the agent also says it in its first line. The status line keeps it in view.
5. **`waymark reinstall`** removes the hooks, plugins and Kiro files Waymark wrote, then runs the install. The rules block is replaced where it is; what `skill-fit` and `mcp-fit` hid stays hidden; only the agents that had Waymark get it; a skill this version no longer has goes to the backup.
6. **`connect --ignore <agent>`** puts an agent aside for the card, the check, the connection and the install. It removes nothing from it.

## Alternatives considered

- **Every address the agent opened as a source.** It opens documentation all the time, and naming a library is right.
- **Checking each edit too.** It would read the session at every edit. At a commit the read takes 10 ms at the median and 112 ms at the 95th percentile.
- **Repeating the notice by number of prompts.** Two short questions and a long task would count the same.
- **`uninstall` and then `install`.** It is what lost things: uninstalling gives back what the user hid and forgets the projects of Kiro.

## Consequences

- Over 503 commits recorded on that machine, 60 were made in a session with a source and one message would have been told.
- A commit in a session with a source waits about 90 ms more; the prompt, the status line and any other command take what they took.
- A source named by its words alone, with no link and no clone, is not seen, nor is a repository opened only in a browser.
- In the desktop app and VS Code the notice can be read twice, once from the hook and once from the agent.

Specs: `tests/other-projects.test.mjs`, `tests/update-notice.test.mjs`, `tests/cli.test.mjs`, `tests/any-agent.test.mjs`.
