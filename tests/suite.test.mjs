// Waymark 2.0.25 · point 26, what was left (docs/adr/0105): `waymark suite` runs the project's whole suite without waiting more than it must. It does not repeat a pass of
// the same code, starts with what failed, names the slow ones and the ones that fail now and then, and never calls green what is not. Run: node --test tests/suite.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'waymark-suite-'));
process.env.WAYMARK_HOME = home;
process.env.WAYMARK_AGENTS_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const { suite, slowOnes, onlyFiles } = await import(`file://${SCRIPTS}/lib/suite.mjs`);
const { runsWholeSuite } = await import(`file://${SCRIPTS}/stop-hook.mjs`);

const t = (body) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport fs from 'node:fs';\nimport { a } from './a.mjs';\nfs.appendFileSync('log.txt', import.meta.url.split('/').pop() + '\\n');\ntest('x', () => { ${body} });\n`;
const repo = () => {
  const d = fs.mkdtempSync(path.join(home, 'repo-')), put = (f, x) => fs.writeFileSync(path.join(d, f), x);
  fs.mkdirSync(path.join(d, '.waymark'));
  put('.waymark/memory.md', '# P\n\n## Quality gates (verified commands)\n| Gate | Command | Verified |\n|---|---|---|\n| test (full) | node --test | |\n');
  put('.gitignore', '.waymark/\nlog.txt\n'); put('a.mjs', 'export const a = 1;\n'); put('README.md', 'hola\n');
  put('one.test.mjs', t('assert.equal(a, 1)')); put('two.test.mjs', t('assert.ok(a)'));
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d }); g('init', '-q'); g('add', '.'); g('commit', '-qm', 'uno');
  return { d, put, ran: () => { const f = path.join(d, 'log.txt'), x = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').sort() : []; fs.rmSync(f, { force: true }); return x; } };
};

test('26: a pass of the same code is not repeated; documentation does not ask for it again, code does, and --again always runs', () => {
  const { d, put, ran } = repo();
  assert.equal(suite(d).code, 0); assert.deepEqual(ran(), ['one.test.mjs', 'two.test.mjs']);
  const same = suite(d);
  assert.equal(same.code, 0); assert.deepEqual(ran(), [], 'nothing ran'); assert.match(same.text, /already passed with this same code/);
  put('README.md', 'otra cosa\n'); suite(d); assert.deepEqual(ran(), []);
  put('a.mjs', 'export const a = 1; // cambio\n'); suite(d); assert.equal(ran().length, 2);
  put('nuevo.mjs', 'export const b = 2;\n'); suite(d); assert.equal(ran().length, 2, 'a new file is code too');
  suite(d, { again: true }); assert.equal(ran().length, 2);
});

test('26: what failed goes first: still broken, the rest does not run; mended, the whole suite follows', () => {
  const { d, put, ran } = repo();
  put('a.mjs', 'export const a = 2;\n');
  const bad = suite(d); assert.notEqual(bad.code, 0); assert.match(bad.text, /one\.test\.mjs/); assert.equal(ran().length, 2);
  put('a.mjs', 'export const a = 3;\n');
  const still = suite(d); assert.notEqual(still.code, 0); assert.deepEqual(ran(), ['one.test.mjs'], 'known in seconds'); assert.match(still.text, /the rest did not run/);
  put('a.mjs', 'export const a = 1;\n');
  const good = suite(d); assert.equal(good.code, 0); assert.deepEqual(ran(), ['one.test.mjs', 'one.test.mjs', 'two.test.mjs']);
});

test('26: a failure is run again only when asked, and one that passes with the same code is written down as unstable, not as good', () => {
  const { d, put, ran } = repo();
  put('two.test.mjs', t("const n = fs.existsSync('.waymark/n') ; fs.writeFileSync('.waymark/n', ''); assert.ok(n)"));
  assert.notEqual(suite(d).code, 0); ran();
  const r = suite(d); assert.equal(r.code, 0);
  assert.match(r.text, /unstable[^\n]*two\.test\.mjs/); assert.match(r.text, /mend/);
});

test('26: a project with no suite says so, and a command that is not there is no pass', () => {
  const { d, put } = repo();
  put('.waymark/memory.md', '# P\n\n## Quality gates (verified commands)\n| Gate | Command | Verified |\n|---|---|---|\n| test (full) | none (no test file) | |\n');
  assert.match(suite(d).text, /no test file/); assert.notEqual(suite(d).code, 0);
  put('.waymark/memory.md', '# P\n'); assert.match(suite(d).text, /prepare/); assert.notEqual(suite(d).code, 0);
});

test('26: the slow ones are named when a few take most of the time, in the words of each runner', () => {
  const vitest = ' ✓ src/a.spec.ts (3 tests) 41000ms\n ✓ src/b.spec.ts (9 tests) 300ms\n ✓ src/c.spec.ts (1 test) 9.2s\n';
  assert.deepEqual(slowOnes(vitest, 60).map((x) => [x.name, x.s]), [['src/a.spec.ts', 41], ['src/c.spec.ts', 9.2]]);
  assert.deepEqual(slowOnes('PASS src/pago.test.js (12.4 s)\nPASS src/b.test.js\n', 14).map((x) => x.name), ['src/pago.test.js']);
  assert.deepEqual(slowOnes('✔ espera el límite entero (47000.5ms)\n✔ rápida (2.1ms)\n', 50).map((x) => x.name), ['espera el límite entero']);
  assert.deepEqual(slowOnes('30.01s call     tests/test_a.py::test_x\n', 40).map((x) => x.name), ['tests/test_a.py::test_x']);
  assert.deepEqual(slowOnes(vitest, 6000), [], 'a few seconds of an hour are not the problem');
});

test('26: the failed files are run with the project\'s own runner, and only where it takes files', () => {
  assert.equal(onlyFiles('npx vitest run', ['a b.spec.ts']), 'npx vitest run "a b.spec.ts"');
  assert.equal(onlyFiles('node --test', ['x.test.mjs']), 'node --test "x.test.mjs"');
  assert.equal(onlyFiles('node --test tests/*.test.mjs', ['tests/x.test.mjs']), 'node --test "tests/x.test.mjs"');
  assert.equal(onlyFiles('bundle exec rspec', ['spec/a_spec.rb']), 'bundle exec rspec "spec/a_spec.rb"');
  assert.equal(onlyFiles('ng test --watch=false', ['a.spec.ts']), null); assert.equal(onlyFiles('npm test', ['a.spec.ts']), null);
});

test('26: the close sees `waymark suite` as the whole suite', () => {
  assert.equal(runsWholeSuite('node "C:/x/skills/waymark/scripts/waymark.mjs" suite'), true);
  assert.equal(runsWholeSuite('node "C:/x/skills/waymark/scripts/waymark.mjs" affected'), false);
});
