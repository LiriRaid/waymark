# 0077 · The Stop's notice stays in the record where an agent has no documented field to show it

**Status:** accepted (2.0.22, in the making).

## Context

Waymark's Stop hook no longer blocks (ADR 0067): what it would have said is a notice. Cursor's `stop` documents one output, `followup_message`, which Cursor sends as the next prompt, in effect a block (https://cursor.com/docs/hooks). Copilot CLI documents `additionalContext` for `sessionStart`, `postToolUse` and similar events, and nothing that shows text to the user when a turn ends (https://docs.github.com/en/copilot/reference/hooks-reference).

## Decision

No field is invented or repurposed: `notice` stays empty in `agents/cursor.mjs` and `agents/copilot.mjs`. What the Stop would say stays in the record (`W tasks`, `.waymark/tasks.md`, `W testigos`) and the next session's card carries the last close. `adapters/cursor.md` and `adapters/copilot.md` say so.

## Consequences

Spec: `tests/stop-notice-adapters.test.mjs`. If either agent documents a display field, the adapter is the only file to change.
