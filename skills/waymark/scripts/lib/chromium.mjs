// Waymark · the Chrome, Edge or Chromium installed on this machine, by its usual places: file checks only, no process (docs/adr/0085).
import fs from 'node:fs';
import path from 'node:path';

// → the program's path, or null.
export function chromiumPath(env = process.env, platform = process.platform) {
  const at = [];
  if (platform === 'win32') {
    for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]) if (base) at.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(base, 'Chromium', 'Application', 'chrome.exe'), path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else {
    if (platform === 'darwin') for (const base of ['/Applications', env.HOME && path.join(env.HOME, 'Applications')]) if (base) for (const n of ['Google Chrome', 'Chromium', 'Microsoft Edge']) at.push(path.join(base, `${n}.app`, 'Contents', 'MacOS', n));
    for (const d of String(env.PATH || '').split(path.delimiter).filter(Boolean)) for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) at.push(path.join(d, n));
  }
  return [env.WAYMARK_CHROMIUM, ...at].find((p) => { try { return !!p && fs.statSync(p).isFile(); } catch { return false; } }) || null;
}
