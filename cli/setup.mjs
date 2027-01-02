// Waymark · install, update and remove for every agent of this user (docs/adr/0082): what INSTALL.md §1 to §12 describes, done by a program. It decides nothing
// new: each step runs the script the skills already carry (install-hooks, connect-agents, skill-links, sync, verify, uninstall). It never touches ~/.waymark's
// memory, engram, the MCP servers, the sessions or a skill that is not Waymark's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(PKG, 'skills');
// WAYMARK_AGENTS_HOME stands for the home folder in tests, as it does for the scripts.
export const userHome = () => process.env.WAYMARK_AGENTS_HOME || os.homedir();
export const installedSkills = () => path.join(userHome(), '.agents', 'skills');
const privateLayer = () => process.env.WAYMARK_HOME || path.join(userHome(), '.waymark');
const backups = () => process.env.WAYMARK_BACKUPS || path.join(path.dirname(privateLayer()), '.waymark-backups');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
const json = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const skillsOf = (dir) => { try { return fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'SKILL.md'))).sort(); } catch { return []; } };
export const versionOf = (skills) => read(path.join(skills, 'waymark', 'VERSION')).trim() || null;
const run = (skills, script, args = [], cwd = userHome()) => {
  const r = spawnSync(process.execPath, [path.join(skills, 'waymark', 'scripts', script), ...args], { cwd, encoding: 'utf8', timeout: 120000, env: process.env });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
};
const stamp = (d = new Date()) => `${d.toLocaleDateString('sv')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
const lib = (skills, file) => import(pathToFileURL(path.join(skills, 'waymark', 'scripts', file)).href);

// Files against their manifest, read in this process: no git, no records of a project, so it takes as long as reading the files.
async function matches(skills, added = false) { // added: files the user put in Waymark's own folders are theirs, and no failure
  const M = await lib(skills, 'manifest.mjs'), r = M.checkManifest(skills), all = [...r.changed.map((f) => `~ ${f}`), ...r.missing.map((f) => `- ${f}`), ...r.extra.map((f) => `+ ${f}`)];
  const ok = r.ok || (added && !r.changed.length && !r.missing.length);
  return { ok, out: ok ? `${r.checked} files match the manifest (version ${r.version})` : all.slice(0, 12).join('\n'), M };
}
// How this program is running: `manager` is the package manager that runs it (or whose folder holds it), and `once` says it came from npx or `pnpm dlx`, whose copy
// is a cache and leaves no `waymark` command behind.
export function origin(dir = PKG, agent = process.env.npm_config_user_agent || '') {
  const at = dir.replace(/\\/g, '/');
  return { manager: /^pnpm\//.test(agent) || /\/\.pnpm\/|\/pnpm(?:-cache)?\//.test(at) ? 'pnpm' : 'npm', once: /\/_npx\/|\/dlx(?:-[^/]*)?\//.test(at) };
}
export const globalCommand = (manager, version) => (manager === 'pnpm' ? `pnpm add -g @liriraid/waymark@${version}` : `npm install -g @liriraid/waymark@${version}`);
export const onceCommand = (manager, version) => (manager === 'pnpm' ? `pnpm dlx @liriraid/waymark@${version}` : `npx --yes @liriraid/waymark@${version}`);

// The package's own files against its signed manifest: nothing is installed from a copy that does not match it. With no ssh-keygen on the machine the
// signature cannot be read; the files still match the manifest that npm delivered, and `unchecked` says so.
export async function verifySource(src = SRC) {
  const { ok, out, M } = await matches(src);
  if (!ok) return { ok, out };
  const sig = M.manifestSignature(path.join(src, 'waymark', 'MANIFEST.json')).state;
  return { ok: sig === 'signed' || sig === 'unchecked', unchecked: sig === 'unchecked', out: `signature: ${sig}` };
}

// The agents found on this machine that Waymark has hooks for. → [{ key, name, dir }], and the frameworks that already govern one.
export async function detect(src = SRC) {
  const { KNOWN, agentDir } = await lib(src, 'agents/paths.mjs'), { found, foreignIn } = await lib(src, 'connect-agents.mjs');
  const claude = KNOWN.find((a) => a.primary), claudeDir = agentDir(claude);
  const others = found().filter((a) => !a.unknown);
  const agents = [...(fs.existsSync(claudeDir) ? [{ key: claude.key, name: claude.name, dir: claudeDir }] : []), ...others.filter((a) => a.adapter && a.hooks).map((a) => ({ key: a.key, name: a.name, dir: a.dir }))];
  const frameworks = [...new Set([...foreignIn(read(path.join(claudeDir, 'CLAUDE.md'))), ...others.flatMap((a) => a.guestOf || [])])];
  return { agents, frameworks, claudeDir };
}
export const coexistence = () => read(path.join(privateLayer(), 'coexistence.md')).match(/^Mode:\s*(\S+)/m)?.[1] || '';

// ---- the skills ----
const LEARNED = /^(## Learned (?:rules|notes)[^\n]*)\n([\s\S]*?)(?=^## |(?![\s\S]))/m;
// The new text of a file with what the user's own tasks taught the installed one: every item under "Learned rules" or "Learned notes" that the new one lacks.
export function keepLearned(next, old) {
  const was = old.replace(/\r\n/g, '\n').match(LEARNED), now = next.match(LEARNED);
  const lines = (was?.[2] || '').split('\n').filter((l) => /^\s*[-*]\s+\S/.test(l) && !next.includes(l.trim()));
  return lines.length && now ? next.replace(LEARNED, () => `${now[1]}\n${now[2].trimEnd()}\n${lines.join('\n')}\n`) : next;
}
const filesIn = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const p = path.join(dir, e.name); return e.isDirectory() ? filesIn(p, base) : [path.relative(base, p)]; });

// One skill, replaced whole: the new folder is built next to the old one and takes its place, so a failure leaves the old one working. A file the user added (in
// no manifest of the installed version) and the learned lines are carried over.
function replaceSkill(name, src, dest, shipped) {
  const from = path.join(src, name), to = path.join(dest, name), tmp = path.join(dest, `.${name}.new-${process.pid}`), old = path.join(dest, `.${name}.old-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
  fs.cpSync(from, tmp, { recursive: true });
  if (fs.existsSync(to)) {
    for (const f of filesIn(to)) {
      const rel = `${name}/${f.split(path.sep).join('/')}`, there = path.join(tmp, f);
      if (!fs.existsSync(there)) { if (shipped && !shipped.has(rel)) { fs.mkdirSync(path.dirname(there), { recursive: true }); fs.copyFileSync(path.join(to, f), there); } }
      else if (/\.md$/i.test(f)) { const next = read(there), merged = keepLearned(next.replace(/\r\n/g, '\n'), read(path.join(to, f))); if (merged !== next.replace(/\r\n/g, '\n')) fs.writeFileSync(there, merged); }
    }
    fs.renameSync(to, old);
  }
  fs.renameSync(tmp, to);
  } catch (e) { // a folder in use (a terminal open in it, on Windows): the old one stays in its place and nothing half-made is left
    if (fs.existsSync(old) && !fs.existsSync(to)) fs.renameSync(old, to);
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  fs.rmSync(old, { recursive: true, force: true });
}
// The skills the user mapped by themselves (in the installed skill map and not in the new one) go back into it; sync does the rest.
function keepMapped(dest, before) {
  const file = path.join(dest, 'waymark', 'skill-map.json'), next = json(file);
  if (!before || !next) return 0;
  let n = 0;
  for (const part of ['skills', 'mcp']) for (const [k, v] of Object.entries(before[part] || {})) if (!v?.owned && next[part] && !(k in next[part])) { next[part][k] = v; n++; }
  if (n) fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return n;
}

// ---- the backup ----
function backup(agents, claudeDir, src, now) {
  const to = path.join(backups(), `${stamp(now)}-cli`), copy = (from, rel) => { if (fs.existsSync(from) && !isLink(from)) { fs.mkdirSync(path.dirname(path.join(to, rel)), { recursive: true }); fs.cpSync(from, path.join(to, rel), { recursive: true }); } };
  fs.mkdirSync(to, { recursive: true });
  for (const n of skillsOf(src)) copy(path.join(installedSkills(), n), path.join('skills', n));
  for (const f of ['README.md', 'agent.md', 'preferences.md', 'profile.md', 'projects.md', 'subagents.md', 'coexistence.md', 'statusline.json', 'learnings']) copy(path.join(privateLayer(), f), path.join('waymark', f));
  for (const f of ['CLAUDE.md', 'settings.json']) copy(path.join(claudeDir, f), path.join('claude', f));
  return to;
}

// Claude Code's own instructions file: the block goes at the top; an older block is replaced where it is.
const BLOCK = /<!-- waymark:begin -->[\s\S]*?<!-- waymark:end -->/;
export function withBlock(text, block) {
  return BLOCK.test(text) ? text.replace(BLOCK, () => block) : `${block}\n${text.trim() ? `\n${text.replace(/^\n+/, '')}` : ''}`;
}

// → { from, to, agents, skills, linked, frameworks, blocked } : what an install would do here, with nothing written.
export async function plan({ src = SRC, pick = null } = {}) {
  const { agents, frameworks, claudeDir } = await detect(src), mode = coexistence();
  const chosen = pick ? agents.filter((a) => pick.includes(a.key)) : agents;
  return { from: versionOf(installedSkills()), to: versionOf(src), skills: skillsOf(src), linked: skillsOf(src).filter((n) => isLink(path.join(installedSkills(), n))), agents: chosen, found: agents, unknown: (pick || []).filter((k) => !agents.some((a) => a.key === k)), frameworks, mode, claudeDir,
    blocked: frameworks.length && !mode ? 'framework' : !chosen.length ? 'agents' : '' };
}

// Runs the plan. `say(step, detail)` hears each step. → { ok, backup, failed: [{ step, out }] }
export async function apply(p, { src = SRC, say = () => {}, now = new Date() } = {}) {
  const dest = installedSkills(), failed = [], hosted = /^(guest|other-leads|skills-only)$/.test(p.mode);
  const step = (name, r) => { say(name, r.ok); if (!r.ok) failed.push({ step: name, out: r.out }); return r.ok; };
  const bk = backup(p.agents, p.claudeDir, src, now);
  say('backup', true, bk);
  fs.mkdirSync(dest, { recursive: true });
  const map = json(path.join(dest, 'waymark', 'skill-map.json')), manifest = json(path.join(dest, 'waymark', 'MANIFEST.json')), shipped = manifest?.files ? new Set([...Object.keys(manifest.files), 'waymark/MANIFEST.json', 'waymark/MANIFEST.json.sig', 'waymark/skill-map.json', 'waymark/skill-registry.md']) : null;
  for (const n of p.skills) if (!p.linked.includes(n)) try { replaceSkill(n, src, dest, shipped); } catch (e) { step(`skill: ${n}`, { ok: false, out: `${e.message}\n(close what is open in ${path.join(dest, n)} and run it again)` }); return { ok: false, backup: bk, failed }; }
  keepMapped(dest, map);
  say('skills', true, `${p.skills.length - p.linked.length}`);
  if (fs.existsSync(p.claudeDir) && !process.env.WAYMARK_AGENTS_HOME) step('links', run(dest, 'skill-links.mjs', ['--user', '--apply']));
  const layer = path.join(dest, 'waymark', 'templates', 'private-layer');
  for (const f of fs.readdirSync(layer)) if (f !== 'coexistence.md' && !fs.existsSync(path.join(privateLayer(), f))) fs.cpSync(path.join(layer, f), path.join(privateLayer(), f), { recursive: true });
  say('private', true);
  if (!hosted) {
    for (const a of p.agents) step(`hooks: ${a.name}`, run(dest, 'install-hooks.mjs', [...(a.key === 'claude' ? [] : ['--agent', a.key]), '--apply']));
    if (p.agents.some((a) => a.key === 'claude')) {
      const file = path.join(p.claudeDir, 'CLAUDE.md'), block = read(path.join(dest, 'waymark', 'templates', 'instructions.md')).trim(), text = read(file), next = withBlock(text, block);
      if (next !== text) fs.writeFileSync(file, next);
      say('rules: Claude Code', true);
    }
    const C = await lib(dest, 'connect-agents.mjs'), keys = new Set(p.agents.map((a) => a.key));
    for (const a of C.found().filter((x) => keys.has(x.key) && x.key !== 'claude')) { // the chosen agents only; one that shares its file with another is written through it
      const own = C.planFor(a.shares ? { ...a, shares: null } : a);
      if (own.skip) continue;
      try { C.apply(own); say(`rules: ${a.name}`, true); } catch (e) { step(`rules: ${a.name}`, { ok: false, out: e.message }); }
    }
  }
  if (!hosted && p.agents.some((a) => a.key === 'kiro')) { // Kiro reads its rules and hooks from each project: the ones Waymark wrote before get the new text
    const K = await lib(dest, 'kiro-workspace.mjs'), scripts = path.join(dest, 'waymark', 'scripts');
    for (const root of K.workspaces().filter((r) => fs.existsSync(path.join(r, '.kiro')))) {
      try { const own = K.planWorkspace(root, { scripts }); if (own.files.some((f) => f.state !== 'add') && K.pending(own)) { // a project the user took Waymark's files out of is left alone
        K.applyWorkspace(own); say(`Kiro: ${path.basename(root)}`, true); } } catch (e) { step(`Kiro: ${root}`, { ok: false, out: e.message }); }
    }
  }
  step('sync', run(dest, 'sync.mjs'));
  if (!hosted) step('thumbnail', run(dest, 'thumbnail.mjs', ['--refresh'])); // only where the user has it on
  step('verify', await matches(dest, true));
  return { ok: !failed.length, backup: bk, failed };
}

// The clean reinstall of INSTALL.md §12 (docs/adr/0108): what Waymark wrote goes first, then the install. Nothing is left for the user to put back: the rules
// block is replaced where it is, what they hid stays hidden, only the agents that had Waymark get it, the learned lines are carried by `apply`, and each project
// Kiro works in gets its files again. A skill this version no longer has goes to the backup.
export async function reinstall({ say = () => {}, now = new Date(), pick = null } = {}) {
  const dest = installedSkills(), U = await lib(SRC, 'uninstall.mjs'), K = await lib(SRC, 'kiro-workspace.mjs'), scripts = path.join(dest, 'waymark', 'scripts');
  const named = (s) => !pick || pick.includes(s.agent) || (s.agent === 'kiro-workspace' && pick.includes('kiro')); // an agent nobody named keeps what it has
  const steps = U.planUninstall().filter((s) => !s.rules && !s.run && named(s)), had = [...new Set(steps.map((s) => s.agent))].filter((a) => a !== 'kiro-workspace');
  const p = await plan({ pick: pick || (had.length ? had : null) });
  if (p.blocked || p.unknown.length) return { ok: false, blocked: p.blocked || 'agents', backup: null, failed: [] };
  const kiro = K.workspaces().filter((r) => { try { return K.planWorkspace(r, { scripts }).files.some((f) => f.state !== 'add'); } catch { return false; } });
  const shipped = Object.keys(json(path.join(dest, 'waymark', 'MANIFEST.json'))?.files || {}).map((f) => f.split('/')).filter((f) => f.length > 1).map((f) => f[0]);
  const retired = [...new Set(shipped)].filter((n) => !p.skills.includes(n) && fs.existsSync(path.join(dest, n, 'SKILL.md')) && !isLink(path.join(dest, n)));
  U.applyUninstall(steps, now);
  say('clean', true);
  const r = await apply(p, { say, now });
  for (const n of retired) { fs.cpSync(path.join(dest, n), path.join(r.backup, 'skills', n), { recursive: true }); fs.rmSync(path.join(dest, n), { recursive: true, force: true }); say(`retired skill: ${n}`, true); }
  if (retired.length) run(dest, 'sync.mjs'); // the registry and the list of skills seen, without them
  for (const root of kiro) try { K.applyWorkspace(K.planWorkspace(root, { scripts })); say(`Kiro: ${path.basename(root)}`, true); } catch (e) { say(`Kiro: ${root}`, false); r.failed.push({ step: `Kiro: ${root}`, out: e.message }); }
  return { ...r, ok: !r.failed.length };
}

// What the program runs: over another version, as `waymark update` does, what that one left is cleaned first; over the same one, only when asked (`waymark reinstall`).
export const install = (p, { clean = false, pick = null, ...told } = {}) => (clean || (p.from && p.from !== p.to) ? reinstall({ ...told, pick: clean ? pick : p.agents.map((a) => a.key) }) : apply(p, told));

// Takes Waymark out: its hooks and blocks (uninstall.mjs backs each file up), then its skills and Claude Code's links to them. ~/.waymark stays.
export function remove({ now = new Date() } = {}) {
  const dest = installedSkills(), names = skillsOf(SRC).filter((n) => fs.existsSync(path.join(dest, n)));
  const r = run(dest, 'uninstall.mjs', ['--apply']);
  if (!r.ok) return { ok: false, out: r.out };
  const to = path.join(backups(), `${stamp(now)}-cli-uninstall`);
  for (const n of names) {
    const link = path.join(userHome(), '.claude', 'skills', n), from = path.join(dest, n);
    if (isLink(link)) { try { fs.unlinkSync(link); } catch { fs.rmdirSync(link); } } // a Windows junction is removed as a folder
    if (isLink(from)) continue;
    fs.cpSync(from, path.join(to, n), { recursive: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
  return { ok: true, out: r.out, backup: to, skills: names.length };
}
