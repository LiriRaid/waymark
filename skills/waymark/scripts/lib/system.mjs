// Waymark · what changes with the system it runs on (docs/adr/0117), in words for the person: `waymark doctor` and `waymark thumbnail` say it. File checks only, no process.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// → 'windows' | 'macos' | 'wsl' | 'linux'
export const systemOf = ({ env = process.env, platform = process.platform, release = os.release() } = {}) => (platform === 'win32' ? 'windows' : platform === 'darwin' ? 'macos' : env.WSL_DISTRO_NAME || /microsoft/i.test(release) ? 'wsl' : 'linux');
const NAMES = { windows: 'Windows', macos: 'macOS', wsl: 'Linux (WSL)', linux: 'Linux' };
const here = (program, env) => String(env.PATH || '').split(path.delimiter).filter(Boolean).some((d) => fs.existsSync(path.join(d, program)));

// How the image pasted in Claude Code is seen here. → { text: [Spanish, English], missing: the command that installs what reads the clipboard, or '' }
export function imageHere(o = {}) {
  const env = o.env || process.env, system = systemOf(o);
  const blocks = ['la imagen en Kitty, Ghostty e iTerm2 3.5 o posterior; en bloques de color en las demás terminales', 'the image in Kitty, Ghostty and iTerm2 3.5 or later; blocks of colour in the other terminals'];
  const windows = ['la imagen en Windows Terminal; en bloques de color en las demás terminales', 'the image in Windows Terminal; blocks of colour in the other terminals'];
  const text = system === 'windows' || system === 'wsl' ? windows : blocks;
  if (system !== 'linux') return { text, missing: '' };
  const wayland = !!env.WAYLAND_DISPLAY, ok = (wayland && here('wl-paste', env)) || (!!env.DISPLAY && here('xclip', env));
  return { text, missing: ok ? '' : `sudo apt install ${wayland ? 'wl-clipboard' : 'xclip'}` };
}

// The line of the doctor: the system, and what is its own there.
export function systemLine(es, { thumbnail = false, ...o } = {}) {
  const system = systemOf(o), name = NAMES[system], image = imageHere(o), t = (a, b) => (es ? a : b);
  const line = `${t('Sistema', 'System')}: ${name}. ${t('La imagen pegada en Claude Code', 'The image pasted in Claude Code')} (waymark thumbnail): ${image.text[es ? 0 : 1]}`;
  return { line, advice: thumbnail && image.missing ? { text: t('La imagen pegada no se verá: falta el programa que lee el portapapeles', 'The pasted image will not be seen: the program that reads the clipboard is missing'), command: image.missing } : null };
}
