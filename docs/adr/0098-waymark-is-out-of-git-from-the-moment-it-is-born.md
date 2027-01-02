# 0098 · `.waymark/` is out of git from the moment it is born

**Status:** accepted (2.0.25). Amends ADR 0043, which kept every ignore line of Waymark out of the project's versioned files. The user, 2026-12-29.

## Context

In a new repository the agent writes `.waymark/memory.md` as its first step, and the ignore line went to `.git/info/exclude` only at the next prompt or at the end of the turn. In between, `git status` showed the folder, and a `git add .` of that same turn committed the project's memory and its records. The exclude is also of one clone: another person who uses Waymark in theirs starts without it.

## Decision

1. **Before the first file.** The pre-tool hook sees the call that is about to write in `.waymark/`, by an edit or by the shell, and puts the folder out of git before it runs. An agent whose hook runs after the call gets it right after that write.
2. **`.waymark/` goes to the project's `.gitignore`**, one line with its comment, at the end, in the file's own line endings; the file is made if there is none. And to `.git/info/exclude`, as before. With no git yet, the line waits for it.
3. **Once, when the folder is made.** A project that already had `.waymark/` is not touched, and a line the user takes out is not put back.
4. **Only `.waymark/`.** The agents' other local folders stay in the exclude.
5. **A `.waymark/` that is already versioned is left as it is**, and `check` says it with the command that takes it out.
6. `check` and `localize` no longer propose to move that line; they still move the others an old version wrote.

## Alternatives considered

- **Only the exclude, but earlier.** It solves the first turn and not the other clones.
- **Ask first.** One question more in every new project, for a line whose absence publishes the memory.

## Consequences

- The first task of a new project leaves `.gitignore` changed; the end of the turn does not count it as a change of the task.
- A script that writes `.waymark/` through a path built at run time is not seen before it runs: the exclude is written at the next call.

Specs: `tests/first-use.test.mjs`.
