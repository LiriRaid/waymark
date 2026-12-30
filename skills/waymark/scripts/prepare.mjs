// Waymark · `waymark.mjs prepare` (docs/adr/0096): the card of a project, made once and kept in memory.md → Quality gates, so no task finds its commands out again. It takes the
// typecheck, lint, tests and build the project's own version declares, runs each once with the runtime it needs, and writes the command, the date and the time it takes; what
// already fails before any task; a test that passes, as the model of how one is written here; and `none (<why>)` for what the project does not have. A row somebody wrote stays.
//   node waymark.mjs prepare [--no-run] [--again]      --no-run writes the commands without running them; --again looks at every row Waymark wrote, not only the empty ones
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { detectEcosystems } from './stack-new.mjs';
import { stackOf, rowProblem, relatedCommand } from './stack.mjs';
import { fillRuntime, runtimeCells, runtimeDir, runtimeEnv } from './runtime.mjs';
import { runGate, onPath } from './testigos.mjs';
import { projectHome } from './provenance.mjs';
import { TEST_FILE, importGraph } from './lib/affected.mjs';
import { gateTable, prepareState, stamp } from './lib/card.mjs';
import { failedFiles } from './stop-hook.mjs';
export { gateTable, prepareState };

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const LIMIT_MS = 10 * 60000; // one command: a build of a legacy stack takes minutes
const day = () => new Date().toLocaleDateString('sv');

// A test script that stays watching ends by itself here: Vitest, Karma and Jest as their own runners say it.
function once(cmd, root) {
  if (!cmd) return cmd;
  let pkg = {};
  try { pkg = JSON.parse(read(path.join(root, 'package.json'))); } catch {}
  const s = stackOf(root), script = String(pkg.scripts?.test || ''), has = (d) => !!({ ...pkg.dependencies, ...pkg.devDependencies })[d];
  if (/^vitest(?:\s+--?\w|\s*$)/.test(script) && !/\brun\b/.test(script)) return `${s?.exec || 'npx'} vitest run`;
  if (/\bng test\b/.test(script) && !/--watch[= ]false/.test(script)) return `${s?.exec || 'npx'} ng test --watch=false${has('karma') ? ' --browsers=ChromeHeadless' : ''}`;
  if (/react-scripts test/.test(script) && !/--watchAll/.test(script)) return `${s?.exec || 'npx'} react-scripts test --watchAll=false`;
  if (/^jest\b.*--watch/.test(script)) return `${s?.exec || 'npx'} jest`;
  return cmd;
}

// The program of a command is not on this machine nor in the project: the shell says it in the language of the system, so it is looked up. A package script is looked up by what it runs.
function notHere(cmd, root, env) {
  let [prog, ...rest] = String(cmd).trim().split(/\s+/);
  if (/^(?:npm|pnpm|yarn|bun)$/.test(prog)) { let s = {}; try { s = JSON.parse(read(path.join(root, 'package.json'))).scripts || {}; } catch {} prog = String(s[rest.find((x) => x !== 'run' && !x.startsWith('-'))] || '').trim().split(/\s+/)[0]; }
  if (!/^[A-Za-z][\w.+-]*$/.test(prog || '') || /^(?:cd|echo|set|export|true|exit|node|npx)$/.test(prog)) return false;
  return ![prog, `${prog}.cmd`].some((x) => fs.existsSync(path.join(root, 'node_modules', '.bin', x))) && !onPath(prog, env);
}

// What the project declares → { 'typecheck': command | 'none (<why>)', … }.
function declared(root, tests) {
  const eco = detectEcosystems(root)[0], gates = eco?.gates(root) || {}, none = (g) => `none (no ${g} is configured in this project)`;
  const cell = (g, name) => (!gates[g] ? none(name) : gates[g][0] === 'none' ? `none (${gates[g][1] || 'the project has none'})` : gates[g][0]);
  const related = relatedCommand(root);
  return { typecheck: cell('typecheck', 'typecheck'), 'lint (changed files)': cell('lint', 'linter'), ...(related ? { 'test (related)': related } : {}), 'test (full)': !tests.length ? 'none (no test file in this project)' : gates.test ? once(cell('test', 'test command'), root) : tests.every((f) => /\.[cm]?js$/.test(f)) ? 'node --test' : '', build: cell('build', 'build') };
}

// → { lines: what was found, one per row, for the person }
export function prepare(root, { run = true, again = false, log = () => {} } = {}) {
  const home = projectHome(root), lines = [], say = (l) => { lines.push(l); log(l); };
  if (!fs.existsSync(home.memory)) return { lines: ['prepare: this project has no .waymark/memory.md yet (the agent creates it: project-detection.md → Minimal bootstrap)'] };
  try { fillRuntime(home.memory, home.root); } catch {}
  root = home.root;
  const was = gateTable(read(home.memory)), dirs = runtimeCells(read(home.memory)).map(runtimeDir).filter(Boolean), env = dirs.length ? { ...runtimeEnv(dirs), CI: 'true' } : { ...process.env, CI: 'true' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8', timeout: 20000, maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ''; };
  const tests = importGraph(root).files.filter((f) => TEST_FILE.test(f)), dirty = !!git('status', '--porcelain', '--untracked-files=no').trim(), rows = new Map(), changed = !!was.get('prepared')?.cmd && prepareState(root) === 'stale';
  let failing = null;
  for (const [gate, cmd] of Object.entries(declared(root, tests))) {
    const had = was.get(gate), mine = !had?.cmd || rowProblem(had.cmd, root) || ((again || changed) && /^\d{4}-\d\d-\d\d · \d+ s|^to confirm|fails at HEAD|changes pending|not run here/.test(had.verified)) || ((again || changed) && /^none \(no /.test(had.cmd));
    if (!cmd) { say(`${gate}: there are tests and nothing says how to run them; write the command in its row`); continue; }
    if (!mine) { say(`${gate}: ${had.cmd} (kept)`); continue; }
    if (/^none\b/.test(cmd) || !run || /<files?>/.test(cmd)) { rows.set(gate, [cmd, /^none\b/.test(cmd) ? day() : 'to confirm']); say(`${gate}: ${cmd}`); continue; }
    const out = path.join(os.tmpdir(), `wm-prepare-${process.pid}-${rows.size}.txt`), r = runGate({ cmd: `(${cmd}) > "${out}" 2>&1`, from: 'prepare', env }, root, LIMIT_MS), text = read(out);
    fs.rmSync(out, { force: true });
    const missing = !r.ok && !r.timedOut && (r.code === 127 || r.code === 9009 || notHere(cmd, root, env) || /is not recognized as an internal|command not found|not recognized as the name|ENOENT|Cannot find module '[^']*node_modules/i.test(text));
    const files = gate === 'test (full)' && r.ok === false ? failedFiles(text) : [];
    rows.set(gate, [cmd, r.ok ? `${day()} · ${Math.max(1, r.s)} s` : r.timedOut ? `to confirm · over ${LIMIT_MS / 60000} min` : missing ? `not run here (${text.trim().split('\n').pop().replace(/\|/g, '/').slice(0, 80)}) · ${day()}` : dirty ? `failed with changes pending · ${day()} · ${Math.max(1, r.s)} s` : `fails at HEAD · ${day()} · ${Math.max(1, r.s)} s`]);
    if (gate === 'test (full)' && r.ok === false && !missing && !dirty) failing = files;
    say(`${gate}: ${cmd} — ${rows.get(gate)[1]}`);
  }
  if (failing) { rows.set('baseline', [failing.length ? failing.slice(0, 40).join(', ') : 'the test run fails and names no file', `fails before any task · ${day()}`]); say(`baseline: ${rows.get('baseline')[0]}`); }
  if (tests.length && (!was.get('test model')?.cmd || !fs.existsSync(path.join(root, was.get('test model').cmd)))) {
    // the test somebody touched last, that does not fail and is no giant: how one is written here today
    const bad = new Set((failing || []).map((f) => path.basename(f))), ok = tests.filter((f) => !bad.has(path.basename(f)) && fs.statSync(f).size < 20000), recent = git('log', '-n', '200', '--name-only', '--format=').split('\n').map((f) => path.join(root, f)).find((f) => ok.includes(f)) || ok[0];
    if (recent) { rows.set('test model', [path.relative(root, recent).replace(/\\/g, '/'), day()]); say(`test model: ${rows.get('test model')[0]}`); }
  }
  rows.set('prepared', [`manifest ${stamp(root)}`, day()]);
  const text = read(home.memory), all = text.split('\n'), start = all.findIndex((l) => /^## Quality gates/.test(l));
  if (start < 0) return { lines: [...lines, 'prepare: memory.md has no "Quality gates" section, so nothing was written'] };
  let last = start;
  for (let i = start + 1; i < all.length && !/^## /.test(all[i]); i++) {
    if (!all[i].trim().startsWith('|')) continue;
    last = i;
    const gate = all[i].split('|')[1].trim(), r = rows.get(gate);
    if (r) { all[i] = line(gate, r); rows.delete(gate); }
  }
  all.splice(last + 1, 0, ...[...rows].map(([g, r]) => line(g, r)));
  fs.writeFileSync(home.memory, all.join('\n'));
  return { lines };
}
const line = (gate, [cmd, verified]) => `| ${gate} | ${/^none\b/.test(cmd) ? cmd : `\`${cmd}\``} | ${verified} |`;

