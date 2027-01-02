# 0116 · The pasted image is seen before it is sent

**Status:** accepted (2.0.25). Extends ADR 0100 (what a work order keeps). The user, 2026-12-30 and 2027-01-01: see in the terminal the image that was pasted, and finish it in this version.

## Context

A pasted image is `[Image #1]` in the terminal: nothing says whether it was the right one. Claude Code draws images only in a few terminals, and Windows Terminal is not one of them. Measured on it: it answers that it takes Sixel, and not the protocol Claude Code uses. A plugin of Claude Code can draw a row above the prompt and knows when the text changes, but is handed the image only when the message is sent.

## Decision

1. **The image is read from the clipboard when its mark appears,** by one process of its own for each image, so typing does not wait. It holds the image while it waits in the prompt, and blocks of colour are seen first.
2. **The same process draws the image itself over the blocks,** writing to the same terminal. Claude Code does not know about it, so the cells below are left blank: blocks there again mean that the terminal was written over, and the image is drawn once more. It follows a new size, a longer message and a menu that opens, and ends when the mark goes.
3. **The size is worked out at each drawing** from the room there is, so the label always fits. With no room there is no image.
4. **It is optional.** `waymark thumbnail on` copies it to Claude Code's skills folder and `off` takes it out; an update renews it only where it is on, and an uninstall removes it.
5. **Nothing of it is kept or sent.** The image lives in memory until its mark goes. On disk there is only the compiled painter, in `~/.waymark/cache`, so the next image starts at once.
6. **An image sent in a task is kept beside its work order,** for the session or agent that takes the task up: on this machine, eight per task, for a month, and never in the copy for the project.

## Alternatives considered

- **Blocks only.** Anybody can tell one screenshot from another, but not read it: the user saw it and asked for the image.
- **Draw it once.** The first version: a change of size left the blocks for good.
- **A process to read and another to draw, started again at each size.** The second version: it took seconds.
- **Ask for another terminal.** Theirs already draws images.

## Consequences

- Only Claude Code, and only on Windows. In another terminal of Windows the blocks stay.
- It depends on how Claude Code and Windows Terminal draw today; if that changes, the blocks are what is left.
- While an image waits there is one more process, which looks at the screen ten times a second.
- Measured with a screenshot of 1920 × 1152: the image is seen in about 0.65 s, and in 1.2 s the first time of all.

Specs: `tests/thumbnail.test.mjs`.
