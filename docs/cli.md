# The `waymark` command

`@liriraid/waymark` installs Waymark for every agent of your user and keeps it up to date. It has no dependencies and needs Node.js 18 or newer.

```bash
npx @liriraid/waymark install          # once, without leaving anything else
npm install -g @liriraid/waymark       # leaves the `waymark` command at hand
```

| Command | What it does |
|---|---|
| `waymark install` | Finds your agents, shows the plan, asks, makes a backup and installs skills, hooks and rules in all of them |
| `waymark update` | Gets the latest published version and installs it over yours |
| `waymark doctor` | Checks the installed files, the signature, the hooks and what your project still needs |
| `waymark uninstall` | Takes out the hooks, the rules and the skills. Your memory stays |
| `waymark version` | The version of the program and the installed one |
| any other | Goes to the install as it is: `waymark tasks`, `waymark check`, `waymark cost`, `waymark evaluate --all`… |

| Option of `install` and `update` | |
|---|---|
| `--agents claude,codex` | Only those agents. With no option, all that are found |
| `--dry-run` | Shows the plan and writes nothing |
| `--yes` | Does not ask. Without a terminal to ask in, nothing is written unless you pass it |

It speaks Spanish or English, as your system does (`WAYMARK_LANG=en` chooses).

## What it touches, and what it does not

1. It compares its own files with the manifest and checks its signature. If they do not match, it installs nothing. With no `ssh-keygen` on the machine it says that the signature could not be checked.
2. It copies what is there to `~/.waymark-backups/<date>-cli/`.
3. It replaces each Waymark skill in `~/.agents/skills` whole. What your skills learned, the files you added and the skills you mapped are kept. A skill that is not Waymark's is not touched.
4. It registers the hooks and writes the marked block in each agent's instructions file. The rest of those files stays as it was.
5. It never touches your memory (`~/.waymark`), your projects' `.waymark/`, engram, your MCP servers or your sessions.

Open new sessions when it ends: one that was open still runs the old hooks. In Codex, open `/hooks` and trust Waymark's.

## When it stops

| It says | What to do |
|---|---|
| Another framework already governs your agents | Ask your agent to install Waymark with [INSTALL.md](../INSTALL.md) §1.1, where you choose who leads |
| `skill: <name>` failed | A folder is in use. Close the terminal or editor open in it and run it again; the old skill is still in place |
| No supported agent was found | Open your agent once, so its folder exists, or see the [adapters](../adapters) |

## The notice of a new version

Claude Code shows it to you, once per session, with the command to run. In the other agents the agent says it. Installs of 2.0.21 or older have no such notice: run `npx @liriraid/waymark@latest install` once.
