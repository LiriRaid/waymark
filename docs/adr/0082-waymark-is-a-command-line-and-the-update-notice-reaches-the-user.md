# 0082 · Waymark is a command line too, the update notice reaches the user, and a release is signed on main

**Status:** accepted (2.0.23). The user, 2026-12-29: "ya con CLI se instala globalmente y a nivel de usuario y ya se configura todo"; "debería salirme a mí […] la nueva actualización"; "los tags y firmas desde main". Replaces the update path of ADR 0066 and "no installer script".

## Context

Installing meant asking an agent to follow INSTALL.md. And on another machine no notice of a new version ever came: the code that says it (`lib/latest.mjs`) was born in 2.0.22, so an install of 2.0.21 or older cannot know; where it did exist it was a line for the agent, which could leave it out.

## Decision

- `@liriraid/waymark` on npm (`waymark` and `waymark-cli` belong to others): `install`, `update`, `doctor`, `uninstall`, and any other command passed on to the installed skills. No dependencies. It runs the scripts the skills already carry, in INSTALL.md's order, so there is one way to install and two ways to ask for it.
- One command leaves both things: from `npx` or `pnpm dlx`, `install` also installs the global command, with the same package manager and after the agents. A `postinstall` was tried instead and left out: npm runs it, pnpm 12 skips it without saying so, and nothing should change an agent's settings before the user sees the plan.
- Before writing, the package is checked against its signed manifest; a copy is made; each skill is replaced whole, keeping learned lines, files the user added and skills they mapped. Memory, engram, MCP servers and sessions are not touched. A framework that already governs an agent stops the install: who leads is asked by INSTALL.md §1.1.
- The notice is said by the hook to the user (`systemMessage`, Claude Code), once per session and version, at the start or at the next prompt when the version came out later. The cache is refreshed every two hours, not six. The `waymark` command says it too, after any command and on stderr.
- The version announced is the one npm serves, not the one in `main`: `main` names it from the merge on, before it is signed and published, and `update` would find nothing.
- The pull request to `main` is merged first; then, on `main`, the manifest is signed and the tag made. The tag publishes to npm after the gate, if the repository has its `NPM_TOKEN`.
- `verify --install` no longer calls another skill in the same folder a file that should not be there.

## Consequences

A machine with 2.0.21 or older has to be updated by hand once, with `npx @liriraid/waymark@latest install`. Between the merge and the signature `main` carries a manifest whose signature is the old one: the CLI does not see it (npm gets the signed one), and an install from the repository in those minutes is refused, as it should. Specs: `tests/cli.test.mjs`, `tests/update-notice.test.mjs`.
