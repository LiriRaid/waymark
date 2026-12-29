# browser-verify · mode: explore

Loaded on demand from `../SKILL.md` → *Modes*. The user asks to go and look: investigate flows or use cases, visit a site or a tab, audit an app.

- **The ask is the permission** (`docs/adr/0087`). Do not ask for a URL that can be found: the links and names in the request, a tab already open, the `eyes` row and *Conventions* of `memory.md`, the dev server. Ask once, only when nothing says which app it is. The hook still asks for a site the user did not name when they asked for no exploring.
- **ego first:** read `ego-browser skill`, then one task space of its own for the whole job, named after it. Never the user's own tabs, except the one they name. A space that was closed is made again under the same name, with no question.
- **1. The map, by itself.** `tour` visits every link and tab of the site in one call, captures each and prints its text; it never presses what deletes, sends or signs out. At its limit it says what is left: the same call goes on. Its list is the coverage; add what only a button or a dialog opens.
  ```js
  const { walk, tour } = await import('file:///<skills-dir>/browser-verify/scripts/walk.mjs');
  await tour(page, { dir: '<absolute folder>' });
  ```
- **2. Walk each row to its end,** not to its first screen: open it, follow its steps, open its details and dialogs, and see its empty, error and loading states where they can be reached. Look and navigate only: nothing is sent, paid, deleted or saved unless the user asked for it.
- **3. Few rounds, none idle.** Measured in a real walk: 17 of 18 rounds did one click and one fixed pause, and each cost two responses. With ego, `walk` does many steps in one round: it acts, waits until the screen is still, captures, prints the text that is new, and goes on when a step fails.
  ```js
  await walk(page, [{ name: 'Turnos', click: 'text=Turnos' }, { name: 'Guardar', click: "loc=role:button[name='Guardar']", until: 'text=Guardado' }], { dir: '<absolute folder>' });
  ```
  `until` for what arrives late from a server. Targets by text or role also work inside a frame (a design canvas); a point `at: [x, y]` only where nothing has a name. The printed text answers most of it: open a capture only for what must be seen, all in one response.
- **4. Stuck is not the end.** An error or a time limit: see where the page is, in the same space; reload once; try another way in; then mark the row with its reason and go on with the next. After a cut, take the same space up by its name and go on from the first row not visited. Only a sign-in stops it, and the user is told which tab.
- **5. Finished means the whole list:** each row visited or with why not. Do not hand over half and wait to be asked again.
- **Output**, in the user's language:
```
Recorrido: <visited> de <total>
| # | Flujo o pantalla | Qué hace, paso a paso | Hallazgo (captura o archivo) | Visto |
Hallazgos: <by severity: what happens, where, how to repeat it>
No alcanzado: <row ← reason> | nada
```
- **Never:** a password typed, the profile cleared, a flow described from its code as if it had been seen.
