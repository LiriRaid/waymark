// Waymark · what this conversation already holds of the files it read, and the whole text of what was cut (docs/adr/0102): one folder per session in
// ~/.waymark/outputs, deleted after OUTPUT_DAYS. It never leaves the machine; the agent's own transcript keeps the same.
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome } from './paths.mjs';
import { readJson } from './fs.mjs';

export const OUTPUT_DAYS = 7;
export const outputsRoot = () => path.join(waymarkHome(), 'outputs');
const dirOf = (session) => path.join(outputsRoot(), String(session || 'unknown').replace(/[^\w.-]/g, '_').slice(0, 60));
const stateFile = (session) => path.join(dirOf(session), 'state.json');
export const readState = (session) => ({ reads: {}, texts: {}, asked: {}, ...readJson(stateFile(session), {}) });
// Two hooks of calls sent together may write at once: the file is replaced whole, and the worst is a reading not remembered.
export function writeState(session, state) {
  const file = stateFile(session), tmp = `${file}.${process.pid}`;
  if (!fs.existsSync(path.dirname(file))) { cleanOutputs(); fs.mkdirSync(path.dirname(file), { recursive: true }); }
  fs.writeFileSync(tmp, JSON.stringify(state));
  try { fs.renameSync(tmp, file); } catch { try { fs.unlinkSync(tmp); } catch {} }
}
export function keepOutput(session, id, text) {
  const file = path.join(dirOf(session), `${String(id || Date.now()).replace(/[^\w-]/g, '_').slice(-40)}.txt`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode: 0o600 });
  return file.replace(/\\/g, '/');
}
// The conversation was summarized or cleared: it holds none of it any more.
export function forgetOutputs(session) { try { fs.unlinkSync(stateFile(session)); } catch {} }
export function cleanOutputs(now = Date.now()) {
  let dirs = [];
  try { dirs = fs.readdirSync(outputsRoot()); } catch { return; }
  for (const d of dirs) try { const p = path.join(outputsRoot(), d); if (now - fs.statSync(p).mtimeMs > OUTPUT_DAYS * 86400000) fs.rmSync(p, { recursive: true, force: true }); } catch {}
}
