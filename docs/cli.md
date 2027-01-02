# The `waymark` command

`@liriraid/waymark` installs Waymark for every agent of your user and keeps it up to date. It has no dependencies and needs Node.js 18 or newer.

One command leaves both things done, the `waymark` command at hand and every agent configured:

```bash
pnpm dlx @liriraid/waymark install     # with pnpm
npx @liriraid/waymark install          # with npm
```

You can also do it in two steps: `pnpm add -g @liriraid/waymark` (or `npm install -g @liriraid/waymark`) and then `waymark`. The global install alone does not configure your agents: pnpm skips, without a word, whatever a package wants to run at install time, and Waymark shows you its plan before it touches anything.

| Command | What it does |
|---|---|
| `waymark install` | Finds your agents, shows the plan, asks, makes a backup and installs skills, hooks and rules in all of them. From `pnpm dlx` or `npx` it also leaves the global command |
| `waymark update` | Does it all: gets the latest published version, cleans what yours left and installs the new one in every agent, the global command included. Your rules, learned lines, memory and sessions stay as they were |
| `waymark reinstall` | The same clean install of the version you already have, when something is damaged. Your rules, learned lines, hidden skills and Kiro projects stay as they were |
| `waymark doctor` | Tells you, in plain words, how the install and this project are: files, signature, hooks, open tasks, advice. It only looks. `--full` adds the detail your agent reads |
| `waymark resume` | Where the work of this project stands: the exact point of a task that was cut (file, line, what is half done), the last ask, its plan with tasks and subtasks, the decisions, the context and the next step |
| `waymark orders` | The work orders with something left. `share "<task ID>"` shows the clean copy of one for your project, `--write` writes it |
| `waymark trace <T5, commit, #12, v1.2.0>` | From a task to its decisions, commits, pull requests, tag and version on npm, and back to the asks behind any of them. `--offline` asks nothing outside |
| `waymark recall <T5>` | What taking a task back would do; nothing changes. `--apply --reason "<why>"` takes it out of the files, `--with T6` another one too, `--fix` when something is built on it; then `--commit`, or `--undo` |
| `waymark deps <package>[@<version>]` | Whether a package exists, imitates another, its known faults, license and age. `--eco PyPI` for another registry; with no name, the ones your tasks added |
| `waymark share` | The exact text of how the work went, in ranges, to tell Waymark; it is sent only with the code it prints. `bug`, `idea` or `question` with `--text <file>` for something of your own; `--without model` (or `system`, `plan`…) takes a part out; `never`, `later`, `always`, `off`, `status` |
| `waymark errand` | Whether the open session is working while you are away. `on` and `off` start and end it; your agent runs them when your words need it |
| `waymark prepare` | Once per project: finds its typecheck, lint, tests and build, runs each and writes in its memory what works, how long it takes and what already fails. `--no-run` only writes them |
| `waymark affected [<file>…]` | The tests of what changed and of what uses it, and whether the whole suite is due |
| `waymark look <local page> --select "<css>"` | What an element of your local app measures, in the Chrome, Edge or Chromium you have. `--timeout <ms>` is how long it waits for the page, once the browser is open (30000) |
| `waymark thumbnail on` | The image you paste in Claude Code, drawn above the prompt before you send it. Only on Windows (Windows Terminal). `off` takes it out; with nothing, says which |
| `waymark uninstall` | Takes out the hooks, the rules and the skills. Your memory stays |
| `waymark version` | The version of the program and the installed one |
| any other | Goes to the install as it is: `waymark tasks`, `waymark check`, `waymark cost`, `waymark evaluate --all`… |

| Option of `install` and `update` | |
|---|---|
| `--agents claude,codex` | Only those agents. With no option, all that are found |
| `--no-global` | Does not install the global command |
| `--dry-run` | Shows the plan and writes nothing |
| `--yes` | Does not ask. Without a terminal to ask in, nothing is written unless you pass it |

It speaks Spanish or English, as your system does (`WAYMARK_LANG=en` chooses).

## On each system

The commands, the hooks and the records are the same on Windows, macOS and Linux, and the CI proves the three. What changes:

| | Windows | macOS | Ubuntu and other Linux | Ubuntu inside Windows (WSL) |
|---|---|---|---|---|
| Where the agent's hooks find Node | the `PATH` | the `PATH`; an app opened from the Dock takes it from your shell's profile | the `PATH` | the `PATH` of Ubuntu: install Node there, Windows's is another one |
| Node kept for the hooks when the active one is old | nvm-windows, or the one that installed Waymark | nvm, or Homebrew's | nvm, or Homebrew's | as in Linux |
| `waymark look` | Chrome, Edge or Chromium | the ones in `Applications` | Chrome, Edge or Chromium, the snap too | the ones of Ubuntu |
| The image pasted in Claude Code | `waymark thumbnail on`: the image in Windows Terminal, blocks of colour in others | Claude Code's own, in the terminals that draw images | Claude Code's own, in the terminals that draw images: seen in Kitty | as in Linux |
| `ssh-keygen`, which checks the signature | comes with Windows and with Git | comes with macOS | the package `openssh-client` | as in Linux |

Waymark installed in Windows and in its Ubuntu are two installs, each with its own memory of the user.

## What it touches, and what it does not

1. It compares its own files with the manifest and checks its signature. If they do not match, it installs nothing. With no `ssh-keygen` on the machine it says that the signature could not be checked.
2. It copies what is there to `~/.waymark-backups/<date>-cli/`.
3. It replaces each Waymark skill in `~/.agents/skills` whole. What your skills learned, the files you added and the skills you mapped are kept. A skill that is not Waymark's is not touched.
4. It registers the hooks and writes the marked block in each agent's instructions file, and refreshes the ones it had written in your Kiro projects. The rest of those files stays as it was.
5. It never touches your memory (`~/.waymark`), your projects' `.waymark/`, engram, your MCP servers or your sessions.

Open new sessions when it ends: one that was open still runs the old hooks. In Codex, open `/hooks` and trust Waymark's.

## When it stops

| It says | What to do |
|---|---|
| Another framework already governs your agents | Ask your agent to install Waymark with [INSTALL.md](../INSTALL.md) §1.1, where you choose who leads |
| `skill: <name>` failed | A folder is in use. Close the terminal or editor open in it and run it again; the old skill is still in place |
| The global command could not be installed | Your agents are configured. Run the command it shows; with pnpm, `pnpm setup` once if it has no global folder |
| No supported agent was found | Open your agent once, so its folder exists, or see the [adapters](../adapters) |

## The notice of a new version

| Where | How you hear it |
|---|---|
| Claude Code | The hook shows it, once per session, at the start or at your next message |
| The terminal | After any `waymark` command, while you are behind |
| The other agents with Waymark's hooks | The agent says it in its first reply |

It reads the version npm serves, so it is announced only when it can be installed, and it looks at most every two hours. Nothing about you or your project is sent. `WAYMARK_NO_REFRESH=1` stops it from looking.

Installs of 2.0.21 or older have no such notice: run the install command once by hand.
