// browser-verify · a walk of many steps in one round of ego (docs/adr/0087): `walk` runs the steps it is given, `tour` finds them by itself. Each step acts, waits until the screen is still (two captures alike, so it also works for a
// canvas or a page inside a frame), keeps its capture and prints one line with the text that is new on the screen, so a capture is opened only for what must be seen. A step that fails says why and the walk goes on: one round and one reading for many screens.
//   const { walk } = await import('file:///<skills-dir>/browser-verify/scripts/walk.mjs');
//   await walk(page, [{ name: 'Turnos', click: 'text=Turnos' }, { name: 'Celda', at: [640, 380] }, { name: 'Nuevo', do: async (p) => p.fill('#q', 'a'), until: 'text=Total' }], { dir: 'C:/…/walk' });
import fs from 'node:fs';
import path from 'node:path';

const LINE = 150;
// The words on the screen, from ego's own snapshot (frames included), and those a step brought.
const wordsOf = (snap) => [...String(snap || '').matchAll(/^\s*text "(.*)"\s*$/gm)].map((m) => m[1].trim()).filter(Boolean);
const snapshot = async (page) => { try { return String(await page.snapshot({ scope: 'full_page' })); } catch { return ''; } };
const brought = (now, before) => { const old = new Set(before), t = now.filter((w) => !old.has(w)).join(' | '); return t.length > LINE ? `${t.slice(0, LINE - 1)}…` : t; };

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const slug = (s) => String(s).normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'paso';

// Captures until two in a row are the same, or the limit. → milliseconds waited
async function still(page, file, { every, limit }) {
  const from = Date.now();
  let last = null;
  do {
    await page.screenshot({ path: file });
    const now = fs.readFileSync(file);
    if (last && now.equals(last)) break;
    last = now;
    await pause(every);
  } while (Date.now() - from < limit);
  return Date.now() - from;
}

// steps: { name, click: <target> | at: [x, y] | goto: <url> | do: async (page) => …, until?: <selector> }. → [{ name, ok, shot, ms, why? }]
export async function walk(page, steps, { dir, every = 250, limit = 8000, print = console.log } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  let seen = page.snapshot ? wordsOf(await snapshot(page)) : [];
  for (const [i, s] of steps.entries()) {
    const shot = path.join(dir, `${String(i + 1).padStart(2, '0')}-${slug(s.name)}.png`).replace(/\\/g, '/'), row = { name: s.name, ok: true, shot };
    try {
      if (s.goto) await page.goto(s.goto);
      else if (s.at) await page.mouse.click(s.at[0], s.at[1], { label: s.name });
      else if (s.click) await page.click(s.click);
      if (s.do) await s.do(page);
      if (s.until) await page.waitForSelector(s.until, { timeout: limit });
    } catch (e) { row.ok = false; row.why = String(e?.message || e).split('\n')[0].slice(0, 200); }
    try { row.ms = await still(page, shot, { every, limit }); } catch (e) { row.ok = false; row.why ||= String(e?.message || e).split('\n')[0].slice(0, 200); }
    if (page.snapshot) { const now = wordsOf(await snapshot(page)); row.text = brought(now, seen); seen = now; }
    out.push(row);
    print(`${row.ok ? '✔' : '✘'} ${i + 1} ${s.name} · ${row.ms ?? '?'} ms · ${shot}${row.why ? ` · ${row.why}` : ''}${row.text ? ` · nuevo: ${row.text}` : ''}`);
  }
  print(`${out.filter((r) => r.ok).length} de ${out.length} pasos · ${await page.url()}`);
  return out;
}

// What a tour never presses: it ends the session, or changes, sends or downloads something.
const RISKY = /elimin|borr|quitar|cerrar\s*sesi|salir|desconect|log-?\s?out|sign-?\s?out|delete|remove|descarg|download|export|enviar|send|pagar|pay|cancelar|unsubscribe/i;
const LOGIN = /\/(?:log-?in|sign-?in|auth|iniciar-sesion)(?:[/?#]|$)/i;
// The same screen with another record (/orders/7, /orders/8, a uuid) is visited once.
const shape = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '').replace(/\/(?:\d+|[\da-f]{8,}(?:-[\da-f]+)*)(?=\/|$)/gi, '/:id'); };
// The links and the tabs of a snapshot, each with its name: [{ name, url } | { name, tab }]
function entriesOf(snap, here) {
  const out = [], rows = String(snap).split('\n');
  rows.forEach((row, i) => {
    const m = row.match(/^(\s*)(anchor|link|tab|menuitem)\b.*?\[(.*)\]\s*$/);
    if (!m) return;
    const inside = []; for (const r of rows.slice(i + 1)) { if (r.search(/\S/) <= m[1].length) break; inside.push(r); }
    const loc = m[3].match(/loc=(role:\w+\[name="(?:[^"\\]|\\.)*"\]|[^\s,]+)/)?.[1], url = m[3].match(/url=(\S+?)(?:[,\]]|$)/)?.[1], name = loc?.match(/name="((?:[^"\\]|\\.)*)"/)?.[1] || wordsOf(inside.join('\n')).join(' ') || loc || '';
    if (RISKY.test(name) || (url && RISKY.test(url))) return;
    if (m[2] === 'tab' && loc) out.push({ name, tab: `loc=${loc}` });
    else if (url) { try { const u = new URL(url, here); if (u.origin === new URL(here).origin && !u.hash) out.push({ name, url: u.href }); } catch {} }
  });
  return out;
}
// From the page it is on, every screen its links reach in the same site and every tab in them, by itself. It only follows links and opens tabs. It stops at its limits and
// says what is left; called again with the same `dir` it goes on from there. → { seen, left }
//   await tour(page, { dir: 'C:/…/tour' });
export async function tour(page, { dir, max = 60, seconds = 90, every = 250, limit = 6000, print = console.log } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'tour.json'), end = Date.now() + seconds * 1000, start = await page.url();
  let st = { seen: [], left: [{ name: 'Inicio', url: start }], shapes: [] };
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const shapes = new Set(st.shapes), told = () => { st.shapes = [...shapes]; fs.writeFileSync(file, JSON.stringify(st)); };
  let round = 0, stop = '';
  const look = async (name, where, act) => {
    const n = st.seen.length + 1, shot = path.join(dir, `${String(n).padStart(2, '0')}-${slug(name)}.png`).replace(/\\/g, '/'), row = { n, name, where, ok: true, shot };
    try { await act(); await still(page, shot, { every, limit }); } catch (e) { row.ok = false; row.why = String(e?.message || e).split('\n')[0].slice(0, 160); }
    const snap = await snapshot(page);
    row.text = wordsOf(snap).join(' | ').slice(0, LINE); st.seen.push(row); round++;
    print(`${row.ok ? '✔' : '✘'} ${n} ${where} · ${shot}${row.why ? ` · ${row.why}` : ''} · ${row.text}`);
    return row.ok ? snap : '';
  };
  while (st.left.length && !stop) {
    if (round >= max || Date.now() > end) break;
    const next = st.left.shift();
    if (!next.tab) { if (shapes.has(shape(next.url))) continue; shapes.add(shape(next.url)); }
    const snap = await look(next.name, next.tab ? `${next.at} › ${next.name}` : next.name, async () => { if (next.tab) { if ((await page.url()) !== next.url) await page.goto(next.url); await page.click(next.tab); } else await page.goto(next.url); });
    const here = await page.url();
    if (LOGIN.test(here) && !LOGIN.test(start)) { stop = `pide iniciar sesión (${here})`; if (!next.tab) shapes.delete(shape(next.url)); st.left.unshift(next); break; }
    const found = entriesOf(snap, here), key = shape(here);
    // the tabs of this screen go first, each once; then the screens not queued yet
    st.left.unshift(...found.filter((f) => f.tab && !shapes.has(`${key} ${f.tab}`)).map((f) => { shapes.add(`${key} ${f.tab}`); return { ...f, url: here, at: next.at || next.name }; }));
    for (const f of found) if (f.url && !f.tab && !shapes.has(shape(f.url)) && !st.left.some((x) => !x.tab && shape(x.url) === shape(f.url))) st.left.push(f);
    told();
  }
  told();
  print(`Recorrido: ${st.seen.filter((r) => r.ok).length} vistas${st.seen.some((r) => !r.ok) ? `, ${st.seen.filter((r) => !r.ok).length} con fallo` : ''} · ${st.left.length ? `faltan ${st.left.length}: ${st.left.slice(0, 8).map((x) => x.name).join(', ')}${st.left.length > 8 ? '…' : ''}${stop ? ` · ${stop}` : ' · repite la misma llamada para seguir'}` : 'no falta ninguna'}`);
  return { seen: st.seen, left: st.left };
}
