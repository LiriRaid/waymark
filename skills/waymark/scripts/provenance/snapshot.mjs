// What the turn was built with, the commits of a task and the working-tree snapshot that gives the files a turn really changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waymarkHome as HOME } from '../lib/paths.mjs';
import { sha } from '../lib/hash.mjs';
import { hashFile } from '../manifest.mjs';
import { topOf } from '../lib/git.mjs';
import { headSha } from '../notes.mjs';

const fileSha = (p) => { try { return sha(fs.readFileSync(p)).slice(0, 16); } catch { return null; } };
// The text of a file whatever its line endings: git, an editor or a script that turns CRLF into LF changes no line of it.
const textSha = (p) => { try { const b = fs.readFileSync(p); return sha(b.includes('\r\n') ? Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : b).slice(0, 16); } catch { return null; } };
const same = (p, h) => textSha(p) === h || fileSha(p) === h; // the second: a snapshot an older version took

// The rules that governed a task, pinned by hash (docs/adr/0027): the owner department's SKILL.md and procedures.md, routine.json,
// the stack and architecture profiles the task read, the project's risk override and the release manifest. Hashes are the
// manifest's (text with CRLF read as LF), so `verify <task ID>` can compare them with a release. A file that is not there is null.
export function pinnedRules({ dept = null, root = null, reads = [], skillsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..') } = {}) {
  const h = (p) => { try { return hashFile(p); } catch { return null; } };
  const at = (rel) => h(path.join(skillsDir, rel));
  const out = { routine: at('waymark/routine.json'), manifest: at('waymark/MANIFEST.json') };
  if (dept && /^[\w-]+$/.test(dept)) { out.department = { skill: dept, sha: at(`${dept}/SKILL.md`) }; out.procedures = { dept, sha: at(`${dept}/procedures.md`) }; }
  const profiles = new Map();
  for (const r of reads) for (const m of String(r).matchAll(/[\\/]waymark[\\/](stacks|architectures)[\\/]([\w.-]+)\.md/g)) profiles.set(`${m[1]}/${m[2]}`, { kind: m[1] === 'stacks' ? 'stack' : 'architecture', name: m[2], sha: at(`waymark/${m[1]}/${m[2]}.md`) });
  if (profiles.size) out.profiles = [...profiles.values()];
  const risk = root ? h(path.join(root, '.waymark', 'risk.json')) : null;
  if (risk) out.risk = risk;
  return out;
}

// What the task was built with, from the turn's transcript lines (from its prompt on) and the instruction files.
export function turnInputs(lines, cwd, userInstructions = path.join(os.homedir(), '.claude', 'CLAUDE.md')) { // the agent adapter names its file
  let model = null, agent = null;
  const mcp = new Set();
  for (const d of lines) {
    if (d.version) agent = d.version;
    if (d.type !== 'assistant' || d.isSidechain) continue;
    if (d.message?.model && d.message.model !== '<synthetic>') model = d.message.model; // the harness's cut notice is no model's answer
    for (const c of d.message?.content || []) if (c.type === 'tool_use' && /^mcp__/.test(c.name)) mcp.add(c.name.split('__')[1]);
  }
  let waymark = null;
  try { waymark = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'VERSION'), 'utf8').trim(); } catch {}
  const project = ['CLAUDE.md', 'AGENTS.md'].map((f) => path.join(cwd, f)).find((p) => fs.existsSync(p));
  return { waymark, agent, model, mcp: [...mcp], instructions: { user: fileSha(userInstructions), project: project ? fileSha(project) : null } };
}

// Commits that carry `Waymark-Task: <id>` among the last 30 of the repo at cwd (git missing or no repo → []). The line
// counts anywhere in the message, not only as a git trailer: one separated from Co-Authored-By by a blank line is not
// in the last paragraph, so git does not read it as a trailer.
export function commitsFor(cwd, id) {
  if (!id) return [];
  const r = spawnSync('git', ['log', '-30', '--format=%H%x1f%B%x1e'], { cwd, encoding: 'utf8', timeout: 5000 });
  if (r.status !== 0) return [];
  return r.stdout.split('\x1e').map((c) => c.replace(/^\s+/, '').split('\x1f'))
    .filter(([h, msg]) => h && String(msg || '').split(/\r?\n/).some((l) => l.match(/^\s*Waymark-Task:\s*(.+?)\s*$/i)?.[1] === id)).map(([h]) => h);
}

// Working-tree snapshot of the repo at cwd: { root, head, files: { <absolute path>: <content hash | "deleted"> } } for every
// path git reports as changed or untracked; null without git or a repo. Two snapshots (prompt → end of turn) give the
// files the turn really changed, whatever tool changed them (`git checkout`, a script, a formatter), not only the
// files written with Edit/Write.
export function gitSnapshot(cwd) {
  const git = (...a) => spawnSync('git', a, { cwd, encoding: 'utf8', timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
  const root = topOf(cwd); // the root asked once per folder in a run, and HEAD read from the repository's own files: no git process for either
  if (!root) return null;
  const head = headSha(root);
  const st = git('status', '--porcelain=v1', '-z', '--untracked-files=all');
  if (st.status !== 0) return null;
  const files = {};
  const parts = st.stdout.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.length < 4) continue;
    if (/^[RC]/.test(e)) i++; // rename/copy: the next entry is the source path
    const abs = path.join(root, e.slice(3));
    files[abs] = fs.existsSync(abs) && fs.statSync(abs).isFile() ? textSha(abs) : 'deleted';
  }
  return { root, head, files };
}

// Paths whose state differs between two snapshots: newly changed, changed again, or back to clean (e.g. `git checkout --`).
export function snapshotDiff(before, after) {
  if (!before || !after || before.root !== after.root) return [];
  const out = new Set();
  for (const [p, h] of Object.entries(after.files)) if (before.files[p] !== h && !(before.files[p] && h !== 'deleted' && same(p, before.files[p]))) out.add(p);
  // Back to clean: a change only when the content differs from before (git checkout --); a commit keeps the content.
  for (const [p, h] of Object.entries(before.files)) if (!(p in after.files) && (h === 'deleted' ? fs.existsSync(p) : !same(p, h))) out.add(p);
  return [...out];
}

// Snapshot taken by the per-prompt hook, per session (~/.waymark/.turn-snapshot.json), read by the end-of-turn hook.
// `others`: the snapshots of other repos, each taken by the pre-tool hook before the first shell command that changes
// files there. `paused`: the turn ended asking the user (a task in progress), so the next prompt keeps this snapshot and
// the turn that resumes the task still sees what the paused one changed.
const snapFile = () => path.join(HOME(), '.turn-snapshot.json');
const readSnaps = () => { try { return JSON.parse(fs.readFileSync(snapFile(), 'utf8')) || {}; } catch { return {}; } };
const writeSnaps = (all) => {
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 7 * 86400000) delete all[k];
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(snapFile(), JSON.stringify(all));
};
// `keep`: the session's last turn never closed (the user interrupted it, a background agent was still running): its
// snapshot stays, so the files it changed are judged with the turn that follows, not lost with the prompt.
export function saveSnapshot(session, cwd, { keep = false } = {}) {
  const all = readSnaps(), id = session || 'unknown';
  if (all[id]?.paused) { all[id].paused = false; writeSnaps(all); return all[id].snap; }
  if (keep && all[id]?.snap) return all[id].snap;
  const snap = gitSnapshot(cwd);
  all[id] = { at: Date.now(), cwd, snap };
  writeSnaps(all);
  return snap;
}
export function loadSnapshot(session) {
  return readSnaps()[session || 'unknown']?.snap || null;
}
// Before a shell command changes files in another repo: that repo's snapshot, once per turn. → true when taken.
export function addRepoSnapshot(session, dir) {
  const all = readSnaps(), entry = all[session || 'unknown'];
  if (!entry) return false;
  const snap = gitSnapshot(dir);
  if (!snap || snap.root === entry.snap?.root || entry.others?.[snap.root]) return false;
  entry.others = { ...(entry.others || {}), [snap.root]: snap };
  writeSnaps(all);
  return true;
}
// The turn ended asking the user: the next prompt keeps the snapshot (saveSnapshot).
export function markPaused(session) {
  const all = readSnaps(), entry = all[session || 'unknown'];
  if (!entry) return false;
  entry.paused = true;
  writeSnaps(all);
  return true;
}
// Files the turn changed, by any tool: the session's repo and every other repo snapshotted during the turn.
export function turnChanged(session, cwd) {
  const entry = readSnaps()[session || 'unknown'];
  const out = [], since = (snap, dir) => { const now = gitSnapshot(dir); out.push(...snapshotDiff(snap, now), ...committed(snap, now, entry.at)); };
  if (entry?.snap) since(entry.snap, cwd);
  for (const snap of Object.values(entry?.others || {})) since(snap, snap.root);
  return [...new Set(out)];
}
// What the turn changed and committed itself is clean again at its end: the files of the commits made since the snapshot, but the ones that kept the text they had before it
// (a commit of earlier work). A branch switch or a pull brings commits of another time. One git process, and only when HEAD moved.
function committed(before, after, at) {
  if (!before?.head || !after?.head || before.head === after.head || before.root !== after.root) return [];
  const r = spawnSync('git', ['-c', 'core.quotePath=false', 'log', '--no-merges', '--no-renames', '--format=%x00%ct', '--name-only', `${before.head}..${after.head}`], { cwd: after.root, encoding: 'utf8', timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
  if (r.status !== 0) return [];
  const files = r.stdout.split('\0').slice(1).flatMap((c) => { const [when, ...names] = c.split('\n').filter(Boolean); return Number(when) >= Math.floor(at / 1000) ? names : []; });
  return [...new Set(files)].map((f) => path.join(after.root, f)).filter((p) => { const h = before.files[p]; return !h || (h === 'deleted' ? fs.existsSync(p) : !same(p, h)); });
}
