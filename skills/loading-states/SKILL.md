---
name: loading-states
description: "owner dept-frontend. Loading that matches the real view: \"skeleton\", \"parpadea\", \"salta al cargar\"."
---

# Loading states

> **Precondition.** Tool of `dept-frontend`. If that department skill is not loaded in this conversation, load it first and use its brief as the input. Skip only for L0 edits.

## Approach
A loading state is the real view with its data missing, not a second view. Most rework here comes from a copy that drifts from the screen it imitates, or from a screen that arrives in pieces. Decide the shape once, take it from the data's owner, and measure it.

## Rules
- **One view.** The placeholder lives in the real component: same container, same grid, same spacing. No overlay copy, no parallel template, no old engine left beside the new one. Replacing one means deleting it everywhere it was used.
- **Real shape.** Rows, text widths and optional blocks come from the server's hint, or from the last known shape. Never an invented count. With no shape known, reserve the container and show nothing false.
- **Only data waits.** Text, numbers, avatars and icons that depend on data get a bar. Labels, titles, inputs and buttons that are already known show as they are; a field is never painted as disabled because its value is on the way.
- **One arrival.** What belongs to one glance (a header and its brand, a thread and its messages) loads and reveals together. Two regions may arrive apart only when each keeps its own size.
- **Leaves with the data.** The exit starts when the data is there, never after a minimum time, and is a fade, not a cut. Respect reduced motion.
- **The same every time.** Entering, reloading and coming back draw the same thing.
- **Empty and error are not loading.** A known empty list shows its empty state at once; a failed request ends the placeholder.

## Steps
1. List the regions of the screen and, for each, its request, what depends on data and what does not.
2. Look at the finished screens of the project first: the one the user calls right is the contract. Same engine, same timing.
3. Write the test of the shape (rows, optional blocks, empty, error), then the view.
4. Measure in the browser, with the network slowed: the box of each placeholder against the box of its datum. Over 2 px of height, or any move of what is below, is a jump to fix.
5. Try: first entry, reload, back and forward, a deep link with an item open, few rows, many rows, no rows, a failed request.
6. Search for what the change left dead (old templates, styles, seeds) and remove what this task replaced.

## Output contract
The regions with their source of shape, the measures before and after, the cases tried, and what was removed.

## Learned notes
_Grows with use (waymark `references/learning.md`)._
