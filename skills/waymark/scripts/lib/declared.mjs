// The commands a project declares for its typecheck, lint, tests and build, by its ecosystem and version (docs/adr/0096, 0115). Files only: nothing is run here.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { detectEcosystems } from '../stack-new.mjs';
import { stackOf, relatedCommand } from '../stack.mjs';
import { TEST_FILE } from './affected.mjs';
import { gateTable } from './card.mjs';

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
// The test files on disk: one git still lists and somebody removed is none.
export function testFiles(root) {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', timeout: 15000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return (r.status === 0 ? r.stdout.split('\0') : []).filter((f) => TEST_FILE.test(f)).map((f) => path.join(root, f)).filter((f) => fs.existsSync(f));
}
// Why a Node project can run none of its tools here, or '': it names dependencies and neither it nor the repository above it holds them.
export function noDeps(root) {
  let pkg = null;
  try { pkg = JSON.parse(read(path.join(root, 'package.json'))); } catch {}
  if (!pkg || !Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length) return '';
  for (let d = path.resolve(root); ; d = path.dirname(d)) {
    if (['node_modules', '.pnp.cjs', '.pnp.js'].some((x) => fs.existsSync(path.join(d, x)))) return '';
    if (fs.existsSync(path.join(d, '.git')) || path.dirname(d) === d) return 'the dependencies are not installed';
  }
}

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

// What the project declares → { 'typecheck': command | 'none (<why>)', … }.
export function declared(root, tests) {
  const eco = detectEcosystems(root)[0], gates = eco?.gates(root) || {}, none = (g) => `none (no ${g} is configured in this project)`;
  const cell = (g, name) => (!gates[g] ? none(name) : gates[g][0] === 'none' ? `none (${gates[g][1] || 'the project has none'})` : gates[g][0]);
  const related = relatedCommand(root);
  return { typecheck: cell('typecheck', 'typecheck'), 'lint (changed files)': cell('lint', 'linter'), ...(related ? { 'test (related)': related } : {}), 'test (full)': !tests.length ? 'none (no test file in this project)' : gates.test ? once(cell('test', 'test command'), root) : tests.every((f) => /\.[cm]?js$/.test(f)) ? 'node --test' : '', build: cell('build', 'build') };
}

export const line = (gate, [cmd, verified]) => `| ${gate} | ${/^none\b/.test(cmd) ? cmd : `\`${cmd}\``} | ${verified} |`;

// The empty rows of Quality gates take what the project declares, "to confirm": no task looks for a command somebody already wrote down in the manifest. With no test in the
// project its row waits for the first one, which is also the model of how a test is written here. → the new text (the same when there is nothing to add)
export function fillDeclared(text, root) {
  const had = gateTable(text), tests = testFiles(root), rows = declared(root, tests);
  if (!tests.length) delete rows['test (full)'];
  return text.split('\n').flatMap((l) => {
    const gate = /^\|/.test(l) ? l.split('|')[1].trim() : '';
    if (!had.has(gate) || had.get(gate).cmd || !rows[gate]) return [l];
    const model = gate === 'test (full)' && !had.has('test model') ? [line('test model', [path.relative(root, tests[0]).replace(/\\/g, '/'), 'to confirm'])] : [];
    return [line(gate, [rows[gate], 'to confirm']), ...model];
  }).join('\n');
}
