# The plan and the close of an L2 or L3

Both go in the chat, in the user's language; the hook keeps them in `.waymark/orders/<date>-T<n>.md` as the task goes on, so nobody writes that file. One thing a line. A part with nothing to say is left out, and what has not happened yet is not written.

## The plan, before the first change
```
## Plan propuesto · T<n> · <title of the parent task>
**Lo que se pide:** <the user's words>
**De qué va:** <one or two sentences>
**Objetivo:** <what is different for the user>
**No cambia:** <behavior and contracts to keep>
**Se cumple cuando:** <how the whole is checked>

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
At most seven points J. No judge needed → `Juicio: omitido (<why>)`.

## While building
A finished subtask, once its test passed: `- [x] **T<n>.1 · <title>** — <proof>`. One that waits for the user: `(espera tu prueba)`. Added in the middle: the next free number, `(añadido, después de T<n>.k)`. Corrected: `(reabierta: <what>)`. Numbers never change.

## The close
The block's `## Cierre`, and between `Qué cambió` and `Evidencia` the same list, never another form; `Juicio` and `Decisiones` before `Aprendido`:
```
**Tareas**
- [x] **T<n>.1 · <title>** — <proof>

**Juicio**
- ✔ **J1** · <point> — <evidence or file:line>
- ✘ **J2** · <point> — <file:line and what is missing>

**Decisiones**
- <what> ← <why>
```
