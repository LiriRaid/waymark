// How a task is named where a person or an agent reads a list (docs/adr/0119): by what it did. The record keeps the ask whole.
import { ID } from './ids.mjs';

// What the app writes as a message of the user: a notice, no question of theirs.
export const appNotice = (prompt) => /^\s*<(?:side-sessions-event|ci-monitor-event)\b/.test(String(prompt || ''));
// The context the app puts before the task of a session that another one started.
const BACKGROUND = /^\s*Background \(from the session that started this one\)/;
const TITLE = new RegExp(`^[ \\t]*##\\s*Cierre\\s*·\\s*${ID.source}\\s*·\\s*(.+)$`, 'm');
const LEARNED = /^[ \t]*(?:[-*][ \t]*)?Aprendido:[ \t]*([^\n←;]+)/im;

// The title of its close; else the ask; else, when the ask is only that context, what it learned.
export function titleOf(rec) {
  const close = String(rec?.cierre || '').replace(/\*\*|__/g, ''), title = close.match(TITLE)?.at(-1)?.trim();
  if (title) return title;
  const ask = String(rec?.prompt || '');
  return BACKGROUND.test(ask) ? close.match(LEARNED)?.[1].trim() || 'tarea que empezó otra sesión' : ask;
}
