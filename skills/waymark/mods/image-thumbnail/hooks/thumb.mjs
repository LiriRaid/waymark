// The image pasted on macOS and Linux (docs/adr/0117): one process reads it from the clipboard, says it in a line of JSON and ends. In WSL the clipboard and the terminal are
// Windows's, so its own process does the work. Nothing is written to disk. With no program that reads the clipboard there is no image, and the prompt is as it always was.
//   node thumb.mjs <number of the image>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MOST = 2 * 1024 * 1024; // what Claude Code takes for an image

// What reads a PNG from the clipboard of this system, in the order it is tried: [program, arguments, what it says → the bytes].
export function readers({ env = process.env, platform = process.platform } = {}) {
  const asIs = (out) => out;
  if (platform === 'darwin') return [['osascript', ['-e', 'get the clipboard as «class PNGf»'], (out) => Buffer.from(/PNGf([0-9A-F]+)/i.exec(out.toString('latin1'))?.[1] || '', 'hex')]];
  return [...(env.WAYLAND_DISPLAY ? [['wl-paste', ['--no-newline', '--type', 'image/png'], asIs]] : []), ...(env.DISPLAY ? [['xclip', ['-selection', 'clipboard', '-t', 'image/png', '-o'], asIs]] : [])];
}
export function fromClipboard(o = {}) {
  for (const [program, args, bytes] of readers(o)) {
    const r = spawnSync(program, args, { timeout: 5000, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], env: o.env || process.env }), png = r.status === 0 ? bytes(r.stdout) : null;
    if (png?.subarray(0, 8).equals(SIGNATURE)) return png;
  }
  return null;
}

// Where Claude Code draws the image itself: 'always' (Kitty, Ghostty), 'fullscreen' (iTerm2 from 3.5, only in its full-screen layout) or '' (blocks). Inside tmux it depends on settings nobody can see from here.
export function draws(env = process.env) {
  if (env.TMUX) return '';
  if (env.KITTY_WINDOW_ID || /kitty|ghostty/i.test(env.TERM || '') || /^ghostty$/i.test(env.TERM_PROGRAM || '')) return 'always';
  const [major, minor = 0] = String(env.TERM_PROGRAM_VERSION || '').split('.').map(Number);
  return env.TERM_PROGRAM === 'iTerm.app' && (major > 3 || (major === 3 && minor >= 5)) ? 'fullscreen' : '';
}

// A PNG → { width, height, rgb }, or null for one it does not read (interlaced, or cut). What is see-through is laid on black.
export function decode(png) {
  let head = null, palette = null, clear = null; const data = [];
  for (let at = 8; at + 12 <= png.length;) {
    const size = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') head = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], colour: body[9], interlaced: body[12] };
    else if (type === 'PLTE') palette = body; else if (type === 'tRNS') clear = body; else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    at += 12 + size;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[head?.colour];
  if (!channels || head.interlaced || !head.width || !head.height || (head.colour === 3 && !palette)) return null;
  const { width, height, depth, colour } = head, line = Math.ceil((width * channels * depth) / 8), step = Math.max(1, (channels * depth) >> 3);
  let raw; try { raw = zlib.inflateSync(Buffer.concat(data)); } catch { return null; }
  if (raw.length < (line + 1) * height) return null;
  const rgb = new Uint8Array(width * height * 3); let up = new Uint8Array(line), row = new Uint8Array(line);
  for (let y = 0; y < height; y++) {
    const from = y * (line + 1), how = raw[from];
    for (let i = 0; i < line; i++) {
      const left = i >= step ? row[i - step] : 0, above = up[i], corner = i >= step ? up[i - step] : 0; let add = 0;
      if (how === 1) add = left; else if (how === 2) add = above; else if (how === 3) add = (left + above) >> 1;
      else if (how === 4) { const p = left + above - corner, a = Math.abs(p - left), b = Math.abs(p - above), c = Math.abs(p - corner); add = a <= b && a <= c ? left : b <= c ? above : corner; }
      row[i] = raw[from + 1 + i] + add;
    }
    const top = (1 << Math.min(depth, 8)) - 1, sample = (x) => (depth === 16 ? row[x * 2] : depth === 8 ? row[x] : (row[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & top);
    for (let x = 0, out = y * width * 3; x < width; x++, out += 3) {
      const at = x * channels, first = sample(at); let r, g, b, a = 255;
      if (colour === 3) { r = palette[first * 3]; g = palette[first * 3 + 1]; b = palette[first * 3 + 2]; a = clear?.[first] ?? 255; }
      else if (channels < 3) { r = g = b = (first * 255) / top; if (channels === 2) a = sample(at + 1); } else { r = first; g = sample(at + 1); b = sample(at + 2); if (channels === 4) a = sample(at + 3); }
      rgb[out] = (r * a) / 255; rgb[out + 1] = (g * a) / 255; rgb[out + 2] = (b * a) / 255;
    }
    [up, row] = [row, up];
  }
  return { width, height, rgb };
}

// The image smaller, each point the mean of the ones it stands for.
export function shrink({ width, height, rgb }, w, h) {
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w)), n = (x1 - x0) * (y1 - y0); let r = 0, g = 0, b = 0;
      for (let j = y0; j < y1; j++) for (let i = (j * width + x0) * 3, end = (j * width + x1) * 3; i < end; i += 3) { r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; }
      const at = (y * w + x) * 3; out[at] = r / n; out[at + 1] = g / n; out[at + 2] = b / n;
    }
  }
  return { width: w, height: h, rgb: out };
}
const within = (image, width, height) => { const k = Math.min(1, width / image.width, height / image.height); return shrink(image, Math.max(1, Math.floor(image.width * k)), Math.max(1, Math.floor(image.height * k))); };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const chunk = (type, body) => { const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length); b.write(type, 4, 'latin1'); b.set(body, 8); let c = 0xffffffff; for (let i = 4; i < body.length + 8; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); b.writeUInt32BE(~c >>> 0, body.length + 8); return b; };
export function encode({ width, height, rgb }) {
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height); for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}

// → what the mod draws: the size of the image, its colours in a small grid (blue, green, red) for the blocks and, where Claude Code draws images, the image itself, smaller when it is large.
export function describe(png, where = '') {
  const image = png && decode(png);
  if (!image) return { none: true };
  const small = within(image, 220, 112), bgr = Buffer.from(small.rgb); for (let i = 0; i < bgr.length; i += 3) { const r = bgr[i]; bgr[i] = bgr[i + 2]; bgr[i + 2] = r; }
  const o = { width: image.width, height: image.height, w: small.width, h: small.height, bgr: bgr.toString('base64') };
  if (!where) return o;
  let own = png; for (let side = 1200; own.length > MOST || (own === png && Math.max(image.width, image.height) > 2048); side *= 0.75) own = encode(within(image, side, side));
  return { ...o, png: own.toString('base64'), draws: where };
}

// In WSL: Windows's process, with this one's output. Its input is a pipe of this process: when this one ends, however it ends, Windows's hears it and ends too.
function windows(id) {
  const at = spawnSync('wslpath', ['-w', path.join(path.dirname(fileURLToPath(import.meta.url)), 'thumb.ps1')], { encoding: 'utf8', timeout: 5000 });
  if (at.status !== 0) return Promise.resolve(false);
  const shared = `${process.env.WSLENV || ''}:WT_SESSION`, child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', at.stdout.trim(), '-Id', id, '-Wsl'], { stdio: ['pipe', 'inherit', 'ignore'], env: { ...process.env, WSLENV: shared } });
  child.stdin.on('error', () => {});
  return new Promise((done) => { child.on('error', () => done(false)); child.on('exit', () => done(true)); });
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const id = String(Number(process.argv[2]) || 1);
  if (!(process.env.WSL_DISTRO_NAME && await windows(id))) process.stdout.write(`${JSON.stringify(describe(fromClipboard(), draws()))}\n`);
}
