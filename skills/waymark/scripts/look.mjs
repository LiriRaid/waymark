// Waymark · look: the eyes where there is no ego, no browser panel and no Playwright (docs/adr/0085). It drives the Chrome, Edge or Chromium already on the machine
// through its DevTools protocol, with nothing installed: opens a local page, clicks if asked, and prints what each element measures. A clean temporary profile: it
// never sees the user's sessions, so a page that needs a login says so by its address. Only the local host opens.
//   waymark.mjs look <http://localhost:…> --select "<css>" [--select …] [--click "<css>"] [--width 390] [--height 844] [--shot <file.png>] [--timeout <ms>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { whereTo } from './eyes.mjs';
import { chromiumPath, profileBase } from './lib/chromium.mjs';

export function parseLook(args) {
  const o = { url: null, select: [], click: null, width: 1280, height: 800, shot: null, timeout: 30000 };
  for (let i = 0; i < args.length; i++) {
    const m = String(args[i]).match(/^--(select|click|width|height|shot|timeout)(?:=([\s\S]*))?$/);
    if (!m) { if (!String(args[i]).startsWith('--')) o.url ??= args[i]; continue; }
    const v = m[2] ?? args[++i];
    if (v === undefined) continue;
    if (m[1] === 'select') o.select.push(v); else if (m[1] === 'timeout') o.timeout = Math.min(120000, Math.max(1000, Number(v) || o.timeout)); else if (/width|height/.test(m[1])) o[m[1]] = Math.min(4000, Math.max(200, Number(v) || o[m[1]])); else o[m[1]] = v;
  }
  return o;
}
// Why a look cannot run, or null.
export function lookRefusal(o, { chrome, socket = typeof WebSocket !== 'undefined' } = {}) {
  if (!o.url) return 'name the local page: look http://localhost:<port>/<path> --select "<css>"';
  if (!/^https?:/i.test(o.url) || whereTo(o.url) !== 'local') return 'only a page of the local dev server opens here (localhost, 127.0.0.1, *.localhost, *.test)';
  if (!o.select.length && !o.click) return 'nothing to measure: add --select "<css>" (or --click "<css>")';
  if (!chrome) return 'no Chrome, Edge or Chromium was found on this machine';
  if (!socket) return `this needs Node 22 or newer (running ${process.version})`;
  return null;
}

// Runs in the page: what an element measures and says.
const MEASURE = (list) => `(${((selectors) => selectors.map((s) => {
  let all; try { all = [...document.querySelectorAll(s)]; } catch { return { select: s, error: 'not a valid selector' }; }
  const e = all[0];
  if (!e) return { select: s, count: 0 };
  const r = e.getBoundingClientRect(), c = getComputedStyle(e), n = (x) => Math.round(x * 100) / 100;
  return { select: s, count: all.length, x: n(r.x), y: n(r.y), width: n(r.width), height: n(r.height), visible: r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none' && c.opacity !== '0',
    color: c.color, background: c.backgroundColor, font: `${c.fontSize} ${c.fontWeight}`, padding: c.padding, text: (e.innerText || e.value || '').trim().slice(0, 120) };
})).toString()})(${JSON.stringify(list)})`;

// A closed socket drops what it is given without a word: from then on every `send` is refused at once, as is what was still waiting.
export function connect(url) {
  const ws = new WebSocket(url), waiting = new Map(), heard = [];
  const open = () => ws.readyState === WebSocket.OPEN, gone = () => new Error('the browser closed');
  let id = 0;
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); if (d.error) w?.reject(new Error(d.error.message)); else w?.resolve(d.result); } else heard.push(d); });
  ws.addEventListener('close', () => { for (const w of waiting.values()) w.reject(gone()); waiting.clear(); });
  return new Promise((resolve, reject) => {
    ws.addEventListener('error', () => reject(new Error('the browser did not accept the connection')));
    ws.addEventListener('open', () => resolve({ heard, open, close: () => ws.close(), send: (method, params = {}, sessionId) => new Promise((res, rej) => { if (!open()) return rej(gone()); waiting.set(++id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }) }));
  });
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Ends the browser this look opened. On Windows its whole tree at once, by its pid while it still runs (so the pid is its own): ended alone, or slow to
// close, its renderers go on by themselves and hold the profile, some for over a minute. The profile is thrown away: nothing is lost by not asking it.
export async function endBrowser(child, page = null) {
  if (process.platform === 'win32' && child.pid && child.exitCode === null) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 });
  else try { await Promise.race([page?.send('Browser.close'), pause(2000)]); } catch {}
  page?.close();
  if (child.exitCode === null) await Promise.race([new Promise((r) => child.once('exit', r)), pause(3000)]);
  if (child.exitCode === null) child.kill();
}

// Deletes the profile, trying again until `limit` ms: on Windows an ended process lets its files go a moment later, and rmSync's maxRetries does not wait
// there (Node 24 answers EPERM at once).
export async function removeProfile(dir, limit = 60000) {
  for (const until = Date.now() + limit; ; await pause(200)) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch { if (Date.now() >= until) return; }
  }
}

const START = 20000; // what the browser has to start, whatever the page's limit
// → { url, elements, clicked, errors, shot }
export async function look(o, { chrome = chromiumPath(), timeout = 30000 } = {}) {
  const profile = fs.mkdtempSync(path.join(profileBase(chrome), 'wm-look-'));
  const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore', windowsHide: true, env: { ...process.env, TEMP: profile, TMP: profile } }); // what it downloads to the temp folder of Windows goes with the profile
  let page = null;
  try {
    let ended = null;
    child.on('error', (e) => { ended = e.message; }); child.on('exit', (c) => { ended ??= `code ${c}`; });
    // the browser writes the port it took in its profile; on Windows its launcher prints nothing a pipe can read
    let endpoint = null;
    for (const limit = Date.now() + START; !endpoint; await pause(50)) {
      try { const [port, at] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (port && at) { endpoint = `ws://127.0.0.1:${port.trim()}${at.trim()}`; break; } } catch {}
      if (ended !== null && process.platform !== 'win32') throw new Error(`the browser ended (${ended})`);
      if (Date.now() > limit) throw new Error(`the browser did not start in time${ended !== null ? ` (${ended})` : ''}`);
    }
    page = await connect(endpoint);
    const until = Date.now() + timeout; // the limit is the page's: a busy machine may take seconds to start the browser
    const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await page.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p) => page.send(m, p, sessionId), run = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || 'the page threw'); return r.result.value; };
    for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`);
    await send('Emulation.setDeviceMetricsOverride', { width: o.width, height: o.height, deviceScaleFactor: 1, mobile: o.width < 768 });
    // a host that never answers holds the navigation for as long as the system waits for it (21 s on Windows): the look's own limit ends it first
    let late; const nav = await Promise.race([send('Page.navigate', { url: o.url }), new Promise((r) => { late = setTimeout(r, Math.max(0, until - Date.now()), { errorText: 'no answer in time' }); })]).finally(() => clearTimeout(late));
    if (nav.errorText) throw new Error(`${o.url} did not open (${nav.errorText}): is the dev server running?`);
    // ready: the document loaded, what is asked for is there, and its boxes stopped moving; a page that is changing may refuse a question, a closed browser ends the wait
    const settle = async (wanted) => { let last = ''; while (Date.now() < until) { const now = await run(`document.readyState==='complete'?JSON.stringify(${JSON.stringify(wanted)}.map(s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})):''`).catch((e) => { if (!page.open()) throw e; return ''; }); if (now && now === last && !now.includes('null')) return true; last = now; await pause(250); if (Date.now() > until - timeout * 0.6 && now && now === last) return false; } return false; };
    await settle(o.click ? [o.click] : o.select);
    const local = async () => { const now = await run('location.href'); if (whereTo(now) !== 'local') throw new Error('the page went to another host: only the local dev server is looked at'); return now; };
    await local();
    let clicked;
    if (o.click) {
      const at = await run(`(()=>{const e=document.querySelector(${JSON.stringify(o.click)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      clicked = !!at;
      if (at) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 }); await pause(300); await settle(o.select.length ? o.select : [o.click]); }
    }
    const url = await local(), elements = await run(MEASURE(o.select.length ? o.select : [o.click]));
    if (o.shot) { const { data } = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(path.resolve(o.shot)), { recursive: true }); fs.writeFileSync(o.shot, Buffer.from(data, 'base64')); }
    const errors = page.heard.filter((d) => d.method === 'Runtime.exceptionThrown' || (d.method === 'Log.entryAdded' && d.params.entry.level === 'error')).map((d) => String(d.params.exceptionDetails?.exception?.description || d.params.entry?.text || '').split('\n')[0].slice(0, 200));
    return { url, elements, ...(o.click ? { clicked } : {}), errors, ...(o.shot ? { shot: o.shot } : {}) };
  } finally {
    await endBrowser(child, page);
    await removeProfile(profile);
  }
}
// What the command prints: the address first (the end-of-turn hook reads there a page that landed on its login), then one line per element.
export async function main(args) {
  const o = parseLook(args), chrome = chromiumPath(), no = lookRefusal(o, { chrome });
  if (no) { console.error(`look: ${no}`); return 1; }
  try {
    const r = await look(o, { chrome, timeout: o.timeout });
    console.log([r.url, ...(r.clicked === undefined ? [] : [`click ${o.click}: ${r.clicked ? 'done' : 'the element was not found'}`]), ...r.elements.map((e) => JSON.stringify(e)), `console errors: ${r.errors.length}${r.errors.length ? ` · ${r.errors.slice(0, 5).join(' · ')}` : ''}`, ...(r.shot ? [`capture: ${r.shot}`] : [])].join('\n'));
    return r.clicked === false || !r.elements.some((e) => e.count > 0) ? 1 : 0;
  } catch (e) { console.error(`look: ${e.message}`); return 1; }
}
