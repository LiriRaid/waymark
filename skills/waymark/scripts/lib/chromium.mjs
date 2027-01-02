// Waymark · the Chrome, Edge or Chromium installed on this machine, by its usual places: file checks only, no process (docs/adr/0085).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// → the program's path, or null. WAYMARK_CHROMIUM names another one; empty, there is none to use.
export function chromiumPath(env = process.env, platform = process.platform) {
  if (env.WAYMARK_CHROMIUM === '') return null;
  const at = [];
  if (platform === 'win32') {
    for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]) if (base) at.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(base, 'Chromium', 'Application', 'chrome.exe'), path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else {
    if (platform === 'darwin') for (const base of ['/Applications', env.HOME && path.join(env.HOME, 'Applications')]) if (base) for (const n of ['Google Chrome', 'Chromium', 'Microsoft Edge']) at.push(path.join(base, `${n}.app`, 'Contents', 'MacOS', n));
    for (const d of String(env.PATH || '').split(path.delimiter).filter(Boolean)) for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) at.push(path.join(d, n));
  }
  return [env.WAYMARK_CHROMIUM, ...at].find((p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

// The folder a browser can keep its profile in. Ubuntu's Chromium is a snap (/usr/bin/chromium-browser only starts it), and a snap has a /tmp of its own: a
// profile made in the system's is never seen, and the browser never answers. Its common folder is the one both see.
export function profileBase(chrome, { env = process.env, platform = process.platform, tmp = os.tmpdir() } = {}) {
  if (platform !== 'linux' || !env.HOME) return tmp;
  const starts = () => { let f; try { f = fs.openSync(chrome, 'r'); const b = Buffer.alloc(4096); return b.toString('latin1', 0, fs.readSync(f, b)); } catch { return ''; } finally { if (f !== undefined) fs.closeSync(f); } };
  if (!String(chrome).startsWith('/snap/')) { const head = starts(); if (!head.startsWith('#!') || !head.includes('/snap/bin/')) return tmp; }
  const dir = path.join(env.HOME, 'snap', 'chromium', 'common');
  try { fs.mkdirSync(dir, { recursive: true }); return dir; } catch { return tmp; }
}
