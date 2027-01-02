# 0117 · The same on Windows, macOS and Ubuntu

**Status:** accepted (2.0.25). Extends ADR 0094 (the passes of the CI), ADR 0040 (which Node runs a hook), ADR 0085 (the machine's browser) and ADR 0034 (signatures). The user, 2027-01-01: Waymark works on the three systems.

## Context

Waymark was written on Windows and its suite also ran on Ubuntu, in a CI with no terminal and nothing installed the way people install it. macOS had never run it. Read for what each system does its own way, and run on an Ubuntu 24.04 with a terminal, it had six faults that no test saw.

## Decision

1. **What depends on the system is asked as that system.** A rule takes the system, the variables and the home folder as data, so its test for macOS runs on any machine (`tests/systems.test.mjs`).
2. **A Node from Homebrew is kept by its link in `opt`.** An upgrade deletes the folder of the version, and the hooks were left with none. With nothing kept, Homebrew's own is tried after nvm's.
3. **The runtimes of Homebrew and python.org count** as those of any version manager when an old project needs another one.
4. **macOS's temp folders are scratch by both their names:** `/tmp` and `/private/tmp`, `/var/folders` and `/private/var/folders`. A project reached through a link is one project: its files are compared by what they are, not by how they are written.
5. **A key with a passphrase never takes the terminal.** On macOS and Linux `ssh-keygen` asks in the user's terminal whatever its input is: it held the keyboard for ten seconds at each close. The hook gives it a session with no terminal, and the signature waits for `waymark sign --pending`, as it always said.
6. **Ubuntu's Chromium gets its profile where it can write.** It is a snap with a `/tmp` of its own, so a look with it never started.
7. **The CI proves the three systems.** `main` and a release run the three passes on Ubuntu, Windows and macOS, beside each other; develop and a pull request, the three on Ubuntu and one on each of the others.
8. **Each system installs the package once** (`scripts/install-proof.mjs`): packed, installed on an empty home whose path has spaces, its manifest signed and checked with that system's `ssh-keygen`, a hook started as the agent starts it, and the uninstall. It touches nothing of the machine, so anybody can run it.

## Alternatives considered

- **Register the hooks with the full path of Node.** It would also work where an app has a short PATH, but the path changes with each version and would be one more thing to repair in every agent.
- **Trust the CI for what is left.** It has no terminal, no Homebrew links that move and no snap: what failed here passed there.
- **The three passes on macOS for every pull request.** GitHub lends few macOS machines at once to a free account: the pull request would wait for them.

## Consequences

- The agent still has to find `node` on its PATH to start a hook; `waymark doctor` says when a hook does not answer.
- Homebrew, python.org and the snap are checked with folders made for the test, not with the programs themselves.

Specs: `tests/systems.test.mjs`, `tests/gate.test.mjs`.
