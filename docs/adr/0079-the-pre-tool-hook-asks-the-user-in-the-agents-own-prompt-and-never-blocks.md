# 0079 · The pre-tool hook asks the user in the agent's own prompt, and never blocks

**Status:** accepted (2.0.23). The user, 2026-12-29: "cuando digo bloquear es parar y solicitar, consultar, dar decisiones para que yo decida"; "nunca deben bloquear el trabajo si yo […] le da los permisos". Replaces the second point of ADR 0067's decision (what the pre-tool hook still stops).

## Context

ADR 0067 kept the pre-tool hook denying what needs a permission, with a text telling the agent to open a choice window. In two weeks of real use that denial fired 51 times, in 27 of 47 sessions: a sensitive path 18, another repository 17, no window yet 10, the eyes 5, a link to a `node_modules` 1. The user saw a red "hook error", the whole command was lost, and the agent often went another way without asking. The same related repository was asked again in every session although the answer was always yes: its line in `memory.md` said "(to confirm)" and nothing ever confirmed it.

Claude Code's `PreToolUse` can answer `ask`: the call waits and the user decides in the permission prompt. Its documentation does not say what happens in `bypassPermissions`, so it was tried on 2.1.355: the call does not run by itself there either.

## Decision

- An adapter that can ask says so (`asks`, with `out.ask`): Claude Code and Antigravity, whose documentation has it. There the hook answers `ask` with one sentence for the user: what is about to happen and how long a yes lasts. A yes runs that same call.
- What is asked: a sensitive path, a secret that would be saved in the memory, another repository, a push or a release, a pull request, the gh account, a migration written by hand, a move between layers, a link to a `node_modules`, a site the eyes were not allowed, and a script of the eyes that wipes the profile or types a password. The guard that cannot read a command asks too.
- The hook is not told the answer, so it keeps what it asked (`~/.waymark/.asked.json`, by the call's id) and reads the result from the transcript at the next call: any result that is not a refusal was a yes. A yes to a file or a site lasts the session (`Sensitive allow:` / `Eyes allow:` with its scope); a yes to a repository lasts for that project (`~/.waymark/.repo-ok.json`). A refusal keeps nothing, and the same call is asked again: it never slips through as "asked once".
- The user's own message gives the permission too, when a sentence names the file and says yes. Pasted text gives nothing, and a later "no" takes it back.
- What is no permission is not asked: a change with nothing decided yet, a question that became a change and a commit with no trailer are told to the agent as context, and the call runs.
- An agent without such a prompt (Codex reports `ask` as an error and lets the call run; Cursor accepts it and does not enforce it; the others do not document it) keeps the denial that says how to ask in the choice window: letting it through would read the secret.

## Alternatives considered

- Let everything through and record it: a key read or a push cannot be taken back.
- Keep the denial and shorten its text: the command is still lost and the user still sees an error for something they allow.

## Consequences

One click where there was an error, and no second question for the same thing. The advice about the trailer, which 2.0.22 computed and never delivered, now reaches the agent. In a run with nobody to answer (`claude -p`) an `ask` is a refusal. Specs: `tests/asks.test.mjs`; the conformance cases `gate.*` and `guard.*`.
