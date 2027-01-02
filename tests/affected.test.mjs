// Waymark 2.0.25 · point 26 (docs/adr/0097): which tests a change owes. The ones of the piece and of what uses it, read from the imports; the whole suite only at the end of
// an L3 or when something shared changed. Run: node --test tests/affected.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-aff-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const { importGraph, testsOf, affectedTests, sharedWhy, secondSpec } = await import(`file://${SCRIPTS}/lib/affected.mjs`);
let n = 0;
const repo = (files) => {
  const d = path.join(base, `r${++n}`);
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d });
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'x');
  return d;
};
const rel = (d, list) => list.map((f) => path.relative(d, f).replace(/\\/g, '/')).sort();
const FRONT = {
  'tsconfig.json': '{\n  // paths of the app\n  "compilerOptions": { "baseUrl": ".", "paths": { "@app/*": ["src/app/*"] } }\n}',
  'src/app/shared/money.ts': 'export const money = 1;', 'src/app/shared/money.spec.ts': "import { money } from './money';",
  'src/app/shared/index.ts': "export * from './money';",
  'src/app/cart/cart.ts': "import { money } from '@app/shared';", 'src/app/cart/cart.spec.ts': "import { Cart } from './cart';",
  'src/app/home/home.ts': "import {\n  Cart,\n} from '../cart/cart';", 'src/app/home/home.spec.ts': "import { Home } from './home';",
  'src/app/other/other.ts': 'export const o = 1;', 'src/app/other/other.spec.ts': "import { o } from './other';",
};

test('26: the tests of a piece are the ones that carry its name or import it; a spec that only lives beside it is not one', () => {
  const d = repo({ ...FRONT, 'src/app/shared/tax.ts': 'export const t = 1;' }), g = importGraph(d);
  assert.deepEqual(rel(d, testsOf(g, [path.join(d, 'src/app/shared/money.ts')])), ['src/app/shared/money.spec.ts']);
  assert.deepEqual(testsOf(g, [path.join(d, 'src/app/shared/tax.ts')]), [], 'money.spec.ts is beside it and says nothing of it');
});

test('26: the affected tests follow what uses the piece, through a barrel, an alias of the project and an import of several lines', () => {
  const d = repo(FRONT), g = importGraph(d);
  assert.deepEqual(rel(d, affectedTests(g, [path.join(d, 'src/app/shared/money.ts')])), ['src/app/cart/cart.spec.ts', 'src/app/home/home.spec.ts', 'src/app/shared/money.spec.ts']);
  assert.deepEqual(rel(d, affectedTests(g, [path.join(d, 'src/app/other/other.ts')])), ['src/app/other/other.spec.ts']);
});

test('26: other languages: Python packages, Ruby and Go by name and by import', () => {
  const py = repo({ 'shop/total.py': 'def total(): pass', 'shop/cart.py': 'from shop.total import total', 'tests/test_total.py': 'from shop.total import total', 'tests/test_cart.py': 'import shop.cart' });
  assert.deepEqual(rel(py, affectedTests(importGraph(py), [path.join(py, 'shop/total.py')])), ['tests/test_cart.py', 'tests/test_total.py']);
  const rb = repo({ 'app/models/order.rb': 'class Order; end', 'spec/models/order_spec.rb': 'RSpec.describe Order', 'spec/models/user_spec.rb': 'RSpec.describe User' });
  assert.deepEqual(rel(rb, affectedTests(importGraph(rb), [path.join(rb, 'app/models/order.rb')])), ['spec/models/order_spec.rb']);
  const go = repo({ 'cart/cart.go': 'package cart', 'cart/cart_test.go': 'package cart', 'user/user_test.go': 'package user' });
  assert.deepEqual(rel(go, affectedTests(importGraph(go), [path.join(go, 'cart/cart.go')])), ['cart/cart_test.go']);
});

test('26: something shared asks for the whole suite: configuration, dependencies, the schema, permissions, or a piece used in many places', () => {
  const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`src/u${i}.ts`, "import { b } from './button';"]));
  const d = repo({ 'src/button.ts': 'export const b = 1;', 'src/one.ts': 'export const o = 1;', 'src/two.ts': "import { o } from './one';", ...many }), g = importGraph(d), why = (f) => sharedWhy(g, [path.join(d, f)]);
  for (const f of ['package.json', 'pnpm-lock.yaml', 'tsconfig.app.json', 'vitest.config.ts', 'Gemfile.lock', 'prisma/schema.prisma', 'db/migrate/001_x.rb', 'src/auth/guard.ts']) assert.ok(why(f), f);
  assert.match(why('src/button.ts'), /9 files use button\.ts/);
  for (const f of ['src/one.ts', 'README.md', 'src/two.ts']) assert.equal(why(f), '', f);
});

test('26: a new test file for a piece that already had one is seen; for a new piece it is normal', () => {
  const d = repo(FRONT), add = (f, t) => { fs.writeFileSync(path.join(d, f), t); return path.join(d, f); };
  const twin = add('src/app/shared/money-total.spec.ts', "import { money } from './money';");
  assert.deepEqual(secondSpec(importGraph(d), [twin]).map((x) => [path.basename(x.file), path.basename(x.had)]), [['money-total.spec.ts', 'money.spec.ts']]);
  const fresh = [add('src/app/shared/fee.ts', 'export const f = 1;'), add('src/app/shared/fee.spec.ts', "import { f } from './fee';")];
  assert.deepEqual(secondSpec(importGraph(d), fresh), []);
  const tax = [add('src/app/shared/tax.ts', 'export const t = 1;'), add('src/app/shared/tax.spec.ts', "import { t } from './tax';\nimport { money } from './money';")];
  assert.deepEqual(secondSpec(importGraph(d), tax), [], 'the test of its own piece may use another that has its own');
});

test('26: a repository with no git, or no test at all, answers with nothing and never fails', () => {
  const d = path.join(base, 'none'); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'a.ts'), 'x');
  assert.deepEqual(affectedTests(importGraph(d), [path.join(d, 'a.ts')]), []);
});

// ---- at the close: what the hook asks and what it credits ----
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm');
const { readLog } = await import(`file://${SCRIPTS}/provenance.mjs`);
let ids = 0;
const at = () => new Date(Date.now() - 60000 + ids++ * 10).toISOString();
const say = (text) => ({ type: 'assistant', timestamp: at(), message: { content: [{ type: 'text', text }] } });
const call = (name, input, content = 'ok', error = false) => { const id = `t${++ids}`; return [{ type: 'assistant', timestamp: at(), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: error }] } }]; };
const sh = (command, out, error) => call('Bash', { command }, out, error);
const APP = { '.gitignore': '.waymark/\n', 'package.json': '{"type":"module"}', 'src/money.mjs': 'export const m = 1;\n', 'src/money.test.mjs': "import { m } from './money.mjs';\n", 'src/cart.mjs': "import { m } from './money.mjs';\n", 'src/cart.test.mjs': "import './cart.mjs';\n", 'src/z.mjs': 'export const z = 1;\n', 'src/z.test.mjs': "import './z.mjs';\n" };
const task = (level, edits, calls, extra = '', files = {}) => {
  const d = repo({ ...APP, ...files }), t = path.join(base, `t${++n}.jsonl`), last = `## Cierre · ${new Date().toLocaleDateString('sv')} · T1\nResultado: hecho\nEvidencia: observada las pruebas en verde\nAprendido: x ← y${extra ? `\n${extra}` : ''}`;
  fs.mkdirSync(path.join(d, '.waymark')); fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Quality gates\n| Gate | Command | Verified |\n|---|---|---|\n| build | none (scripts) | x |\n');
  const lines = [{ type: 'user', uuid: 'p1', timestamp: at(), message: { role: 'user', content: 'cambia el total' } }, say(`Waymark → L${level} · dept-backend · skills: ninguna\nDecidí: a ← b`), ...call('Skill', { skill: 'dept-backend' }),
    ...edits.flatMap((f) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.appendFileSync(path.join(d, f), '// c\n'); return call('Edit', { file_path: path.join(d, f), old_string: 'a', new_string: "test('x')" }); }), ...calls.flat(), say(last)];
  fs.writeFileSync(t, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  spawnSync(process.execPath, [path.join(SCRIPTS, 'stop-hook.mjs')], { input: JSON.stringify({ transcript_path: t, cwd: d, session_id: `s${n}`, hook_event_name: 'Stop', last_assistant_message: last }), encoding: 'utf8' });
  return readLog(d).filter((r) => r.id).at(-1);
};
const CHECK = sh('node --check src/money.mjs'), BOTH = ['src/money.test.mjs', 'src/money.mjs'];

test('26: an L1 or L2 closes with the affected tests, not with the whole suite; the one that uses the piece counts too', () => {
  const only = task(2, BOTH, [CHECK, sh('node --test src/money.test.mjs')]);
  assert.equal(only.evaluation.steps.Tests, 'exception'); assert.ok(only.unresolved.some((u) => /cart\.test\.mjs/.test(u) && !/z\.test/.test(u)), JSON.stringify(only.unresolved));
  for (const c of ['node --test src/money.test.mjs src/cart.test.mjs', 'node --test src', 'node --test', 'pnpm exec vitest related src/money.mjs --run']) { const r = task(2, BOTH, [CHECK, sh(c)]); assert.ok(!('Suite' in r.evaluation.steps), c); assert.ok(!(r.unresolved || []).some((u) => /affected/.test(u)), c); }
});

test('26: six files that nobody shares owe no suite; one shared piece does, and the record says why', () => {
  const six = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`src/s${i}.mjs`, 'export const s = 1;\n']));
  assert.ok(!('Suite' in task(2, Object.keys(six), [CHECK], '', six).evaluation.steps));
  const shared = task(1, ['package.json', ...BOTH], [CHECK, sh('node --test src/money.test.mjs src/cart.test.mjs')]);
  assert.equal(shared.evaluation.steps.Suite, 'exception'); assert.ok(shared.unresolved.some((u) => /package\.json is configuration/.test(u)));
});

test('26: a piece whose test was not touched is told which test covers it; "Tests: igual" counts only with that test green after the change', () => {
  const left = task(1, ['src/money.mjs'], [CHECK]);
  assert.ok(left.unresolved.some((u) => /money\.test\.mjs[^]*already covers what changed/.test(u)));
  const run = sh('node --test src/money.test.mjs src/cart.test.mjs');
  assert.equal(task(1, ['src/money.mjs'], [CHECK, run], 'Tests: igual (solo se ordena el código, hace lo mismo)').evaluation.steps.Tests, true);
  assert.notEqual(task(1, ['src/money.mjs'], [CHECK], 'Tests: igual (solo se ordena el código)').evaluation.steps.Tests, true, 'said and not run');
});

test('26: a name that several pieces share brings only the test beside it, or in the same place of a test folder', () => {
  const d = repo({ 'src/a/index.ts': 'export const a = 1;', 'src/b/index.ts': 'export const b = 1;', 'src/b/index.test.ts': "import { b } from './index';", 'src/c/utils.ts': 'export const c = 1;', 'src/e/utils.ts': 'export const e = 1;', 'tests/c/utils.test.ts': 'x', 'src/only.ts': 'export const o = 1;', 'tests/far/only.test.ts': 'x' }), g = importGraph(d), of = (f) => rel(d, testsOf(g, [path.join(d, f)]));
  assert.deepEqual(of('src/a/index.ts'), []); assert.deepEqual(of('src/b/index.ts'), ['src/b/index.test.ts']); assert.deepEqual(of('src/c/utils.ts'), ['tests/c/utils.test.ts']); assert.deepEqual(of('src/e/utils.ts'), []); assert.deepEqual(of('src/only.ts'), ['tests/far/only.test.ts'], 'a name of its own is enough');
});
