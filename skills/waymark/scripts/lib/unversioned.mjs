// What a project leaves out of git on purpose (docs/adr/0119): the files a close said are not for a commit, kept as the folders git lists as untracked, so no later task asks for
// them again. Once git follows one, it counts as any other.
import path from 'node:path';
import { git } from './git.mjs';
import { readJson, writeJson } from './fs.mjs';

const NONE = /\b(?:no hay|sin|ning[uú]n) commits? (?:que proponer|por proponer)|Commits sugeridos:[ \t]*ningun[oa]?\b/i, OUT = /fuera de git|out of git/i;
const slash = (p) => String(p).replace(/\\/g, '/');
// Each untracked file with the entry git lists it under (asked for the whole repository: with a path, git names the file and not its folder): the file, or the whole folder that holds it ("docs/plans/"). → Map(file → entry)
function untracked(root, files) {
  const r = git(root, ['status', '--porcelain', '-z', '--untracked-files=normal'], { encoding: 'utf8' });
  const entries = r.status === 0 ? String(r.stdout).split('\0').filter((l) => l.startsWith('?? ')).map((l) => l.slice(3)) : [];
  const at = (f) => { const rel = slash(path.relative(root, path.resolve(root, f))); return entries.find((e) => rel === e || (e.endsWith('/') && rel.startsWith(e))); };
  return new Map(files.map((f) => [f, at(f)]).filter(([, e]) => e));
}
// `files` a task changed, without the ones that stay out of git; what `reply` says of them is kept for the next tasks.
export function forCommit(home, files, reply) {
  if (!home?.dir || home.legacy || !files.length) return files;
  const store = path.join(home.dir, 'out-of-git.json'), known = readJson(store, []), text = String(reply || ''), none = NONE.test(text);
  if (!known.length && !none && !OUT.test(text)) return files; // nothing said, now or before: git is not asked
  const loose = untracked(home.root, files), lines = text.split(/\n|(?<=[.;])\s/).filter((l) => OUT.test(l)).map(slash);
  const said = [...new Set(loose.values())].filter((e) => none || lines.some((l) => l.includes(e.replace(/\/$/, '')))), all = [...new Set([...known, ...said])];
  if (all.length > known.length) writeJson(store, all);
  return files.filter((f) => { const e = loose.get(f); return !e || !all.some((x) => e === x || (x.endsWith('/') && e.startsWith(x))); });
}
