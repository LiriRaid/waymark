# What Waymark asks you, and what it does not

Waymark stops your agent only for what is yours to allow, and a yes lets the work go on. Everything else the agent decides and tells you.

## Permissions: it stops and asks

| What the agent is about to do | How long your yes lasts |
|---|---|
| Read or change a secrets file (`.env`, keys, credentials) | that file, this session |
| Change another repository | that repository, for this project, for good |
| Open a new site in your browser | that site, this session |
| `git push`, `gh release`, open or merge a pull request (when your project's Conventions say it is yours) | that command |
| Change the active `gh` account | that command |
| Write a migration by hand where the project has its own command | that file |
| Move files between layers | that command |

A command that needs several permissions names them all in one question. If you say no, nothing is remembered.

**Three ways to say yes**

1. The button, in your agent's own permission prompt: Claude Code (also in bypass mode) and Antigravity. The same command goes on.
2. In your message: "puedes leer el .env", "te doy permiso para usar las variables de entorno".
3. In writing, so it is not asked again: `Sensitive allow: .env.development` in `~/.waymark/preferences.md`.

The other agents do not document a hook that can ask, so there the question comes in the agent's choice window, or in the chat. The table of [what each agent enforces](../README.md#what-each-agent-enforces) says which is which.

## Decisions: the agent takes the one it recommends

It says each one in a line, and you refute what you do not want:

```
Decidí: paginar por cursor ← la tabla crece y el OFFSET ya tarda 900 ms
```

It asks you only when the action cannot be undone, leaves your machine, changes something you did not ask for, or no option is clearly better. For that last case, and for the plan of a large task, `judgement` puts two agents to argue first, so what reaches you is one tested recommendation.

## Large tasks

A feature (L2) or a refactor (L3) starts with its plan: the task and its subtasks (`T2.1`, `T2.2`), each with its tests. Then come the decisions of the plan, and last the commits by function, made when you say so.

Why it works this way: decision records [0079](adr/0079-the-pre-tool-hook-asks-the-user-in-the-agents-own-prompt-and-never-blocks.md), [0080](adr/0080-the-agent-takes-the-option-it-recommends-and-says-it-the-user-is-asked-what-is-theirs.md) and [0081](adr/0081-two-agents-argue-over-a-plan-when-no-option-is-clearly-better.md).
