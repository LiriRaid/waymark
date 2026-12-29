# 0087 · The user's words are the permission to go and look, and the look goes to the end

**Status:** accepted (2.0.24). Amends ADR 0070. The user, 2026-12-29: "que el hook no bloquee cuando se pide que use ego con su skill y abra un space aparte para ir a investigar […] navegar sin interrupción"; "que navegue de pe a pa, hasta lo más profundo […] y dar una auditoría completa".

## Context

A full link in the message opened by itself, and any other site was asked with `Eyes allow:`. So an ask such as "go and see the tab of that site and open it in a space apart" was stopped for a URL, an address typed in the choice window was not read as an answer, and the agent looked at a first screen, stopped at the first page that did not load, and handed over half.

A real walk of 2.0.23 was measured: 18 rounds, 17 with a single action, 17 with a fixed pause, none waiting for a condition, 15 captures read one by one. In another session the agent stopped to ask whether it could make its closed space again.

## Decision

- **A site the user named opens**: its address, with or without `https://`; its own name beside a word that asks to look; an address typed in the choice window, or named in a question they accepted.
- **An ask to go and look opens what the walk needs**: the tool (ego, the browser, a space of its own) and the going (navigate, investigate, flows, use cases, a tab) in one message. It lasts the task. "Use ego to check the modal" is no such ask.
- It is read from the user's messages and answers only: never the agent's text, a page or a pasted text. A site the user says not to open is asked, whatever else they said.
- A typed password and a clear of the profile are asked as before.
- **The prompt hook tells the agent once**, and `browser-verify` has a mode `explore`: a map first, each row to its end or with its reason, few rounds that wait for a condition and not for a time, going on after a page that gets stuck, and one complete audit with its coverage.

- **Many steps in one round.** `browser-verify/scripts/walk.mjs` runs a list of steps in ego, waits until two captures are alike, keeps one per step and goes on after a failure. `tour`, in the same file, takes no steps: it visits every link and tab of the site by itself, one record of each kind, never what deletes, sends or signs out, and goes on from where its limit left it. Both print the text of each screen, so a capture is opened only for what must be seen. At the third round in a row with one action the pre-tool hook says how to use it, once; the record keeps how many such rounds there were.

## Alternatives considered

- **Open every site always.** A page the agent reads could then send it anywhere without the user having asked for a walk.
- **A testigo for the coverage.** A walk is often a question with no close to judge; the coverage goes in the answer, where the user reads it.

## Consequences

During a walk the agent can open sites the user did not list one by one. The mode asks to look only, but the hook does not read what a script clicks. `walk` and `tour` were tried in ego on small local pages (a frame; five screens and tabs in one call). `tour` does not find what only a button opens; how much faster or deeper real walks are was not measured. Specs: `tests/eyes-allow.test.mjs`.
