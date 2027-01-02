// Waymark 2.0.18 · point 1: a suite with nothing skipped, todo or failing, and a CI that runs it. Run: node --test tests/*.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const G = await import(`file://${ROOT}/scripts/gate-tests.mjs`);
// The pattern the scorecard's check 4.2 uses, read from its definition so the two cannot drift.
const card = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'scorecard.json'), 'utf8'));
const hygiene = card.criteria.flatMap((k) => k.checks).find((c) => c.id === '4.2');
const files = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.mjs'));

test('hygiene: no test file skips, marks todo or restricts a test (a skipped test is not a pass)', () => {
  const re = new RegExp(hygiene.pattern, hygiene.flags);
  assert.deepEqual(files.filter((f) => re.test(fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8'))), []);
  const [skip, todo, only] = ['sk', 'to', 'on'].map((p, i) => p + ['ip', 'do', 'ly'][i]); // built from parts: this file must not contain what it forbids
  assert.ok(re.test(`test('x', { ${skip}: true }, f)`) && re.test(`test.${todo}('x')`) && re.test(`it.${only}('x', f)`) && !re.test(`assert.equal(plan.${skip}, undefined)`), 'the pattern finds the three forms and leaves a property named skip alone');
});

test('hygiene: no corpus case is expected to be red; every case must be green', () => {
  for (const f of fs.readdirSync(path.join(ROOT, 'tests', 'corpus')).filter((x) => x.endsWith('.json'))) {
    assert.equal('redUntil' in JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'corpus', f), 'utf8')), false, f);
  }
});

test('gate-tests: the summary of the runner is read, and anything but skipped 0, todo 0, fail 0 is a problem', () => {
  const out = (o) => [['tests', 10], ['suites', 0], ['pass', 10], ['fail', 0], ['cancelled', 0], ['skipped', 0], ['todo', 0]].map(([k, v]) => `ℹ ${k} ${o[k] ?? v}`).join('\n');
  const clean = Object.fromEntries([['tests', 10], ['pass', 10], ['fail', 0], ['cancelled', 0], ['skipped', 0], ['todo', 0]]);
  assert.deepEqual(G.summarize(out({})), clean);
  assert.equal(G.problems(G.summarize(out({}))), '');
  assert.equal(G.problems(G.summarize(out({ pass: 9, skipped: 1 }))), '1 skipped');
  assert.equal(G.problems(G.summarize(out({ pass: 9, ['to' + 'do']: 1 }))), '1 todo');
  assert.equal(G.problems(G.summarize(out({ pass: 8, fail: 1, cancelled: 1 }))), '1 failed, 1 cancelled');
  assert.equal(G.problems(G.summarize(out({ tests: 0, pass: 0 }))), 'no test ran');
  assert.equal(G.problems(G.summarize(`${out({ tests: 16, pass: 16 })}\n✔ a test that ran a suite inside\n${out({ pass: 9, skipped: 1 })}`)), '1 skipped', 'a test that prints the summary of a suite it ran does not hide the one of the run, which is the last');
  assert.match(G.problems(G.summarize('ℹ tests 3')), /no summary/, 'a cut or crashed run has no summary and is not clean');
});

test('gate-tests: a run that is not clean prints why each test failed, not only its name, without the stack frames', () => {
  const out = ['✔ fine (1ms)', '✖ uninstall: restores mcp-fit (2ms)', 'ℹ fail 1', '✖ failing tests:', '', 'test at tests/agents.test.mjs:238:1', '✖ uninstall: restores mcp-fit (2ms)',
    '  AssertionError [ERR_ASSERTION]: only the rules mcp-fit added', '  + actual - expected', '      at TestContext.<anonymous> (file:///x/tests/agents.test.mjs:265:10)', '      at Test.run (node:internal/test_runner/test:1201:25)'].join('\n');
  const f = G.failures(out);
  assert.match(f, /uninstall: restores mcp-fit/);
  assert.match(f, /AssertionError \[ERR_ASSERTION\]: only the rules mcp-fit added/);
  assert.match(f, /tests\/agents\.test\.mjs:238/);
  assert.doesNotMatch(f, /node:internal/, 'no stack frames');
  assert.equal(G.failures('✔ fine\nℹ fail 0'), '', 'a clean run prints nothing');
});

test('ci: verify.yml runs the gate and verify on push, pull request and tag, in two systems, with every third-party action pinned to a commit', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8');
  assert.match(y, /^on:\s*\n(\s+.*\n)*?\s+push:/m);
  assert.match(y, /pull_request:/);
  assert.match(y, /tags:\s*\[\s*'v\*'\s*\]/);
  assert.match(y, /node scripts\/gate-tests\.mjs/);
  assert.match(y, /waymark\.mjs verify\s*$/m);
  assert.match(y, /waymark\.mjs verify --install\s*$/m, 'the files against the manifest on every push and pull request');
  assert.match(y, /verify --install --require-signature/, 'the signature, required on a release tag');
  const uses = [...y.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
  assert.ok(uses.length >= 2);
  for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${u} is pinned to a commit`);
  assert.match(y, /permissions:\s*\n\s+contents: read/, 'a read-only token');
});

// 2.0.25 points 1 and 27 (docs/adr/0094, 0117): the passes run beside each other, one job each; a branch keeps one pass on Windows and one on macOS, `main` and a release run the three on the three systems.
const YML = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8');
const job = (name) => YML.match(new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z]+:\\n|$)`))?.[1] || '';
test('ci: push runs on main, on develop (2.0.20 point 5) and on tags; a commit that only signs the manifest runs no suite on main', () => {
  assert.match(YML, /push:\s*\n\s+branches: \[main, develop\]\s*\n\s+tags: \['v\*'\]\s*\n\s+paths-ignore: \['skills\/waymark\/MANIFEST\.json\.sig'\]/, 'GitHub does not apply path filters to a tag, so the release still runs');
  assert.match(YML, /^\s+pull_request:/m);
  assert.match(job('plan'), /if: github\.event_name != 'pull_request' \|\| github\.head_ref != 'develop'/, 'the pull request of develop does not run the gate a second time on the commit its push already checked');
});

test('ci: each pass of the suite is a job of its own, and every event runs the passes it owes', async () => {
  const { passesFor, PASSES } = await import(`file://${ROOT}/scripts/release-proof.mjs`);
  assert.deepEqual(PASSES, Object.keys(G.PASSES), 'the names are the gate\'s own');
  assert.match(job('verify'), /matrix:\s*\n\s+include: \$\{\{ fromJSON\(needs\.plan\.outputs\.passes\) \}\}/);
  assert.match(job('verify'), /node scripts\/gate-tests\.mjs --pass=\$\{\{ matrix\.pass \}\}/);
  const on = (ref, event) => passesFor({ ref, event }).map((x) => `${x.os.split('-')[0]}:${x.pass}`);
  const [linux, windows, mac] = ['ubuntu', 'windows', 'macos'].map((os) => PASSES.map((p) => `${os}:${p}`));
  for (const [ref, event] of [['refs/heads/main', 'push'], ['refs/tags/v9.9.9', 'push']]) assert.deepEqual(on(ref, event).sort(), [...linux, ...windows, ...mac].sort(), ref);
  for (const [ref, event] of [['refs/heads/develop', 'push'], ['refs/pull/3/merge', 'pull_request']]) assert.deepEqual(on(ref, event).sort(), [...linux, windows[0], mac[0]].sort(), ref);
});

test('27: every system proves the package and a new install from it, once: with the first pass', () => {
  const verify = job('verify');
  assert.match(verify, /if: matrix\.pass == 'default'\n\s+run: node scripts\/install-proof\.mjs/);
  assert.match(verify, /npm pack --dry-run && node cli\/waymark\.mjs version/);
  assert.match(verify, /runs-on: \$\{\{ matrix\.os \}\}/); assert.match(verify, /fail-fast: false/, 'a system that fails does not hide the others');
});

test('release: a tag whose commit only signs the manifest over a commit `main` proved repeats no suite; anything else runs it', async () => {
  const { proof, SIG } = await import(`file://${ROOT}/scripts/release-proof.mjs`);
  const green = { event: 'push', head_branch: 'main', status: 'completed', conclusion: 'success' };
  const good = { files: [SIG], parents: 1, onMain: true, runs: [green] };
  assert.equal(proof(good).proven, true);
  for (const [why, o] of [
    ['a file besides the signature', { files: [SIG, 'cli/waymark.mjs'] }], ['nothing changed', { files: [] }], ['the manifest itself', { files: ['skills/waymark/MANIFEST.json'] }],
    ['a merge', { parents: 2 }], ['a commit that is not on main', { onMain: false }], ['no run', { runs: [] }], ['a red run', { runs: [{ ...green, conclusion: 'failure' }] }],
    ['a red run after a green one', { runs: [{ ...green, conclusion: 'failure' }, green] }], ['a run still going', { runs: [{ ...green, status: 'in_progress', conclusion: null }] }],
    ['a run of another branch, which runs fewer passes', { runs: [{ ...green, head_branch: 'develop' }] }], ['a pull request\'s run', { runs: [{ ...green, event: 'pull_request' }] }], ['the runs could not be read', { runs: null }],
  ]) { const r = proof({ ...good, ...o }); assert.equal(r.proven, false, why); assert.ok(r.why, why); }
});

test('release: the signature, the version and the package are checked on every tag, and npm waits for them and for the suite or its proof', () => {
  const release = job('release'), publish = job('publish');
  assert.match(release, /if: startsWith\(github\.ref, 'refs\/tags\/v'\)/);
  assert.match(release, /verify --install --require-signature/);
  assert.match(release, /waymark" install --yes/, 'the package installs from its own tarball');
  assert.match(publish, /needs: \[plan, verify, release\]/);
  const cond = publish.match(/\n    if: >-\n([\s\S]*?)\n    runs-on/)?.[1].replace(/\s+/g, ' ').trim();
  const go = (tag, r, v, proven) => new Function('tag', 'r', 'v', 'proven', `return ${cond.replace(/!cancelled\(\)/, 'true').replace(/startsWith\(github\.ref, 'refs\/tags\/v'\)/, 'tag').replace('needs.release.result', 'r').replaceAll('needs.verify.result', 'v').replace('needs.plan.outputs.proven', 'proven').replace(/==/g, '===')};`)(tag, r, v, proven);
  assert.equal(go(true, 'success', 'success', 'false'), true); assert.equal(go(true, 'success', 'skipped', 'true'), true);
  for (const x of [[true, 'failure', 'success', 'false'], [true, 'failure', 'skipped', 'true'], [true, 'success', 'failure', 'false'], [true, 'success', 'skipped', 'false'], [true, 'success', 'cancelled', 'true'], [false, 'success', 'success', 'false']]) assert.equal(go(...x), false, x.join(' '));
});

// 2.0.25 point 2: npm knows the workflow itself (trusted publishing), so no token is stored.
test('release: npm is published with no token: the workflow signs in by itself, with an npm that knows how', () => {
  const publish = job('publish');
  assert.doesNotMatch(YML, /NPM_TOKEN|NODE_AUTH_TOKEN|secrets\./);
  assert.match(publish, /id-token: write/);
  assert.match(publish, /node-version: 24/);
  assert.match(publish, /11\.5\.1/, 'the oldest npm that signs in this way is checked');
  assert.match(publish, /npm view "@liriraid\/waymark@\$\{GITHUB_REF_NAME#v\}" version [^\n]*\|\| npm publish --access public/, 'a run repeated after it published is done');
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).repository.url, 'git+https://github.com/LiriRaid/waymark.git', 'npm compares it with the repository that publishes');
});

test('gate-tests: --pass runs one of the three, and an unknown one is an error, not a green run', async () => {
  const { spawnSync } = await import('node:child_process');
  assert.deepEqual(Object.keys(G.PASSES), ['default', 'serial', 'copy']);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'gate-tests.mjs'), '--pass=other'], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /default, serial, copy/);
});

test('gate-tests: the runs are bounded to a few files at once, so a busy machine does not time out', () => {
  assert.equal(G.CONCURRENCY, 4);
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'gate-tests.mjs'), 'utf8');
  assert.equal([...src.matchAll(/--test-concurrency=\$\{CONCURRENCY\}/g)].length, 2, 'the default run and the copy are bounded');
  assert.match(src, /'--test-concurrency=1'/, 'the one-at-a-time run is unchanged');
});

test('gate-tests: the third run copies what git holds — a tracked file as it is now, never an untracked one (notes or plans of the author)', async () => {
  const os = await import('node:os'), { spawnSync } = await import('node:child_process');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-gatecopy-'));
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  fs.writeFileSync(path.join(repo, 'a.mjs'), 'export const a = 1;\n'); fs.writeFileSync(path.join(repo, 'app.css'), '.a{}\n');
  git('add', '.'); git('commit', '-q', '-m', 'one');
  fs.writeFileSync(path.join(repo, 'a.mjs'), 'export const a = 2;\n'); // logic: an uncommitted change of a tracked file
  fs.writeFileSync(path.join(repo, 'app.css'), '.b{}\n'); // CSS/HTML: the same for a stylesheet
  fs.mkdirSync(path.join(repo, 'docs', 'plans'), { recursive: true }); fs.writeFileSync(path.join(repo, 'docs', 'plans', 'next.md'), 'draft\n');
  const copy = G.copyOfTree(repo);
  try {
    assert.equal(fs.readFileSync(path.join(copy, 'a.mjs'), 'utf8'), 'export const a = 2;\n');
    assert.equal(fs.readFileSync(path.join(copy, 'app.css'), 'utf8'), '.b{}\n');
    assert.equal(fs.existsSync(path.join(copy, 'docs', 'plans', 'next.md')), false, 'counter-example: an untracked file stays out of the copy');
  } finally { fs.rmSync(copy, { recursive: true, force: true }); fs.rmSync(repo, { recursive: true, force: true }); }
});
