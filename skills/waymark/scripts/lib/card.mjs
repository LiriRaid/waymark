// The card of a project (docs/adr/0096): what `waymark.mjs prepare` wrote in memory.md → Quality gates, read by the hooks. No process is started here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const MANIFESTS = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lockb', 'Gemfile', 'Gemfile.lock', 'composer.json', 'composer.lock', 'pyproject.toml', 'requirements.txt', 'poetry.lock', 'go.mod', 'go.sum', 'Cargo.toml', 'Cargo.lock', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'pubspec.yaml', 'mix.exs', 'tsconfig.json'];
// The manifests and lockfiles of the project, as one short hash: another one means other commands or versions.
export const stamp = (root) => { const h = crypto.createHash('sha1'); for (const f of MANIFESTS) { const t = read(path.join(root, f)); if (t) h.update(`${f}\0${t.replace(/\r/g, '')}\0`); } return h.digest('hex').slice(0, 10); };
const section = (text) => { const m = ('\n' + text).match(/\n## Quality gates[^\n]*\n([\s\S]*?)(?=\n## |$)/); return m ? m[1] : ''; };
// The table's rows → Map(gate → { cmd, verified }); a <placeholder> is empty.
export function gateTable(text) {
  const out = new Map();
  for (const l of section(text).split('\n')) {
    const c = l.trim().startsWith('|') ? l.split('|').slice(1, 4).map((x) => String(x || '').replace(/`/g, '').trim()) : null;
    if (c && !/^(?:Gate|-+)$/i.test(c[0]) && !out.has(c[0])) out.set(c[0], { cmd: /^<[^>]*>$/.test(c[1]) ? '' : c[1], verified: /^<[^>]*>$/.test(c[2] || '') ? '' : c[2] || '' });
  }
  return out;
}

// 'missing': none of the commands was ever written; 'stale': the manifest or the lockfile is another since; 'ok' (also a card the user or earlier tasks filled by hand).
export function prepareState(root, text = read(path.join(root, '.waymark', 'memory.md'))) {
  const t = gateTable(text), was = t.get('prepared')?.cmd;
  if (was) return was.includes(stamp(root)) ? 'ok' : 'stale';
  return ['typecheck', 'test (full)', 'build'].some((g) => t.get(g)?.cmd && t.get(g).verified !== 'to confirm') ? 'ok' : 'missing'; // declared by the manifest is not yet seen working
}

// The test files that failed before any task (the `baseline` row): their failures are not a task's.
export const baselineFiles = (text) => { const c = gateTable(text).get('baseline')?.cmd || ''; return /names no file/.test(c) ? null : c.split(',').map((x) => x.trim()).filter(Boolean); };
// Why the project has no test to run, or null.
export const noTests = (text) => gateTable(text).get('test (full)')?.cmd.match(/^none\s*\(([^<>]{3,})\)/)?.[1] || null;
