# 0092 · Each task leaves its documentation true

**Status:** accepted (2.0.24). Extends ADR 0086. The user, 2026-12-29: "que por cada tarea en base a un plan documente, si es algo nuevo, actualice documentación si es algo que ya existe y solo hay que cambiar la info y eliminar o limpiar documentación que ya no existe".

## Context

Only an L3 owed something written, its ADR. The plan had no part for documentation and the protocol no step, so a file renamed in one task stayed in the README under its old name, and nobody was told. 738 commits of six repositories were read with the rule below: 135 took away a file or a name, and 25 of them left a living document that still named it.

## Decision

1. **The plan says it.** A part *Documentación*: what is created, what is updated, what is deleted, or `nada ← <why>`. In the chat at L2, in the file at L3.
2. **One procedure**, `dept-devex` → *Documentation of a task*: search what names the change, correct what is no longer true, delete what describes something gone, and open a new page only when none covers it.
3. **History is not documentation to update.** A released CHANGELOG entry and an accepted ADR are never edited or deleted; another ADR supersedes one. An ADR is for a large or structural decision (L3); the rest needs only its documentation.
4. **The testigo "Documentación"** (`documented`) records, never blocks. From the task's own diff it takes the files, exported names, options, variables and `package.json` scripts that are gone, and the exported functions whose arguments changed. A living document that still names one, and that the task did not touch, is said with its line. One line that says why not is an exception. With no such document it does not appear.
5. **It prefers silence to a false mark.** Editing a file does not make the README that names it false, so an edit alone says nothing. A name counts only when it is two words in one, written as code, and gone from all the code; an option, only beside the file it was read in. The history, what a tool generates, what git ignores and what is installed are not read.
6. **Its cost is bounded.** It reads the diff the secrets testigo already asked for. A task that only deletes files needs that diff read for it, one git process more; a document that seems stale needs two, to confirm it. At most 200 documents, 256 KB each and 2 MB in all.

## Alternatives considered

- **Mark every changed file a document names.** Most of those documents are still true; the mark would be ignored in a week.
- **Mark a new feature with no page.** Whether it deserves one is a judgement, and the plan asks it; a count of pages does not answer it.
- **Block the close.** The hooks record and suggest (ADR 0067).

## Consequences

- A name of a single common word (`Button`, `close`), an option in a page that does not name its file, and a page that is wrong in prose are not seen. The procedure covers them.
- A document in another repository is not read.

Specs: `tests/docs-per-task.test.mjs`.
