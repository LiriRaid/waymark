# What Waymark asks you, and what it does not

Waymark stops your agent only for what is yours to allow, and a yes lets the work go on. Everything else the agent decides and tells you.

## Permissions: it stops and asks

| What the agent is about to do | How long your yes lasts |
|---|---|
| Read or change a secrets file (`.env`, keys, credentials) | what you choose: only this task, this session, always that file name, or no |
| Change another repository | that repository, for this project, for good |
| Open a site you did not name in your browser (asking it to go and look with ego is already a yes) | that site, this session |
| `git push`, `gh release`, open or merge a pull request (when your project's Conventions say it is yours) | that command |
| Change the active `gh` account | that command |
| Write a migration by hand where the project has its own command | that file |
| Move files between layers | that command |

A command that needs several permissions names them all in one question. If you say no, nothing is remembered.

**Three ways to say yes**

1. The button. For a secrets file Claude Code opens a window with how long the yes lasts, and runs the command after it. Everything else is asked in your agent's own permission prompt: Claude Code (also in bypass mode) and Antigravity.
2. In your message: "puedes leer el .env", "te doy permiso para usar las variables de entorno", "entra a app.midominio.com", "usa ego, abre un space aparte e investiga los flujos".
3. In writing, so it is not asked again: `Sensitive allow: .env.development` in `~/.waymark/preferences.md`.

The other agents do not document a hook that can ask, so there the question comes in the agent's choice window, or in the chat. The table of [what each agent enforces](../README.md#what-each-agent-enforces) says which is which.

## Decisions: the agent takes the one it recommends

It says each one in a line, and you refute what you do not want:

```
Decidí: paginar por cursor ← la tabla crece y el OFFSET ya tarda 900 ms
```

It asks you only when the action cannot be undone, leaves your machine, changes something you did not ask for, or no option is clearly better. For that last case `judgement` puts two agents to argue first, so what reaches you is one tested recommendation.

## Large tasks

A feature (L2) or a refactor (L3) starts with its plan: the task and its subtasks (`T2.1`, `T2.2`), each with its tests, and what was found, with its `file:line`. Before any code, one agent that did not write the plan looks for what breaks (two in an L3 or on a critical path) and leaves up to seven points to check, `J1`, `J2`…. At the end the Cierre answers each one, `J1 ✔ <evidence>` or `J1 ✘ <file:line>`. Say "sin juicio" to skip it. The plan of an L3 lives in `.waymark/plans/`, out of git, until the task is done, so another session or agent goes on from it. The plan also says what documentation is written, updated or deleted; a page that still names something the task removed is named at the end, with its line. Last come the commits by function, every changed file in one, made when you say so. If you remember something while it works, just write it: it joins the task as one more subtask and nothing stops.

Changed session? Ask "¿por dónde voy?" or "¿en qué quedamos?". The hook hands the agent the last work whole: what you asked, the plan with its tasks and subtasks, the decisions, the context and the next step, also when the task was left half done.

A small task (L1) has a one-line plan and no judge. What makes a task small is that it is clear and low risk, not how many files it touches.

Why it works this way: decision records [0079](adr/0079-the-pre-tool-hook-asks-the-user-in-the-agents-own-prompt-and-never-blocks.md), [0080](adr/0080-the-agent-takes-the-option-it-recommends-and-says-it-the-user-is-asked-what-is-theirs.md) and [0081](adr/0081-two-agents-argue-over-a-plan-when-no-option-is-clearly-better.md), [0086](adr/0086-the-level-comes-from-the-risk-and-the-plan-is-judged-before-it-is-built.md), [0092](adr/0092-each-task-leaves-its-documentation-true.md).
