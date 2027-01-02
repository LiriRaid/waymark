#!/usr/bin/env node
// Waymark 2.0.25 · point 1 (docs/adr/0094): which passes of the suite a run of the CI owes, and whether a release tag owes any. A tag whose commit only adds the
// signature of the manifest over a commit that `main` already proved has nothing new to test. Whatever cannot be read or is not exactly that runs the suite.
//   node scripts/release-proof.mjs      in GitHub Actions: writes `proven` and `passes` for the jobs that follow
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SIG = 'skills/waymark/MANIFEST.json.sig';
export const PASSES = ['default', 'serial', 'copy']; // the names of gate-tests.mjs --pass
const isRelease = (ref) => /^refs\/tags\/v/.test(ref);

// `main` and a release owe the three passes on the three systems; develop and a pull request, the three on Ubuntu and one on Windows, where a pass is slowest, and on macOS, whose machines are few.
export const SYSTEMS = ['ubuntu-latest', 'windows-latest', 'macos-latest'];
export const passesFor = ({ ref }) => SYSTEMS.flatMap((os, i) => (i === 0 || ref === 'refs/heads/main' || isRelease(ref) ? PASSES : PASSES.slice(0, 1)).map((pass) => ({ os, pass })));

// files: what the tagged commit changes; runs: the runs of this workflow on its parent, newest first (null: they could not be read). → { proven, why }
export function proof({ files, parents, onMain, runs }) {
  const no = (why) => ({ proven: false, why });
  if (parents !== 1) return no('the tagged commit is a merge or has no parent');
  if (files.length !== 1 || files[0] !== SIG) return no(`the tagged commit changes more than the signature: ${files.slice(0, 5).join(', ') || 'nothing'}`);
  if (!onMain) return no('the tagged commit is not on main');
  if (!runs) return no('the runs of its parent could not be read');
  const last = runs.find((r) => r.event === 'push' && r.head_branch === 'main');
  if (!last) return no('main never ran the suite on its parent');
  if (last.status !== 'completed') return no('the run of main on its parent has not ended');
  return last.conclusion === 'success' ? { proven: true, why: 'main proved its parent, and this commit only signs the manifest' } : no(`the run of main on its parent ended in ${last.conclusion}`);
}

async function read(ref) {
  const git = (...a) => spawnSync('git', a, { encoding: 'utf8' }), lines = (r) => (r.status === 0 ? r.stdout.split('\n').filter(Boolean) : []);
  const parents = lines(git('rev-list', '--parents', '-n', '1', 'HEAD'))[0]?.split(' ').slice(1) || [];
  let runs = null;
  try {
    const r = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/verify.yml/runs?head_sha=${parents[0]}&per_page=50`,
      { headers: { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) }, signal: AbortSignal.timeout(20000) });
    if (r.ok) runs = (await r.json()).workflow_runs;
  } catch {}
  return { ref, parents: parents.length, files: parents.length === 1 ? lines(git('diff', '--name-only', parents[0], 'HEAD')) : [], onMain: git('merge-base', '--is-ancestor', 'HEAD', 'origin/main').status === 0, runs };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const ref = process.env.GITHUB_REF || '', r = isRelease(ref) ? proof(await read(ref)) : { proven: false, why: 'not a release tag' };
  const passes = passesFor({ ref });
  console.log(r.proven ? `The suite is not repeated: ${r.why}.` : `The suite runs (${passes.length} jobs): ${r.why}.`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `proven=${r.proven}\npasses=${JSON.stringify(passes)}\n`);
}
