// Waymark · how much a task adds to the conversation, by level, measured on this machine (docs/adr/0102): the end-of-turn hook notes each closed task and
// the prompt hook says, before a new one starts, whether it fits. And the size a conversation should not pass, which the user can set.
import path from 'node:path';
import { waymarkHome } from './paths.mjs';
import { read, readJson, writeJson } from './fs.mjs';

const LAST = 20, ENOUGH = 5;
const USUAL = { 1: 10000, 2: 60000, 3: 160000 }; // medians of 558 recorded tasks (bench/context.mjs, 2026-12-30), until this machine has its own
const file = () => path.join(waymarkHome(), 'growth.json');
export function noteGrowth(level, from, to) {
  if (!USUAL[level] || !(from > 0) || !(to > from)) return; // it ended with less: the conversation was summarized in between
  const all = readJson(file(), {}) || {};
  all[level] = [...(all[level] || []), to - from].slice(-LAST);
  writeJson(file(), all);
}
// → { tokens: the median, tasks: how many it comes from (0: the usual one) }.
export function growthOf(level) {
  const xs = [...(readJson(file(), {})?.[level] || [])].sort((a, b) => a - b), m = xs.length >> 1;
  return xs.length < ENOUGH ? { tokens: USUAL[level] || 0, tasks: 0 } : { tokens: xs.length % 2 ? xs[m] : Math.round((xs[m - 1] + xs[m]) / 2), tasks: xs.length };
}
// "Context limit: 250k", or "Context limit (opus): 400k" for the models whose name holds that word, in ~/.waymark/preferences.md.
export const LIMIT = 300000;
export function contextLimit(model = '') {
  const lines = [...read(path.join(waymarkHome(), 'preferences.md')).matchAll(/^[ \t]*(?:[-*][ \t]*)?Context limit(?:[ \t]*\(([^)]+)\))?:[ \t]*(\d+)[ \t]*k\b/gim)];
  const hit = lines.find((m) => m[1] && String(model || '').toLowerCase().includes(m[1].trim().toLowerCase())) || lines.find((m) => !m[1]);
  return hit ? Number(hit[2]) * 1000 : LIMIT;
}
