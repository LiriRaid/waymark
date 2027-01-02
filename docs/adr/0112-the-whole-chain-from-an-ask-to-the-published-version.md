# 0112 · The whole chain, from an ask to the published version, and signed with no step for the user

**Status:** accepted (2.0.25). Completes ADR 0001 (the chain) and amends ADR 0034 (with no key nothing was signed). The user, 2026-12-29.

## Context

The links existed apart: the record of a task, its commits, the pull requests, the tag, npm. Nobody could go from one end to the other without doing it by hand. And in the author's own log 0 of 715 anchors were signed: signing needed a key to be chosen, and nobody chose one.

## Decision

1. **`waymark trace`** goes from a task to its decisions, commits, pull requests, tag and version on npm, and back from any of them to the asks behind it. It reads the records and git: the task of a commit is its `Waymark-Task` trailer or its record, a pull request is the merge or squash that says its number, the release is the lowest version that holds the commit.
2. **What is not known is said**: with no tag, "sin publicar todavía"; when npm does not answer, "sin comprobar". Only the name of the package is asked outside; `--offline` asks nothing.
3. **A commit rewritten since is followed by its trailer**, and the one no branch holds is not shown.
4. **Each task is signed with no step.** With no key of the user's, the first close makes one for the records of this machine (`~/.waymark/keys/records.key`), trusted here for the namespace of the anchors and nothing else.
5. **The user's own key goes first** when there is one, and `Signing key: none` turns signing off. An attestation still asks for the user's key: this one cannot vouch for it.
6. **`verify` asks about the newest 30 signatures.** An anchor names the whole log up to it, and the chain checks the older ones. `--require-signed` asks about all.

## Alternatives considered

- **Ask the user for a key at the install.** It is the step nobody took.
- **Use the ssh key they already have.** It is theirs for something else, and it may ask for a passphrase in the middle of a close.
- **A key with a passphrase.** Nobody would be there to type it.
- **Ask GitHub for the pull requests.** It needs an account and a network for what git already says.

## Consequences

- A close takes about 40 ms more (75 → 116 ms to write the record), because of one call of `ssh-keygen`; the signature goes in the same write as the anchor.
- What the signature of the machine proves is less than the user's: that the log was written with this machine's key, not who was there. Whoever controls the user's files can sign with it. `verify` says "signed by this machine".
- In this repository, `trace v2.0.24` gives its five tasks with their commits, both pull requests and the date on npm in about 3 seconds.
- Only npm is asked for the published version; another registry shows the tag.

Specs: `tests/trace.test.mjs`, `tests/sign.test.mjs`.
