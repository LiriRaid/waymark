# 0114 · A package is looked at before it is trusted, and nobody waits for it

**Status:** accepted (2.0.25). Follows ADR 0067 (hooks say, they do not block) and ADR 0103 (a hook does not wait for the network). The user, 2026-12-30.

## Context

An agent may add a package that does not exist, that imitates another, or that has known faults. There was one line of advice in `dept-security`; nothing checked it or kept it. In 300 sessions of one person there were 12 installs by name and 14 edits of a manifest: few, and each one stays for years.

## Decision

1. **What is looked at**: that it exists in its official registry, that its name does not imitate a known one, its license, its last version, its known faults, and whether it runs something when it is installed. npm, PyPI, RubyGems, crates.io, Packagist and Go.
2. **Only the name and the version go out**, to that registry and to OSV, once per package and version; it is remembered for a month. A package of the company's own registry is not asked about.
3. **No hook waits.** The first time, a process of its own looks while the work goes on, and the agent hears it at a next call. What needs no network is said at once: an imitation, or that the project already has something for the same work.
4. **A dangerous one is asked in the agent's own prompt**, with the alternative; the user decides, once per session. An agent with no prompt is told. In an errand that call is set aside and the work goes on.
5. **The record and the order keep each package**: version, why it was chosen and what was found, also of one added by a script, read from the manifest at the close.
6. **`waymark deps <name>`** answers before choosing, for whoever wants to wait a second.

## Alternatives considered

- **Wait for the answer in the hook.** It would tell about a fault before the install, always; the user asked for no waiting. The command gives it to the agent that asks first.
- **The audit of each package manager.** It needs the package installed, and does not see an imitation nor one that does not exist.
- **Use each manager to ask its registry.** A second for each start, and six ways of reading its answer; the registries answer the same in JSON.
- **Block.** Many packages with a known fault are used well.

## Consequences

- With one never seen before, the install may run before its faults are known. That gap is said ("sin comprobar"), and the procedures ask for `waymark deps` first.
- An imitation is read against a list of known names. One of a name not in the list is not seen; one many people use is not called an imitation.
- In real sessions the imitation was asked before it was installed and left out, the one that does not exist was told, and the one with known faults stayed because the user had asked for that version, with its faults in the record. The model saw the first two by itself as well.
- With no network, "sin comprobar", never good.
- `npx <package>` is not looked at: it runs something once and adds nothing.

Specs: `tests/deps.test.mjs`.
