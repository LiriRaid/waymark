// Waymark · `waymark suite` (docs/adr/0105): the project's whole suite, without waiting more than it must. The command is the one of memory.md → Quality gates; what the last
// run left (the code it ran, what failed, how long it took) is kept in ~/.waymark/suites.json, this machine only.
//   - the same code already passed → it says so and runs nothing (documentation is not code);
//   - something failed last time → those files first; still broken, the rest waits;
//   - a failure that passes with the same code is unstable: written down, never taken for mended;
//   - the few tests that take most of the time are named.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { waymarkHome, norm } from './paths.mjs';
import { read, readJson, writeJson } from './fs.mjs';
import { gateTable } from './card.mjs';
import { trimGate } from './trim.mjs';
import { runGate } from '../testigos.mjs';
import { runtimeCells, runtimeDir, runtimeEnv } from '../runtime.mjs';
import { failedFiles } from '../stop-hook.mjs';
import { projectHome } from '../provenance.mjs';

const stateFile = () => path.join(waymarkHome(), 'suites.json');
const LIMIT_MS = 60 * 60000, LONG_S = 180;
const NOT_CODE = /\.(?:md|mdx|txt|rst|adoc)$|^(?:docs|\.waymark|\.claude|\.agents)\//i;

// The code as it is now, committed or not: each file's blob, so a commit of the same content changes nothing. null outside a repository.
export function codeOf(root, cmd = '') {
  const git = (args, input) => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', input, timeout: 60000, maxBuffer: 256 * 1024 * 1024 }); return r.status === 0 ? r.stdout : null; };
  const index = git(['ls-files', '-s', '-z']), status = git(['status', '--porcelain=v1', '-z', '-uall', '--no-renames']);
  if (index === null || status === null) return null;
  const blobs = new Map(index.split('\0').filter(Boolean).map((l) => { const [meta, file] = l.split('\t'); return [file, meta.split(' ')[1]]; }));
  const touched = status.split('\0').filter(Boolean).map((l) => l.slice(3)), here = touched.filter((f) => { try { return fs.statSync(path.join(root, f)).isFile(); } catch { return false; } });
  for (const f of touched) blobs.delete(f);
  if (here.length) { const hashes = (git(['hash-object', '--stdin-paths'], here.join('\n') + '\n') || '').trim().split('\n'); if (hashes.length !== here.length) return null; here.forEach((f, i) => blobs.set(f, hashes[i])); }
  const lines = [...blobs].filter(([f]) => !NOT_CODE.test(f)).map(([f, h]) => `${f} ${h}`).sort();
  return createHash('sha256').update(`${cmd}\n${process.versions.node}\n${lines.join('\n')}`).digest('hex');
}

// The same runner with only these files, or null when it takes none by name (Karma, a package script).
export function onlyFiles(cmd, files) {
  const c = String(cmd).trim();
  if (!files.length || !/^(?:(?:npx|pnpm(?:\s+exec)?|yarn|bunx|bundle\s+exec|poetry\s+run|python3?\s+-m)\s+)?(?:vitest\s+run|jest|rspec|pytest|mocha|node\s+(?:--\S+\s+)*--test)\b[^|;&<>]*$/.test(c)) return null;
  const base = c.split(/\s+/).filter((w, i) => !(i > 0 && /[*/\\]/.test(w) && !w.startsWith('-') && !/=/.test(w))).join(' ');
  return `${base} ${files.map((f) => `"${f.replace(/\\/g, '/')}"`).join(' ')}`;
}

// The tests or files that take most of a run, read from what the runner printed. → [{ name, s }], none when no few of them matter.
export function slowOnes(text, total) {
  const found = [], secs = (n, unit) => (unit === 'ms' ? Number(n) / 1000 : Number(n));
  for (const l of String(text).split('\n')) {
    const m = l.match(/^\s*(?:✓|✔|√)\s+(.+?)(?:\s+\(\d+ tests?[^)]*\))?\s+\(?([\d.]+)\s?(ms|s)\)?\s*$/) || l.match(/^PASS\s+(\S+)\s+\(([\d.]+) (s|ms)\)/);
    if (m) found.push({ name: m[1].trim(), s: secs(m[2], m[3]) });
    const p = l.match(/^\s*([\d.]+)s\s+(?:call|setup)\s+(\S+)/);
    if (p) found.push({ name: p[2], s: Number(p[1]) });
  }
  return found.filter((x) => x.s >= 5 && x.s >= total * 0.1).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => ({ ...x, s: Math.round(x.s * 10) / 10 }));
}

export function suite(cwd, { again = false, now = Date.now() } = {}) {
  const home = projectHome(cwd), root = home.root, memory = read(home.memory), cmd = gateTable(memory).get('test (full)')?.cmd?.replace(/`/g, '').trim() || '';
  if (!cmd || /^</.test(cmd)) return { code: 2, text: 'suite: memory.md → Quality gates has no command for "test (full)": run `waymark prepare`, or write it there.' };
  if (/^none\b/i.test(cmd)) return { code: 2, text: `suite: this project has none (${cmd.replace(/^none\s*\(?|\)$/g, '')}).` };
  const all = readJson(stateFile(), {}) || {}, key = norm(root), last = all[key] || {}, sig = codeOf(root, cmd), sameCode = !!sig && last.sig === sig;
  if (sameCode && last.ok && !again) return { code: 0, text: `suite: ✔ already passed with this same code on ${new Date(last.at).toLocaleString('sv').slice(0, 16)} (${last.s} s), so it was not run again; --again runs it.` };
  const dirs = runtimeCells(memory).map(runtimeDir).filter(Boolean), env = { ...(dirs.length ? runtimeEnv(dirs) : process.env), CI: 'true' };
  delete env.NODE_TEST_CONTEXT; // started from inside a test run, a runner would report to that one
  const dir = path.join(waymarkHome(), 'outputs'), file = path.join(dir, `suite-${createHash('sha256').update(key).digest('hex').slice(0, 10)}.txt`), out = [];
  fs.mkdirSync(dir, { recursive: true });
  const run = (c) => { fs.rmSync(file, { force: true }); const r = runGate({ cmd: `(${c}) > "${file}" 2>&1`, from: 'suite', env }, root, LIMIT_MS), text = read(file); return { ok: r.ok === true, over: r.timedOut, s: r.s, text, failed: r.ok ? [] : failedFiles(text).filter((f) => fs.existsSync(path.resolve(root, f))) }; };
  const show = (r) => { const t = r.text.trim(); return t.length <= 6000 ? t : (trimGate(t)?.text || t.slice(-6000)); };
  const keep = (x) => writeJson(stateFile(), { ...all, [key]: { sig, at: now, unstable: last.unstable || [], ...x } });
  const first = !last.ok && last.failed?.length ? onlyFiles(cmd, last.failed) : null;
  if (first) {
    const r = run(first);
    if (!r.ok) { keep({ ok: false, s: last.s, failed: last.failed }); return { code: 1, text: `suite: ✘ what failed last time still fails, so the rest did not run (${last.failed.join(', ')}).\n${show(r)}\nWhole output: ${file.replace(/\\/g, '/')}` }; }
    out.push(`what failed last time passes now (${last.failed.join(', ')})`);
  }
  const r = run(cmd), unstable = sameCode && !last.ok && last.failed?.length ? last.failed.filter((f) => !r.failed.includes(f)) : [];
  if (unstable.length) { last.unstable = [...new Set([...(last.unstable || []), ...unstable])]; out.push(`unstable: ${unstable.join(', ')} failed and passed with the same code. That is no fix: write it down and mend it apart`); }
  const slow = slowOnes(r.text, r.s);
  if (slow.length) out.push(`slow: ${slow.map((x) => `${x.name} ${x.s} s`).join(' · ')} of ${r.s} s. Propose mending them apart, never inside this task`);
  if (r.s >= LONG_S) out.push(`it takes ${Math.round(r.s / 60)} min: next time run it in the background while you write the close; in CI its runner can split it (--shard)`);
  keep({ ok: r.ok, s: r.s, failed: r.failed });
  return { code: r.ok ? 0 : 1, text: `${show(r)}\nsuite: ${r.ok ? '✔ passed' : r.over ? '✘ over an hour' : '✘ failed'} · ${r.s} s${out.map((x) => `\n- ${x}`).join('')}\nWhole output: ${file.replace(/\\/g, '/')}` };
}
