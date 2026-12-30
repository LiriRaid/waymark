# 0093 · No project names another project

**Status:** accepted (2.0.25). Amends ADR 0042, which let a real project be named. The user, 2026-12-30: no project of theirs is named in Waymark, in its files or its history, and the same holds for everyone who uses it.

## Context

ADR 0042 took the code, the prompts and the paths of real projects out of the repository and kept their names, as a proof of real use. The names were still in 9 ADRs, in 8 commit messages and in the changes of the commits that added or removed them. A client's name is the client's, and an agent that takes one project as the reference for another writes that name in a comment, a commit or a decision without being asked to.

## Decision

1. **A rule for every agent.** What was taken as reference is described ("se tomó como referencia un proyecto ya trabajado"), never named: no name, path or client in a file, a commit, a pull request or a document. The user's words can allow it. In the chat the agent says what it read.
2. **The names stay on the user's machine.** `lib/names.mjs` reads them from `~/.waymark/projects.md`, which fills itself, and from `~/.waymark/project-names.md`, one per line, for a client, a short name or a command. A list in the repository would name them.
3. **It is told twice and stops nothing.** When a file is written, once per file and session, because the words of a pre-tool hook reach the agent with the result of the call and at the commit it would be late; and at the commit or `gh pr create`, with each file and line and the message.
4. **Inside a project its own name is normal**, and so are the ones its memory lists as related and the other repository of the same product (`x-api` beside `x`).
5. **The history was rewritten.** Every branch and the tags of 2.0.16 to 2.0.24, with only those words changed: the same authors, dates and parents, and the same `skills/` folder in every tag, so each signed manifest is still valid. The tags were signed again.
6. **The records follow.** They are chained by hash and cite the old commit, so the note stays on it and is copied to the new one; the anchors and the log lines, which cite no commit, moved.

## Alternatives considered

- **Hold the commit, or ask in a window.** The user may have a reason, and a window with nobody in front stops the work.
- **Only the commit.** The agent would read it once the commit exists.
- **Chain the records again on the new commits.** The chain would no longer prove that nobody changed them.

## Consequences

- Every commit since 2026-10-04 has a new hash. A clone made before needs a `fetch` and a `reset --keep`, not a `pull`.
- GitHub keeps the old commits of the merged pull requests until its support removes them, and the npm versions 2.0.23 and 2.0.24 name their original commit.
- In the commits between two releases that changed `lib/paths.mjs`, the manifest does not match that file; no tag is one of them.
- A name of common words only (`landing`) is not in the index's list; the user adds it to theirs. A name inside an image or a binary file is not seen.

Specs: `tests/other-projects.test.mjs`.
