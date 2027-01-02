// What a session would show as pending and is already done (docs/adr/0119). An open task leaves by itself when all it waited for was its delivery and a release holds its commits, or
// when a later task took up every step it had left. The handoff of a finished task goes once its release is out and another task closed after it. Git is asked only when one of
// them may leave, so a project with nothing open pays nothing.
import fs from 'node:fs';
import path from 'node:path';
import { git } from '../lib/git.mjs';
import { base, idOrder } from './ids.mjs';
import { aprendidoOf, dropTaskLines, openTaskIds } from './taskmd.mjs';
import { readRelay, relayFile } from './relay.mjs';

const learnedOf = (r) => aprendidoOf(String(r?.cierre || '').replace(/\*\*|__/g, ''));
// The numbered steps of an Aprendido: "✔1 la API · ▶2 la pantalla · 3 los tests". → [{ done, text }]
function stepsOf(text) {
  const from = text.search(/[✔✘▶]\s*\d/);
  return from < 0 ? [] : text.slice(from).split(/\s+·\s+/).map((s) => s.match(/^([✔✘▶]?)\s*\d{1,2}\s+(.+)$/)).filter(Boolean).map((m) => ({ done: m[1] === '✔', text: m[2].trim().toLowerCase().replace(/[.`]+$/, '') }));
}
// The words of a delivery, and nothing else: "push, CI en verde, PR a `develop` y `main`, firma y tag".
const DELIVERY = /(?<![\p{L}\d])(?:commits?|push|subir(?:lo|la)?|prs?|pull requests?|ci|en verde|green|firmar?|sign|tags?|etiqueta|publicar(?:lo|la)?|publicaci[oó]n|publish|release|merge|fusionar(?:lo|la)?|npm|develop|main|master|a|al|en|y|de|del|la|el|los|las|con|to|and|the|in|on)(?![\p{L}\d])/giu;
function onlyDelivery(text) {
  const left = text.match(/(?:^|[;.·]\s*)(?:sigue|siguiente|falta|pendiente|next)\s*:\s*([^]+)$/i)?.[1];
  return !!left && !stepsOf(text).some((s) => !s.done) && !left.replace(DELIVERY, '').replace(/[\s,.;`'"·+/()-]/g, '');
}

// The newest release of the repo, and the tasks and commits it holds since `from` (ms). → { name, at, has(rec) } or null
function release(root, from) {
  const run = (...a) => { const r = git(root, a, { encoding: 'utf8', timeout: 3000 }); return r.status === 0 ? String(r.stdout) : ''; };
  const newest = run('for-each-ref', 'refs/tags', '--sort=-creatordate', '--format=%(creatordate:unix) %(refname:short)').split('\n').map((l) => l.match(/^(\d+) (v?\d+\.\d+\S*)$/)).find(Boolean);
  if (!newest || newest[1] * 1000 < from) return null;
  const rows = run('log', `--since=${new Date(from - 86400000).toISOString()}`, '--format=%H%x09%(trailers:key=Waymark-Task,valueonly,separator=%x2C)', `refs/tags/${newest[2]}`).split('\n').map((l) => l.split('\t'));
  const shas = new Set(rows.map(([h]) => h)), ids = new Set(rows.flatMap(([, t]) => String(t || '').split(',').map((x) => x.trim())).filter(Boolean));
  return { name: newest[2], at: newest[1] * 1000, has: (r) => ids.has(r.id) || (r.commits || []).some((c) => shas.has(c)) };
}

// Takes them out (a line goes to history.md; the record stays as it is). → { closed: [{ id, why }], relay: the ID whose handoff went, or '' }
export function settle(home, records) {
  const none = { closed: [], relay: '' };
  if (!home?.dir || home.legacy) return none;
  const open = openTaskIds(home), text = readRelay(home), relayId = text.match(/^Relevo de (\d{4}-\d\d-\d\d · T\d+[a-z]?)/)?.[1] || '';
  if (!open.length && !relayId) return none;
  const last = new Map(records.filter((r) => r.id).map((r) => [r.id, r])), at = (r) => Date.parse(r.at) || 0, closed = [];
  const later = (r) => [...last.values()].filter((x) => at(x) > at(r) && base(x.id) !== base(r.id));
  const waits = [];
  for (const id of open) {
    const r = last.get(id);
    if (!r) continue;
    const learned = learnedOf(r), left = stepsOf(learned).filter((s) => !s.done);
    const heir = left.length && later(r).find((x) => { const own = stepsOf(learnedOf(x)); return left.every((s) => own.some((o) => o.text === s.text || o.text.startsWith(`${s.text},`))); });
    if (heir) closed.push({ id, why: `goes on in ${heir.id}` });
    else if (onlyDelivery(learned)) waits.push(r);
  }
  const mine = last.get(relayId), finished = mine && /^hecho\b/.test(mine.outcome?.result || '') && !open.includes(relayId) && later(mine).length > 0;
  let relay = closed.some((c) => c.id === relayId) ? relayId : '';
  if (waits.length || finished) {
    const out = release(home.root, Math.min(...[...waits, ...(finished ? [mine] : [])].map(at)));
    for (const r of waits) if (out && out.at > at(r) && out.has(r)) { closed.push({ id: r.id, why: `published in ${out.name}` }); if (r.id === relayId) relay = relayId; }
    if (finished && out && out.at > at(mine) && out.has(mine)) relay = relayId;
  }
  closed.sort((a, b) => idOrder(a.id).localeCompare(idOrder(b.id)));
  if (closed.length) dropTaskLines(home, closed.map((c) => c.id), closed.map((c) => `${c.id} ${c.why}`).join('; '));
  if (relay) fs.rmSync(relayFile(home), { force: true });
  return { closed, relay };
}
