// Waymark · a project's memory, made by the hook at the first change of its first task (docs/adr/0104): the template with what the repository shows by itself, each
// "(to confirm)", and its row in ~/.waymark/projects.md. The agent used to do it, two to four responses of a task that asked for none of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { norm, waymarkHome } from './paths.mjs';
import { read } from './fs.mjs';

const TEMPLATE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates', 'project-memory.template.md');
// → true when it was made: a git repository with none. One that exists, or a folder that is no repository, is left as it is.
export async function bornMemory(home, ensureLocal, now = new Date()) {
  if (!home?.dir || home.legacy || fs.existsSync(home.memory) || !fs.existsSync(path.join(home.root, '.git'))) return false;
  const name = path.basename(home.root), root = home.root.replace(/\\/g, '/');
  const text = read(TEMPLATE).replace('<name>', () => name).replace('<absolute path to project root>', () => root).replace('<YYYY-MM-DD>', now.toLocaleDateString('sv'));
  if (!text) return false;
  ensureLocal(home); // out of git before it exists (docs/adr/0098)
  fs.mkdirSync(home.dir, { recursive: true });
  try { fs.writeFileSync(home.memory, text, { flag: 'wx' }); } catch { return false; } // another call of the same response made it
  const { census, fillMemory } = await import('../convention.mjs'), { stackOf, syncIdentity } = await import('../stack.mjs');
  try { fillMemory(home.memory, census(home.root), { related: [] }); } catch {}
  try { // the census fills them only when it finds pieces to count: a small repository still says what it is made with
    const s = stackOf(home.root), named = s?.deps?.length ? s.deps.slice(0, 3).map(([n, v]) => `${n} ${v}`).join(', ') : s?.other || 'no framework named in the manifest', now = read(home.memory);
    if (/^- Stack:\s*</m.test(now)) fs.writeFileSync(home.memory, now.replace(/^- Stack:\s*<[^\n]*$/m, () => `- Stack: ${named} (to confirm)`));
    syncIdentity(home.memory, s);
  } catch {}
  try { const { fillDeclared } = await import('./declared.mjs'); fs.writeFileSync(home.memory, fillDeclared(read(home.memory), home.root)); } catch {}
  const index = path.join(waymarkHome(), 'projects.md'), rows = read(index);
  if (/^\|\s*Project\s*\|/m.test(rows) && !norm(rows).includes(norm(root)) && (!norm(root).startsWith(norm(os.tmpdir())) || norm(index).startsWith(norm(os.tmpdir())))) {
    const stack = read(home.memory).match(/^- Stack: ([^\n<]+)/m)?.[1].replace(/\s*\(to confirm\)\s*$/, '').replace(/\|/g, '/').trim() || 'to confirm';
    try { fs.appendFileSync(index, `${rows.endsWith('\n') ? '' : '\n'}| ${name} | ${root} | ${stack} | — | — | ${home.memory.replace(/\\/g, '/')} |\n`); } catch {}
  }
  return true;
}
