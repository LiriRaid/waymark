# Protocol · When stuck (three failed fixes)

Read at any level when a third failed fix of the same cause came back: the same check, or the same words of the user, after three different fixes. A failure with another message is another cause and counts from one; the same command run again with nothing changed is no fix.

After the first or the second, look at the real state before the next fix (step 1). After the third, guessing has started: stop, undo what did not help, and think again from the root:
1. **Observe, do not assume.** Get the real state: the rule that wins in the stylesheets, the actual runtime value, the full error and stack, the real request/response, the version installed. **The eyes** (`browser-verify`) look at a seen change by themselves; no browser is available or the screen cannot be reached → give the user one copy-paste check (e.g. `getComputedStyle(document.querySelector('.x')).transform` in DevTools) with the expected value before and after the fix, and mark the fix *no verificado* until they confirm.
2. **Re-read the source of truth.** Official docs for the exact API and version (`library-docs`), and the code that actually runs (not the file you think runs: check imports, overrides, themes, generated files).
3. **Hypotheses.** List 2–3 possible causes; test first the check that rules out the most of them with the least effort. One change at a time.
4. **Ask once, precisely.** Still unclear → one concrete question to the user (which element / screen / input, a screenshot of the inspector, the exact steps), not a list of guesses.
5. **Record it.** When solved, the Cierre's Aprendido holds symptom, root cause, fix and what did not work; the end-of-turn hook saves it to engram.
