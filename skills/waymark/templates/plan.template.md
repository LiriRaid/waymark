# The plan and the close of an L2 or L3

In the user's language. The plan is written once, in the task's work order (`.waymark/orders/<date>-T<n>.md`), and the hook shows it to the user: the text written between two calls may not reach them. The close goes in the chat, and the hook puts it in that same file with the decisions, the proofs and the commits. One thing a line. A part with nothing to say is left out, and what has not happened yet is not written.

## The plan, before the first change
```
# T<n> · <title of the parent task>

**Lo que se pide:** <the user's words>

**De qué va:** <one or two sentences>

**Objetivo:** <what is different for the user>

**No cambia:** <behavior and contracts to keep>

**Se cumple cuando:** <how the whole is checked>

**Riesgo:** <which, for whom | ninguno ← why>

**Tareas**
- [ ] **T<n>.1 · <title>**
  - Qué se hace: <…>
  - Dónde: <files>
  - Listo cuando: <what can be checked> · <actualizo | añado un caso | nueva>: <the test that shows it>
- [ ] **T<n>.2 · <title>** (después de T<n>.1)
  - …

**Encontrado**
- <what was observed, with its file:line: building does not explore it again>

**Documentación**
- <what is created, updated (page:line) or deleted | nada ← why>

**Decisiones**
- Decidí: <what> ← <why>
- Necesito que elijas: <question> · recomiendo <option>

**Lo que revisó el juez**
- **J1** · <a statement the review can check> → <the subtask it touches | plan corregido>
```
An L1: `# T<n> · <title>`, `**Objetivo:** <what is different for the user>`, `- Qué se hace:`, `- Dónde:`, `- Listo cuando:`, written with the change.
`Riesgo:` names what can go wrong and for whom («cambia la respuesta de la API que usa el front»), never «alto» or a size. With one, or with a decision that has several reasonable options, `judgement` before the code, and at most seven points J. With neither there is no judge and nothing is owed. A named risk that needs none → `Juicio: omitido (<why>)`.

## While building
A finished subtask, once its test passed, in the close (and in the order, if the work is left half done): `- [x] **T<n>.1 · <title>** — <proof>`. One that waits for the user: `(espera tu prueba)`. Added in the middle: the next free number, `(añadido, después de T<n>.k)`. Corrected: `(reabierta: <what>)`. Numbers never change.

## The close
The block's `## Cierre`, and between `Qué cambió` and `Evidencia` the same list, never another form; before it, when the ask had three things or more, `**Lo que pediste**` with a line each (`- ✔ 1 · <point> — <proof>`); `Juicio` and `Decisiones` before `Aprendido`:
```
**Tareas**
- [x] **T<n>.1 · <title>** — <proof>

**Juicio**
- ✔ **J1** · <point> — <evidence or file:line>
- ✘ **J2** · <point> — <file:line and what is missing>

**Decisiones**
- <what> ← <why>
```
