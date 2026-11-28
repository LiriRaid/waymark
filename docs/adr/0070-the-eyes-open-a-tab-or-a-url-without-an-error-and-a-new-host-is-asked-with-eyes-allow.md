# 0070 · The eyes open a tab or a URL without an error, and a new host is asked with `Eyes allow:`

**Status:** accepted (2.0.22, in the making). Amends ADR 0047 and ADR 0061. The user, 2026-11-23 and 2026-11-27 (decided in the window): "no debería bloquear si solo es abrir la pestaña, la sesión ya está iniciada … debe permitir abrir en un space aparte las pestañas donde se evaluará".

## Context

Asked to review "claude design", the eyes guard denied the ego script and asked for the URL, though the tab was already open with the user's session; the same happened with the ego space taking a tab already open. The guard read every URL in the script as a navigation, so a script that only matched an open tab by its URL (`url().includes("https://…")`) was refused like one that opened the host.

## Decision

- A URL a script uses to **find** a tab the user already has open (`includes`, `startsWith`, `endsWith`, `indexOf`, `match`, `test`, a comparison) is no navigation: `urlsOf` (`eyes.mjs`) leaves it out, so a tab already open passes by itself. The design link written in Conventions (ADR 0061) and the links of the request already passed and keep passing, in a space of their own.
- A host in none of them is **asked**, not refused: the pre-tool hook denies once with the question the agent must put in the choice window, whose text carries `Eyes allow: <host>` and whose options are exactly `Solo esta tarea · Esta sesión · Siempre este host · No` (`EYES_WINDOW`, `lib/grants.mjs`). The hook reads the answer from the transcript (never the agent's text), keeps it as an `Eyes allow:` line of `~/.waymark/preferences.md` (task and session ones end with their task or a day, "always" is the **exact host**, never a domain wildcard: an entry with `*` is ignored) and judges the call again.
- What stays refused whatever the answer: clearing the whole browser profile's cookies or cache, and typing a password.

## Alternatives considered

- Trust every host the user's browser is signed in to: Waymark cannot read the profile and a navigation to a host nobody named is exactly what the guard is for.
- Allow by domain: one "always" would open every subdomain; the exact host is what the user was asked.

## Consequences

The three cases of the real use (an open tab, the design link, a staging host) no longer end in a refusal the agent cannot answer. The deny that remains is a question to the user, as `Sensitive allow:` is. A script that builds its URL in a variable is judged as before. Specs: `tests/eyes-allow.test.mjs`.
