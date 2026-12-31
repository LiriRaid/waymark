# The delivery of an errand

For the user who was not there (`docs/adr/0110`). In their language, in their words, one thing a bullet. Complete: nothing that was done is missing, however long it is. Written as the work goes on, one subtask at a time, in `.waymark/orders/<date>-T<n>-entrega.md`; it is local. The hook adds the time and the use at the close. A part with nothing in it says so ("nada").

```
# Entrega · T<n> · <title>
Pedido: <their words> · <agent and model>

## Lo que pediste, punto por punto
- [x] <point> — <what was done, where, how it was checked>
- [ ] <point> — <why not, and what is missing>

## Todo lo que cambió
- **T<n>.1 · <title>**: antes <…>; ahora <…> · <files and lines>

## Decisiones que tomé por ti
- <the options> → <the one taken> ← <why> · <what the judgement said, or why there was none> · <how to change it> [· "por confirmar"]

## Pruebas
- <what was run and its result; also what failed and how it was fixed>

## Cómo verificarlo tú
1. <what to open, what to press and what they should see>

## Te espera
- <what needs their permission or their answer> · recomiendo <…> · listo para: <the exact command or step>

## Riesgos y lo que no pude comprobar
- <…>
```
