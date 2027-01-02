#!/usr/bin/env node
// Waymark · the image you paste in Claude Code, drawn above the prompt before you send it (docs/adr/0116). Optional: its mod is copied to Claude Code's own skills folder only when the
// user asks, and taken out the same way.   waymark thumbnail [on | off]   ·   node thumbnail.mjs --refresh (an update: the new files, only where it was on)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settingsFile } from './install-hooks.mjs';
import { slash } from './lib/paths.mjs';
import { imageHere } from './lib/system.mjs';

const MOD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mods', 'image-thumbnail');
export const thumbnailDir = () => path.join(path.dirname(settingsFile('claude')), 'skills', 'waymark-image-thumbnail');
export const thumbnailOn = () => fs.existsSync(path.join(thumbnailDir(), '.claude-plugin', 'plugin.json'));
const off = () => fs.rmSync(thumbnailDir(), { recursive: true, force: true });
const on = () => { off(); fs.cpSync(MOD, thumbnailDir(), { recursive: true }); };

export function main(args) {
  const [what] = args;
  if (what === '--refresh') { if (thumbnailOn()) on(); return 0; }
  if (what === 'on') {
    const image = imageHere(); on();
    console.log(`thumbnail: on (${slash(thumbnailDir())}). It works from the next session of Claude Code: ${image.text[1]}. Off: waymark thumbnail off${image.missing ? `\nNothing here reads an image from the clipboard yet, so nothing will be drawn: ${image.missing}` : ''}`);
    return 0;
  }
  if (what === 'off' || what === '--off') { const was = thumbnailOn(); off(); console.log(`thumbnail: off${was ? ' (from the next session)' : ''}`); return 0; }
  console.log(`thumbnail: ${thumbnailOn() ? 'on' : 'off'} · the image you paste in Claude Code, seen above the prompt before you send it. Usage: waymark thumbnail on | off`);
  return what ? 1 : 0;
}
if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
