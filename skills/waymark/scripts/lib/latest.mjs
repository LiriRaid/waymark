// Waymark · the newest version main publishes, kept in ~/.waymark/.latest.json (docs/adr/0066). The session card reads it (no network) and says, in every
// session, that the install is behind until it is updated; a detached process (latest.mjs) refreshes it at most every two hours, so no hook waits for GitHub.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waymarkHome } from './paths.mjs';
import { newer } from './version.mjs';

export const LATEST_FILE = () => path.join(waymarkHome(), '.latest.json');
export const REFRESH_EVERY = 2 * 3600000;
// → { latest, at } or null (no file, or one that does not parse).
export function readLatest() {
  try { const l = JSON.parse(fs.readFileSync(LATEST_FILE(), 'utf8')); return l && typeof l === 'object' ? l : null; } catch { return null; }
}
export const refreshDue = (now = Date.now()) => { const l = readLatest(); return !l || !Number.isFinite(l.at) || now - l.at >= REFRESH_EVERY; };

// The version in main's skills/waymark/VERSION (WAYMARK_UPDATE_URL points elsewhere, the tests serve one from localhost), or '' when it cannot be read in `timeout` ms.
export async function fetchLatest({ timeout = 3000 } = {}) {
  const repo = process.env.WAYMARK_REPO || 'LiriRaid/waymark';
  try {
    const res = await fetch(process.env.WAYMARK_UPDATE_URL || `https://raw.githubusercontent.com/${repo}/main/skills/waymark/VERSION`, { signal: AbortSignal.timeout(timeout) });
    const text = res.ok ? (await res.text()).trim() : '';
    return /^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(text) ? text : '';
  } catch { return ''; }
}
// Writes the answer; a failed one keeps the last known version and only dates the attempt, so a bad network is not asked again at once.
export function keepLatest(latest) {
  const prev = readLatest();
  try { fs.mkdirSync(path.dirname(LATEST_FILE()), { recursive: true }); fs.writeFileSync(LATEST_FILE(), JSON.stringify({ latest: latest || prev?.latest || null, at: Date.now() })); } catch {}
}
export const INSTALLED = () => { try { return fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'VERSION'), 'utf8').trim(); } catch { return ''; } };
const pending = (installed) => { const l = readLatest(); return l?.latest && installed && newer(l.latest, installed) ? l.latest : ''; };
export const UPDATE_CMD = 'npx @liriraid/waymark@latest update';
// The line the card adds for the agent while the install is behind; '' when it is current, ahead, or nothing is known.
export function updateLine(installed) {
  const latest = pending(installed);
  if (!latest) return '';
  return `Update: Waymark ${installed} → ${latest} is published. Say it to the user in one line of your first reply, with the command that updates every agent: \`${UPDATE_CMD}\` (they run it, or you do on their yes; it makes a backup and keeps their memory). It holds no task back. What changed: https://github.com/${process.env.WAYMARK_REPO || 'LiriRaid/waymark'}/blob/main/CHANGELOG.md (entries since ${installed}).`;
}
// What the user reads, from the hook itself (docs/adr/0082): the notice does not depend on the agent choosing to mention it. Once per session and version, at the
// start or, when the version came out later, at the next prompt. '' when there is nothing to say or it was said.
export function updateNotice(session, installed = INSTALLED(), now = Date.now()) {
  const latest = pending(installed);
  if (!latest) return '';
  const file = path.join(waymarkHome(), '.update-told.json'), key = `${session || 'unknown'}:${latest}`;
  let told = {};
  try { told = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {}
  if (told[key]) return '';
  for (const [k, at] of Object.entries(told)) if (!(now - at < 7 * 86400000)) delete told[k];
  told[key] = now;
  try { fs.writeFileSync(file, JSON.stringify(told)); } catch {}
  return `Waymark ${latest} está disponible (tienes la ${installed}). Para actualizar todos tus agentes: ${UPDATE_CMD}`;
}
// Starts the refresh as a process of its own that outlives the hook.
export function startRefresh() {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'latest.mjs');
  spawn(process.execPath, [script], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env }).unref();
}
