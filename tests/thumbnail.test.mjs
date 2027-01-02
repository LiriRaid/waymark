// Waymark 2.0.25 · points 24 and 27 (docs/adr/0116, 0117): the pasted image above the prompt. Its blocks and sizes, its process, which draws the image again each time the terminal writes over it,
// and the command that turns it on and off. Run: node --test tests/thumbnail.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), MOD = path.join(ROOT, 'skills', 'waymark', 'mods', 'image-thumbnail'), base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-thumb-'));
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
// the module as it is, read as a module (the package says nothing about .ts)
const mts = path.join(base, 'cells.mts'); fs.copyFileSync(path.join(MOD, 'hooks', 'cells.ts'), mts);
const { fit, cellsOf } = await import(pathToFileURL(mts).href);

test('24: the image takes the room there is and keeps its shape; with no room there is none', () => {
  assert.deepEqual(fit(1920, 1152, { rows: 30, cols: 200 }), { cols: 87, rows: 26 });
  const small = fit(1920, 1152, { rows: 10, cols: 110 }); assert.equal(small.rows, 8, 'a smaller window, a smaller image: its label always fits'); assert.ok(Math.abs(small.cols / small.rows / 2 - 1920 / 1152) < 0.1);
  assert.equal(fit(4000, 200, { rows: 30, cols: 80 }).cols, 80); assert.equal(fit(1920, 1152, { rows: 5, cols: 100 }), null);
  for (const [w, h] of [[1920, 1152], [800, 800], [500, 1000], [3000, 150]]) for (let rows = h > w ? 14 : 8; rows < 30; rows++) { const z = fit(w, h, { rows, cols: 120 }); assert.ok(z && z.rows <= rows - 2 && z.rows === Math.max(1, Math.floor(z.cols * h / w / 2 + 0.5)), `${w}×${h} in ${rows}`); }
});

test('24: the blocks say where the light is, and a dark image is stretched to be seen', () => {
  const grid = { w: 2, h: 2, bgr: Uint8Array.from([20, 20, 20, 40, 40, 40, 20, 20, 20, 40, 40, 40]) }, [glyph, fore, back] = cellsOf(grid, 1, 1);
  assert.equal(glyph, 0x2590, 'the right half is lit'); assert.ok((fore & 255) - (back & 255) > 60);
});

// a real picture, 400 × 240: its left half red and its right half blue
const crc = (b) => { const o = Buffer.alloc(4); o.writeUInt32BE(zlib.crc32(b)); return o; }, chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); return Buffer.concat([l, c, crc(c)]); };
const picture = (w, h) => { const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: w }, (_, x) => Buffer.from(x < w / 2 ? [220, 0, 0] : [0, 0, 220]))]); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]); };
const PNG = picture(4, 2).toString('base64');
// the process is Windows's own: on another system there is none to run
if (process.platform === 'win32') test('24: one process reads the image at its real size and keeps it drawn: written over, moved, or with another size; and it rests while nothing changes', () => {
  const app = path.join(base, 'app.mjs'), out = path.join(base, 'out.json'), image = path.join(base, 'a.png'); fs.writeFileSync(image, picture(400, 240));
  fs.writeFileSync(app, `import fs from 'node:fs'; import { spawn } from 'node:child_process';
const screen = (top, cols) => { const rows = Math.floor(cols * 240 / 400 / 2 + 0.5); let s = '\\x1b[2J'; for (let r = 0; r < rows; r++) s += '\\x1b[' + (top + r) + ';1H' + '\\u2588'.repeat(cols); process.stdout.write(s + '\\x1b[' + (top + rows) + ';1H' + 'Imagen 1'.padEnd(cols - 1) + '\\u2518 400x240'); };
screen(2, 30);
const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', ${JSON.stringify(path.join(MOD, 'hooks', 'thumb.ps1'))}, '-Id', '1', '-Cache', ${JSON.stringify(path.join(base, 'cache'))}, '-Path', ${JSON.stringify(image)}, '-Checks', '60'], { env: { ...process.env, WT_SESSION: 'x' } });
let said = '', err = ''; c.stdout.on('data', (d) => said += d); c.stderr.on('data', (d) => err += d); c.stdin.end();
// it says each drawing as it makes it: what follows waits for it, however slow the machine is
const until = async (n) => { for (let i = 0; i < 300 && (said.match(/drawn/g) || []).length < n; i++) await new Promise((r) => setTimeout(r, 50)); };
await until(1); screen(2, 30); await until(2); screen(5, 30); await until(3); screen(5, 20); await until(4); screen(2, 30); await until(5);
c.on('close', () => { fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ said, err: err.slice(0, 500) })); process.exit(); });
`);
  // a console of its own, hidden: the test may run with none
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process -Wait -WindowStyle Hidden -FilePath '${process.execPath}' -ArgumentList '"${app}"'`], { timeout: 60000, windowsHide: true });
  const { said, err } = JSON.parse(fs.readFileSync(out, 'utf8')), [json, ...rest] = said.trim().split(/\r?\n/), o = JSON.parse(json), bgr = Buffer.from(o.bgr, 'base64');
  assert.deepEqual([o.width, o.height, o.w, o.h], [400, 240, 186, 112], err); assert.equal(bgr.length, o.w * o.h * 3);
  const point = (x) => [...bgr.subarray((50 * o.w + x) * 3, (50 * o.w + x) * 3 + 3)];
  assert.deepEqual([point(20), point(160)], [[0, 0, 220], [220, 0, 0]], 'red on the left, blue on the right (blue, green, red)');
  assert.deepEqual(rest, ['drawn 30x9', 'drawn 30x9', 'drawn 30x9', 'drawn 20x6', 'drawn 30x9', 'ok 5'], `${said}\n${err}`);
  assert.equal(fs.readdirSync(path.join(base, 'cache')).filter((f) => /^thumbnail-[0-9A-F]{16}\.dll$/.test(f)).length, 1, 'compiled once, and only that is on disk'); assert.equal(fs.readdirSync(path.join(base, 'cache')).length, 1);
});

if (process.platform === 'win32') test('27: asked from Ubuntu, in WSL, it ends by itself where there is nothing to keep drawn', async () => {
  const image = path.join(base, 'wsl.png'), temp = path.join(base, 'temp'); fs.writeFileSync(image, picture(400, 240)); fs.mkdirSync(temp);
  const go = async (file) => { const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(MOD, 'hooks', 'thumb.ps1'), '-Id', '1', '-Wsl', '-Path', file], { windowsHide: true, env: { ...process.env, TEMP: temp, WT_SESSION: '' } }); let said = ''; c.stdout.on('data', (d) => { said += d; });
    const late = setTimeout(() => c.kill(), 30000), code = await new Promise((r) => c.on('exit', (x, signal) => r(signal || x))); clearTimeout(late); return { code, said }; };
  const r = await go(image); assert.equal(r.code, 0, 'it was left alive'); assert.equal(JSON.parse(r.said.split('\n')[0]).width, 400);
});

// ---- macOS and Linux (point 27, docs/adr/0117) ----
const T = await import(pathToFileURL(path.join(MOD, 'hooks', 'thumb.mjs')).href);
test('27: the image of macOS and Linux is read whatever kind of PNG it is, and says the same as on Windows', () => {
  const o = T.describe(picture(400, 240)), bgr = Buffer.from(o.bgr, 'base64'), point = (x) => [...bgr.subarray((50 * o.w + x) * 3, (50 * o.w + x) * 3 + 3)];
  assert.deepEqual([o.width, o.height, o.w, o.h, o.png], [400, 240, 186, 112, undefined]); assert.deepEqual([point(20), point(160)], [[0, 0, 220], [220, 0, 0]], 'blue, green, red');
  // [colour, depth, extra chunks, each row with its filter] of a 4 × 2 image that is red, red, blue, blue in every row
  const png = (colour, depth, rows, ...more) => { const h = Buffer.alloc(13); h.writeUInt32BE(4); h.writeUInt32BE(2, 4); h[8] = depth; h[9] = colour; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), ...more, chunk('IDAT', zlib.deflateSync(Buffer.from(rows.flat()))), chunk('IEND', Buffer.alloc(0))]); };
  const R = [200, 0, 0], B = [0, 0, 200], want = [...R, ...R, ...B, ...B, ...R, ...R, ...B, ...B], plte = chunk('PLTE', Buffer.from([...R, ...B]));
  const less = (a, b) => a.map((v, i) => (v - b[i]) & 255), flat = [...R, ...R, ...B, ...B], zero = Array(12).fill(0);
  for (const [name, file] of Object.entries({
    'no filter, then up': png(2, 8, [[0, ...flat], [2, ...zero]]), 'left, then Paeth': png(2, 8, [[1, ...R, ...less(R, R), ...less(B, R), ...less(B, B)], [4, ...zero]]),
    'average': png(2, 8, [[0, ...flat], [3, ...flat.map((v, i) => (v - ((i < 3 ? 0 : flat[i - 3]) + v >> 1)) & 255)]]), 'with transparency': png(6, 8, [[0, ...R, 255, ...R, 255, ...B, 255, ...B, 255], [0, ...R, 255, ...R, 255, ...B, 255, ...B, 255]]),
    '16 bits': png(2, 16, Array(2).fill([0, ...flat.flatMap((v) => [v, 0])])), 'palette of 8': png(3, 8, Array(2).fill([0, 0, 0, 1, 1]), plte), 'palette of 1': png(3, 1, Array(2).fill([0, 0b00110000]), plte),
  })) assert.deepEqual([...T.decode(file).rgb], want, name);
  assert.deepEqual([...T.decode(png(0, 2, Array(2).fill([0, 0b00011011]))).rgb].filter((_, i) => i % 3 === 0), [0, 85, 170, 255, 0, 85, 170, 255], 'greys of 2 bits');
  for (const bad of [null, Buffer.from('no'), picture(4, 2).subarray(0, 50)]) assert.deepEqual(T.describe(bad), { none: true });
});

test('27: the image itself goes only where Claude Code draws it, and never larger than it takes', () => {
  for (const env of [{ KITTY_WINDOW_ID: '1' }, { TERM: 'xterm-kitty' }, { TERM: 'xterm-ghostty' }, { TERM_PROGRAM: 'ghostty' }]) assert.equal(T.draws(env), 'always', JSON.stringify(env));
  const iterm = (v) => T.draws({ TERM_PROGRAM: 'iTerm.app', TERM_PROGRAM_VERSION: v }); assert.deepEqual([iterm('3.5.0'), iterm('3.10.2'), iterm('4.0'), iterm('3.4.23')], ['fullscreen', 'fullscreen', 'fullscreen', '']);
  for (const env of [{}, { TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' }, { TERM_PROGRAM: 'vscode' }, { KITTY_WINDOW_ID: '1', TMUX: '/tmp/x' }]) assert.equal(T.draws(env), '', JSON.stringify(env));
  const own = picture(400, 240); assert.equal(T.describe(own, 'always').png, own.toString('base64'), 'a small one goes as it is');
  const noise = { width: 2600, height: 1500, rgb: crypto.randomBytes(2600 * 1500 * 3) }, large = T.describe(T.encode(noise), 'always'), sent = Buffer.from(large.png, 'base64');
  assert.ok(sent.length <= 2 * 1024 * 1024, `${sent.length}`); const small = T.decode(sent); assert.ok(small.width > 400 && Math.abs(small.width / small.height - 2600 / 1500) < 0.02, `${small.width}×${small.height}`);
});

test('27: each system reads its own clipboard, and with no program for it there is no image', () => {
  const of = (platform, env) => T.readers({ platform, env }).map(([program]) => program);
  assert.deepEqual([of('darwin', {}), of('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }), of('linux', { DISPLAY: ':0' }), of('linux', {})], [['osascript'], ['wl-paste', 'xclip'], ['xclip'], []]);
  const [, , bytes] = T.readers({ platform: 'darwin', env: {} })[0]; assert.deepEqual(bytes(Buffer.from('«data PNGf89504E470D0A1A0A»\n')), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 'what osascript answers');
  const none = path.join(base, 'empty'); fs.mkdirSync(none); assert.equal(T.fromClipboard({ platform: 'linux', env: { PATH: none, DISPLAY: ':0', WAYLAND_DISPLAY: 'w' } }), null);
});
// programs of a test are shell scripts, which Windows does not start
if (process.platform !== 'win32') test('27: the whole process: the program of the clipboard answers, and the image is said in one line with nothing left on disk', () => {
  const bin = path.join(base, 'bin'), image = path.join(base, 'copied.png'), at = path.join(base, 'work'), mac = process.platform === 'darwin'; fs.mkdirSync(bin); fs.mkdirSync(at); fs.writeFileSync(image, picture(400, 240));
  fs.writeFileSync(path.join(bin, mac ? 'osascript' : 'xclip'), mac ? `#!/bin/sh\nprintf '«data PNGf%s»\\n' "$(xxd -p "${image}" | tr -d '\\n' | tr a-f A-F)"\n` : `#!/bin/sh\ncat "${image}"\n`, { mode: 0o755 });
  const go = (PATH) => spawnSync(process.execPath, [path.join(MOD, 'hooks', 'thumb.mjs'), '1'], { cwd: at, encoding: 'utf8', env: { HOME: at, TMPDIR: at, PATH, DISPLAY: ':0', TERM: 'xterm-kitty' } });
  const o = JSON.parse(go(`${bin}:/usr/bin:/bin`).stdout); assert.deepEqual([o.width, o.height, o.draws, o.png], [400, 240, 'always', picture(400, 240).toString('base64')]);
  assert.deepEqual(JSON.parse(go(at).stdout), { none: true }); assert.deepEqual(fs.readdirSync(at), []);
});

test('27: an image whose mark goes takes its process with it, though the process says nothing more', async () => {
  Uint8Array.fromBase64 ??= (s) => new Uint8Array(Buffer.from(s, 'base64')); // the engine has it, and Node from 25
  const copy = path.join(base, 'follow.mts'); fs.copyFileSync(path.join(MOD, 'hooks', 'follow.ts'), copy); const { follow } = await import(pathToFileURL(copy).href);
  const alive = new Set(), seen = [], tick = () => new Promise((r) => setTimeout(r, 5));
  // a process that says its line in two pieces and then waits, as the painter does while nothing changes
  const start = async (id) => { alive.add(id); let end; const over = new Promise((r) => { end = r; }), line = `${JSON.stringify({ width: Number(id), height: 2, w: 1, h: 1, bgr: 'AAAA' })}\n`, pieces = [line.slice(0, 9), line.slice(9)];
    return { next: () => (pieces.length ? Promise.resolve({ value: { stream: 'stdout', text: pieces.shift() }, done: false }) : over.then(() => ({ done: true }))), return: async () => { alive.delete(id); end(); return { done: true }; }, [Symbol.asyncIterator]() { return this; } }; };
  const hear = follow((p) => seen.push(p?.width ?? null)), say = async (text) => { void hear(text, start); await tick(); };
  await say('mira [Image #1]'); await say('mira [Image #1] esto'); assert.deepEqual([[...alive], seen], [['1'], [null, 1]], 'one process for an image, whatever is typed after it');
  await say('[Image #1] [Image #2]'); assert.deepEqual([...alive], ['2']); await say('sin imagen'); assert.deepEqual([...alive], []); assert.deepEqual(seen, [null, 1, null, 2, null]);
});

// ---- the command ----
const SCRIPTS = path.join(ROOT, 'skills', 'waymark', 'scripts'), user = path.join(base, 'user');
const env = { ...process.env, WAYMARK_HOME: path.join(user, '.waymark'), WAYMARK_AGENTS_HOME: user, CLAUDE_CONFIG_DIR: '' }, at = path.join(user, '.claude', 'skills', 'waymark-image-thumbnail');
const cmd = (script, ...a) => { const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...a], { encoding: 'utf8', env, cwd: base }); return `${r.status} ${r.stdout}${r.stderr}`; };
test('24: it is off until the user asks for it; on and off touch only its own folder', () => {
  fs.mkdirSync(path.join(user, '.claude', 'skills', 'mia'), { recursive: true });
  assert.match(cmd('waymark.mjs', 'thumbnail'), /^0 .*\boff\b/); assert.ok(!fs.existsSync(at));
  assert.match(cmd('waymark.mjs', 'thumbnail', 'on'), /^0 .*next session/s);
  for (const f of ['.claude-plugin/plugin.json', 'hooks/hooks.json', 'hooks/register.tsx', 'hooks/follow.ts', 'hooks/thumb.ps1', 'hooks/thumb.mjs']) assert.equal(fs.readFileSync(path.join(at, f), 'utf8'), fs.readFileSync(path.join(MOD, f), 'utf8'), f);
  assert.match(cmd('waymark.mjs', 'thumbnail'), /\bon\b/);
  fs.writeFileSync(path.join(at, 'hooks', 'thumb.ps1'), 'viejo'); cmd('thumbnail.mjs', '--refresh');
  assert.equal(fs.readFileSync(path.join(at, 'hooks', 'thumb.ps1'), 'utf8'), fs.readFileSync(path.join(MOD, 'hooks', 'thumb.ps1'), 'utf8'), 'an update brings the new one to who has it on');
  assert.match(cmd('uninstall.mjs'), /thumbnail/); cmd('waymark.mjs', 'thumbnail', 'off');
  assert.ok(!fs.existsSync(at)); assert.ok(fs.existsSync(path.join(user, '.claude', 'skills', 'mia')));
  cmd('thumbnail.mjs', '--refresh'); assert.ok(!fs.existsSync(at), 'and to nobody else'); assert.doesNotMatch(cmd('uninstall.mjs'), /thumbnail/);
});

// ---- the image of a task, beside its order ----
test('24: an image sent in a task is kept beside its order, once, on this machine only', async () => {
  const { writeOrder, cleanCopy, openOrders } = await import(pathToFileURL(path.join(SCRIPTS, 'lib', 'order.mjs')).href), { imagesIn } = await import(pathToFileURL(path.join(SCRIPTS, 'transcript.mjs')).href);
  const image = (data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }), say = (content, more = {}) => ({ type: 'user', message: { role: 'user', content }, ...more });
  const images = imagesIn([say([{ type: 'text', text: 'mira' }, image(PNG)]), say([image(PNG)]), say([{ type: 'tool_result', tool_use_id: 'x', content: [image('AAAA')] }]), say([image('BBBB')], { isSidechain: true })]);
  assert.equal(images.length, 2, 'the user\'s, not what a tool read');
  const d = path.join(base, 'orders'), id = '2027-01-01 · T3', go = (x = {}) => writeOrder(d, { id, prompts: ['mira la captura'], images, ...x }), file = path.join(d, 'orders', '2027-01-01-T3-1.png');
  const first = go().text; assert.match(first, /\*\*Imágenes\*\*\n- 2027-01-01-T3-1\.png/);
  assert.deepEqual(fs.readFileSync(file), Buffer.from(PNG, 'base64')); assert.ok(!fs.existsSync(path.join(d, 'orders', '2027-01-01-T3-2.png')), 'the same one is kept once');
  assert.equal(go({ images: [] }).text, first, 'and stays when the order is written again'); assert.equal(go().text, first);
  assert.doesNotMatch(cleanCopy(d, id), /Imágenes|\.png/, 'the copy for the project has none'); assert.equal(openOrders(d).length, 1);
  const old = new Date(Date.now() - 40 * 86400000); fs.utimesSync(file, old, old);
  writeOrder(d, { id: '2027-01-01 · T4', prompts: ['otra'], images: [{ type: 'image/png', data: 'AAAABBBB' }] }); assert.ok(!fs.existsSync(file), 'after a month it goes');
});
