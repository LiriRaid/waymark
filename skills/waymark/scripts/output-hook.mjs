#!/usr/bin/env node
// Waymark · the output link of the chain (docs/adr/0102). Registered by install-hooks.mjs as Claude Code's PostToolUse for Bash, PowerShell and Read: it answers
// with a shorter output (`updatedToolOutput`) when that loses nothing the task needs. It is a script of its own because it runs after every one of those calls:
// it loads four small files and starts no process. It stops nothing, and whatever it cannot read it leaves as it was.
//   - a check that passed (tests, build, lint): its summary and every line that may name a problem;
//   - a long file opened whole: its first lines and its map; a big diff: the files that fit and where the rest is;
//   - lines the conversation already holds, of a file that has not changed: not again.
// The same call sent again enters whole (over 30,000 characters only its file does), so a cut never leaves the agent without what it needs. It is not offered in a map
// or a diff: in real sessions the offer alone made the agent repeat the call, and the task grew instead of shrinking. A call that failed is not touched (the agent takes no
// other output for it), nor a subagent's. WAYMARK_TRIM=0 turns it off.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isGate, trimGate, saysFailed, isDiff, trimDiff, outline, mapText, canMap, head, MAP_OVER } from './lib/trim.mjs';
import { readState, writeState, keepOutput, forgetOutputs, outputsRoot } from './lib/outputs.mjs';
import { norm } from './lib/paths.mjs';

export { forgetOutputs };
const REPEAT_OVER = 1500; // under this, saying that it is a repetition costs as much as repeating it
const answer = (output, context = '') => ({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: output, ...(context ? { additionalContext: context } : {}) } });
const ONE_FILE = /^\s*(?:cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)\s*(?:&&|;)\s*)?(?:cat|type|Get-Content(?:\s+-Raw)?(?:\s+-(?:Literal)?Path)?)\s+("[^"]+"|'[^']+'|[^\s|;&<>*]+)\s*$/i;
const LOOKS = /^\s*(?:cd\s+(?:"[^"]+"|\S+)\s*(?:&&|;)\s*)?(?:cat|head|tail|sed\s+-n|type|Get-Content|grep|rg|git\s+(?:diff|show|log|grep))\b/i;
const bare = (s) => String(s || '').replace(/^["']|["']$/g, '').replace(/^\/([a-z])\//i, '$1:/');
const stampOf = (file) => { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; };
const again = 'send the same call again and it comes whole'; // offered only where the text itself may be gone (a summary, a rewind)

// The ranges read of a file, joined; and whether they hold another.
const join = (ranges, [a, b]) => { const out = []; for (const r of [...ranges, [a, b]].sort((x, y) => x[0] - y[0])) { const last = out.at(-1); if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]); else out.push([...r]); } return out; };
const holds = (ranges, a, b) => ranges.some(([x, y]) => x <= a && b <= y);

function trimRead(hook, state) {
  const r = hook.tool_response, f = r?.file, input = hook.tool_input || {};
  if (r?.type !== 'text' || typeof f?.content !== 'string' || !f.filePath) return null;
  const file = path.resolve(hook.cwd || '.', f.filePath), key = norm(file), stamp = stampOf(file), from = f.startLine || 1, to = from + f.content.split('\n').length - 1;
  if (norm(file).startsWith(norm(outputsRoot()))) return null; // what was cut, being read: never cut again
  const known = state.reads[key]?.stamp === stamp ? state.reads[key].ranges : [], ask = `${key}:${stamp}:${from}:${to}`;
  const entered = (a, b) => { state.reads[key] = { stamp, ranges: join(known, [a, b]) }; };
  if (state.asked[ask]) { entered(from, to); return null; }
  if (f.content.length > REPEAT_OVER && holds(known, from, to)) {
    state.asked[ask] = 1;
    const content = f.content.split('\n').slice(0, 2).join('\n').slice(0, 300);
    return answer({ ...r, file: { ...f, content, numLines: content.split('\n').length } }, `Waymark: lines ${from}-${to} of ${path.basename(file)} are already in this conversation, read before, and the file has not changed, so only the first are repeated. Use them from there; if you no longer have them, ${again}.`);
  }
  if (input.offset || input.limit || f.content.length <= MAP_OVER || !canMap(file)) { entered(from, to); return null; }
  const text = fs.readFileSync(file, 'utf8'), rows = outline(text, file), map = mapText(rows), start = head(f.content);
  if (!rows.length || start === null || map.length + start.length > f.content.length * 0.5) { entered(from, to); return null; }
  state.asked[ask] = 1;
  const n = start.split('\n').length;
  entered(1, n);
  return answer({ ...r, file: { ...f, content: start, numLines: n } }, `Waymark: ${path.basename(file)} has ${text.split('\n').length} lines (${Math.round(text.length / 1000)}k characters), so its first ${n} enter and this is the map of the rest. Read the pieces your task needs with offset and limit, several together.\n${map}`);
}

function trimShell(hook, state) {
  const r = hook.tool_response, command = String(hook.tool_input?.command || '');
  if (typeof r?.stdout !== 'string' || r.isImage || r.interrupted) return null;
  const saved = r.persistedOutputPath || null; // over 30,000 characters the agent keeps the output in a file and shows 2 KB of it
  const cut = (body, file) => { const { persistedOutputPath, persistedOutputSize, ...rest } = r; return answer({ ...rest, stdout: body(file.replace(/\\/g, '/')) }); };
  const whole = () => (saved && fs.statSync(saved).size < 20e6 ? fs.readFileSync(saved, 'utf8') : saved ? null : r.stdout);
  const kept = (text) => saved || keepOutput(hook.session_id, hook.tool_use_id || createHash('sha256').update(text).digest('hex').slice(0, 16), text);
  if (isGate(command)) {
    const text = whole(), short = text && (saved || !saysFailed(text)) && trimGate(text); // a failed one enters whole, unless the agent would show 2 KB of it
    return short ? cut((file) => `Waymark: a check of ${text.length} characters. ${short.only ? 'Every line that is not a passed test is below; only passed tests were left out, so there is nothing to look for in the rest' : 'Below: its start, its summary and every line that may name a problem'}. Whole in ${file}\n${short.text}`, kept(text)) : null;
  }
  if (!(LOOKS.test(command) || isDiff(command)) || r.stdout.length <= REPEAT_OVER) return null;
  const id = createHash('sha256').update(r.stdout).digest('hex').slice(0, 16);
  if (state.asked[id] && !saved) { state.texts[id] = 1; return null; }
  if (state.texts[id] && !saved) {
    state.asked[id] = 1;
    return answer({ ...r, stdout: `Waymark: this is the same text, character by character, that an earlier command of this conversation printed (${r.stdout.split('\n').length} lines). Use it from there; if you no longer have it, ${again}. It starts:\n${r.stdout.split('\n').slice(0, 3).join('\n').slice(0, 400)}` });
  }
  if (isDiff(command)) {
    const text = whole(), short = text && trimDiff(text, isDiff(command));
    if (short) { state.asked[id] = 1; return cut((file) => `Waymark: a diff of ${text.length} characters: the files that fit are here whole, and of the others you have the size of the change. Read the ones your task needs with offset and limit in ${file}, at the lines each one says.\n${short}`, kept(text)); }
  }
  const one = command.match(ONE_FILE), name = one && bare(one[2]);
  if (one && canMap(name) && r.stdout.length > MAP_OVER) {
    const text = whole(), rows = text ? outline(text, name) : [], map = mapText(rows), start = text && head(text);
    if (rows.length && start && map.length + start.length < text.length * 0.5) {
      state.asked[id] = 1;
      return cut(() => `Waymark: ${name} has ${text.split('\n').length} lines (${Math.round(text.length / 1000)}k characters): its first lines and the map of the rest. Read the lines you need of it, several ranges together.\n${start}\n…\n${map}`, '');
    }
  }
  if (!saved) state.texts[id] = 1;
  return null;
}

// → what Claude Code reads (the new output, and a line about it), or null to leave the output as it is.
export function trimOutput(hook) {
  if (process.env.WAYMARK_TRIM === '0' || hook?.agent_id || !hook?.tool_response || typeof hook.tool_response !== 'object') return null;
  const state = readState(hook.session_id), before = JSON.stringify(state);
  const out = hook.tool_name === 'Read' ? trimRead(hook, state) : /^(Bash|PowerShell)$/.test(hook.tool_name) ? trimShell(hook, state) : null;
  if (out) state.cuts = (state.cuts || 0) + 1;
  if (JSON.stringify(state) !== before) writeState(hook.session_id, state);
  return out;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const [{ readStdin }, { tagLatency }, { PROBE_OK, logHookError }] = await Promise.all([import('./lib/stdin.mjs'), import('./lib/latency.mjs'), import('./provenance/project.mjs')]);
  readStdin((input) => {
    let hook = null;
    try { hook = JSON.parse(input); } catch { return; }
    try {
      if (hook.waymark_probe) { process.stdout.write(PROBE_OK); return; }
      tagLatency(hook, hook.cwd);
      const out = trimOutput(hook);
      if (out) process.stdout.write(JSON.stringify(out));
    } catch (e) { logHookError('output-hook', e); }
  });
}
