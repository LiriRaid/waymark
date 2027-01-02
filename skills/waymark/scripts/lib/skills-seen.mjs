// The skills the last sync saw, so `check` says when one came or went. The machine's own folders are kept once, for every project ("*"); a project's, under its folder.
// sync.mjs writes the list, whoever runs it: the command, an install, an update.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waymarkHome, norm } from './paths.mjs';
import { readJson } from './fs.mjs';

const SKILLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..'); // the folder Waymark's own skills are in
const MACHINE = () => [SKILLS, ...['.claude', '.agents', '.codex', '.cursor', '.gemini', '.config/opencode'].map((d) => path.join(os.homedir(), ...d.split('/'), 'skills'))];
const PROJECT = (cwd) => { const machine = new Set(MACHINE().map(norm)); return ['.claude', '.agents', '.codex', '.cursor', '.gemini', '.opencode'].map((d) => path.join(cwd, d, 'skills')).filter((r) => !machine.has(norm(r))); }; // in the home folder they are the machine's
const inside = (roots) => [...new Set(roots.flatMap((r) => { try { return fs.readdirSync(r).filter((n) => !/^[._]/.test(n) && fs.existsSync(path.join(r, n, 'SKILL.md'))).map((n) => `${norm(r)}/${n}`); } catch { return []; } }))].sort();
const file = () => path.join(waymarkHome(), '.skills-signature.json');

// Every skill folder seen from `cwd`.
export const skillNames = (cwd) => [...new Set([...inside(MACHINE()), ...inside(PROJECT(cwd))])].sort();
export function noteSkills(cwd) {
  fs.mkdirSync(waymarkHome(), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify({ ...readJson(file(), {}), '*': inside(MACHINE()), [norm(cwd)]: inside(PROJECT(cwd)) }));
}
// → { added, removed } since the last sync, or null when none was noted. Before 2.0.26 each folder kept the whole list: its machine part counts while there is no "*".
export function skillsChanged(cwd) {
  const all = readJson(file(), {}), noted = all[norm(cwd)];
  if (!all['*'] && !noted) return null;
  const roots = PROJECT(cwd).map(norm), own = (n) => roots.includes(n.slice(0, n.lastIndexOf('/')));
  const before = [...(all['*'] || noted.filter((n) => !own(n))), ...(noted || []).filter(own)], now = skillNames(cwd);
  return { added: now.filter((n) => !before.includes(n)), removed: before.filter((n) => !now.includes(n)) };
}
