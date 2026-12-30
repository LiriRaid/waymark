// Waymark 2.0.24 · the two scans that save repeated work (docs/adr/0090): code-health (debt, boundaries, duplicates, dead code, tests and styles, over-engineering) and
// query-tuning (the six points). Both only read and name candidates by file and line. Run: node --test tests/scans.test.mjs
import './helpers/isolate.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills'), temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const { scan: health } = await import(`file://${SKILLS}/code-health/scripts/scan.mjs`), { scan: queries } = await import(`file://${SKILLS}/query-tuning/scripts/scan.mjs`);
const { healthNote } = await import(`file://${SKILLS}/waymark/scripts/lib/health.mjs`);
function repo(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-scan-')); temps.push(d);
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); }
  spawnSync('git', ['init', '-q'], { cwd: d }); spawnSync('git', ['add', '-A'], { cwd: d });
  return d;
}
const has = (list, re) => list.some((x) => re.test(`${x.at} ${x.what}`));
const BLOCK = Array.from({ length: 9 }, (_, i) => `  const total${i} = compute(input.values[${i}], options.rate);`).join('\n');

test('code-health: dead code, code only its test uses, dead classes, duplicated logic and styles, crossed boundaries, one-implementation layers and debt', () => {
  const r = health(repo({
    'src/main.ts': "import { used } from './features/orders/used';\nused();\n",
    'src/features/orders/used.ts': `import { helper } from '../tickets/internal/helper';\nexport function used() { helper(); }\nexport function neverCalled() {}\nexport function a() {\n${BLOCK}\n}\n// TODO: quitar\n`,
    'src/features/orders/onlyTest.ts': 'export function onlyInSpec() {}\n', 'src/features/orders/onlyTest.spec.ts': "import { onlyInSpec } from './onlyTest';\nit('x', () => { expect(onlyInSpec()).toBe(1); });\n",
    'src/features/tickets/internal/helper.ts': `export function helper() {\n${BLOCK}\n}\nhelper(); a(); \n`,
    'src/shared/store.ts': 'export interface IStore { get(): void }\nexport class Store implements IStore { get() {} }\nexport interface ITwo { x(): void }\nclass A1 implements ITwo { x() {} }\nclass B1 implements ITwo { x() {} }\nnew Store(); new A1(); new B1();\n',
    'src/a.css': '.card { color: red; padding: 4px; margin: 0; display: flex; }\n.ghost { color: blue; }\n.tone-red { color: red; }\n.box { display: flex; margin: 0; padding: 4px; color: red; }\n',
    'src/a.html': '<div class="card box" [class]="\'tone-\' + tone"></div>\n',
  }));
  assert.ok(has(r.dead, /used\.ts:3 .*neverCalled/)); assert.ok(!has(r.dead, / (?:used|helper):/));
  assert.ok(has(r.dead, /onlyTest\.ts:1 .*onlyInSpec.*prueba/));
  assert.ok(has(r.styles, /a\.css:2 .*ghost/)); assert.ok(!has(r.styles, /tone-red.*sin uso|\.card.*sin uso/), 'a class built with a prefix is not dead');
  assert.ok(has(r.styles, /card.*box|box.*card/), 'the same rule twice');
  assert.ok(has(r.duplicates, /used\.ts.*helper\.ts|helper\.ts.*used\.ts/));
  assert.ok(has(r.boundaries, /used\.ts:1 .*orders.*tickets/));
  assert.ok(has(r.overengineering, /IStore/)); assert.ok(!has(r.overengineering, /ITwo/));
  assert.ok(has(r.debt, /TODO/));
});

// 2.0.25 · point 26 (docs/adr/0097): the tests that no longer say what the function does. The fifth class, the ones that stay green with the function broken, is proven by breaking it.
test('code-health: tests of what nobody uses, half made, left behind by their piece, and repeated in another file', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-scan-t-')), git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...a], { cwd: d });
  const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  try {
    put('src/tax.ts', 'export const tax = (n) => n * 0.1;\n'); put('src/old.ts', 'export const old = () => 1;\n'); put('src/app.ts', "import { tax } from './tax';\nimport { cart } from './cart';\nboot(tax, cart);\n"); put('src/cart.ts', 'export const cart = 1;\n');
    const same = "  it('suma los tres productos del carrito', () => {\n    const items = [1, 2, 3];\n    expect(items.reduce((a, b) => a + b)).toBe(6);\n    expect(items.length).toBe(3);\n  });\n";
    put('src/old.spec.ts', "import { old } from './old';\nit('devuelve uno', () => { expect(old()).toBe(1); });\n");
    put('src/tax.spec.ts', `import { tax } from './tax';\nit('aplica el diez por ciento', () => { expect(tax(10)).toBe(1); });\n${same}`);
    put('src/cart.spec.ts', `import { cart } from './cart';\nit('should create', () => { expect(cart).toBeTruthy(); });\nit('calcula el envío');\n`);
    put('src/more.spec.ts', `import { cart } from './cart';\n${same}it('usa el carrito', () => { expect(cart).toBe(1); });\n`);
    git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'x');
    for (let i = 0; i < 5; i++) { fs.appendFileSync(path.join(d, 'src/tax.ts'), `// ${i}\n`); git('commit', '-qam', `c${i}`); }
    const r = health(d).tests;
    assert.ok(has(r, /old\.spec\.ts:1 .*nadie más usa/)); assert.ok(has(r, /cart\.spec\.ts:2 .*solo comprueba que existe/)); assert.ok(has(r, /cart\.spec\.ts:3 .*sin escribir/));
    assert.ok(has(r, /tax\.spec\.ts:1 .*tax\.ts cambió 5 veces/)); assert.ok(has(r, /repite la prueba de/));
    assert.ok(!has(r, /tax\.spec\.ts:2 /), 'counter-example: a good test of a used function');
    assert.ok(!has(r, /more\.spec\.ts:\d+ .*(?:nadie|existe)/));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('code-health: tests that prove nothing, are skipped, repeat another or test what is gone', () => {
  const same = "() => { const r = sum(1, 2); expect(r).toBe(3); expect(r).not.toBe(4); }", skip = ['it', 'skip'].join('.');
  const r = health(repo({ 'src/sum.ts': 'export const sum = (a, b) => a + b;\nsum(1, 2);\n', 'src/sum.spec.ts': `import { sum } from './sum';\nit('suma', ${same});\nit('suma otra vez', ${same});\nit('nada', () => { sum(1, 2); });\n${skip}('luego', () => { expect(1).toBe(1); });\n`, 'src/gone.spec.ts': "import { gone } from './gone';\nit('x', () => { expect(gone).toBe(1); });\n" }));
  assert.ok(has(r.tests, /sum\.spec\.ts:3 .*suma/)); assert.ok(has(r.tests, /nada.*expect/)); assert.ok(has(r.tests, /sum\.spec\.ts:5 .*salta/)); assert.ok(has(r.tests, /gone\.spec\.ts:1 .*no existe/));
});

test('code-health: a long test with its expect at the end proves something; where modules have no index, using another module\'s service is no crossing', () => {
  const r = health(repo({ 'src/x.ts': 'export const x = 1;\nx;\n', 'src/x.spec.ts': "import { x } from './x';\ndescribe('x', () => {\n  it('largo', () => {\n    const doc = build({\n      a: 1,\n    });\n\n    if (doc) {\n      go();\n    }\n    expect(x).toBe(1);\n  });\n});\n",
    'src/modules/a/a.service.ts': "import { B } from '../b/b.service';\nimport { r } from '../b/b.repository';\nimport { s } from '../b/b.sql';\nB; r; s;\n", 'src/modules/b/b.service.ts': 'export const B = 1;\n', 'src/modules/b/b.repository.ts': 'export const r = 1;\n', 'src/modules/b/b.sql.ts': 'export const s = 1;\n' }));
  assert.ok(!has(r.tests, /largo/)); assert.equal(r.boundaries.length, 1); assert.ok(has(r.boundaries, /a\.service\.ts:2 .*b\.repository.*y 1 más/));
});

test('code-health: a clean project gives nothing, and the command prints each part with its count and changes no file', () => {
  const d = repo({ 'src/main.ts': "import { b } from './b';\nb();\n", 'src/b.ts': 'export const b = () => 1;\n' }), r = health(d);
  assert.deepEqual(Object.values(r).map((x) => x.length), Object.values(r).map(() => 0));
  const out = spawnSync(process.execPath, [path.join(SKILLS, 'code-health', 'scripts', 'scan.mjs')], { cwd: d, encoding: 'utf8' }).stdout;
  assert.match(out, /Código muerto: 0/); assert.equal(spawnSync('git', ['status', '--short'], { cwd: d, encoding: 'utf8' }).stdout.split('\n').filter((l) => /^.M|^\?\?/.test(l)).length, 0);
});

test('query-tuning: each point by its line: a query in a loop, no limit, a filter no index can use, a calculation in the database and a relation with no index', () => {
  const r = queries(repo({
    'src/orders.repository.ts': [
      'async function bad(ids) {', '  for (const id of ids) {', '    const o = await this.prisma.order.findUnique({ where: { id } });', '  }',
      '  await Promise.all(ids.map(async (id) => {', '    await this.prisma.order.update({ where: { id }, data: {} });', '  }));',
      '  const all = await this.prisma.order.findMany({ where: { brandId } });', '  return this.prisma.$queryRaw`SELECT count(*), date_trunc(\'day\', created_at) FROM orders WHERE lower(email) = ${email} AND name ILIKE \'%x%\'`;', '}',
      'async function good(ids) {', '  return this.prisma.order.findMany({ where: { id: { in: ids } }, select: { id: true }, take: 50 });', '}'].join('\n'),
    'prisma/schema.prisma': 'model Order {\n  id String @id\n  brandId String\n  userId String\n  brand Brand @relation(fields: [brandId], references: [id])\n  user User @relation(fields: [userId], references: [id])\n  @@index([userId, id])\n}\n',
  }));
  assert.ok(has(r.loops, /repository\.ts:3 /) && has(r.loops, /repository\.ts:6 /)); assert.equal(r.loops.length, 2);
  assert.ok(has(r.unbounded, /repository\.ts:8 /)); assert.ok(!has(r.unbounded, /:12 /));
  assert.ok(has(r.sargable, /:9 .*lower/) && has(r.sargable, /:9 .*%/));
  assert.ok(has(r.calculations, /:9 .*count/i));
  assert.ok(has(r.indexes, /schema\.prisma:5 .*brandId/)); assert.ok(!has(r.indexes, /userId/));
});

test('the health review is suggested to the user after twenty tasks with code, once a week, and again only after the next review', () => {
  const rec = (i, x = {}) => ({ id: `2026-12-29 · T${i}`, files: ['/p/src/a.ts'], at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), ...x }), many = Array.from({ length: 20 }, (_, i) => rec(i + 1)), state = path.join(repo({ 'a.txt': '' }), 'h.json'), now = Date.now();
  assert.match(healthNote(many, 'p', { state, now }), /20 tareas.*salud del código/);
  assert.equal(healthNote(many, 'p', { state, now: now + 86400000 }), '', 'said this week');
  assert.match(healthNote(many, 'p', { state, now: now + 8 * 86400000 }), /salud/);
  assert.equal(healthNote(many.slice(1), 'q', { state, now }), '', 'nineteen');
  assert.equal(healthNote([...many, rec(21, { skills: ['code-health'] })], 'r', { state, now }), '', 'reviewed');
  assert.equal(healthNote(many.map((r) => ({ ...r, files: ['/p/README.md'] })), 's', { state, now }), '', 'no code changed');
});

test('the two skills are owned, listed and pointed at by their departments; the six points live in one place', () => {
  const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), 'utf8'), map = JSON.parse(read('waymark', 'skill-map.json')).skills;
  for (const [s, dept] of [['code-health', 'dept-architecture'], ['query-tuning', 'dept-data']]) {
    assert.equal(map[s].owned, true); assert.match(read('waymark', 'skill-registry.md'), new RegExp(`\`${s}\``)); assert.match(read(dept, 'SKILL.md'), new RegExp(`\`${s}\``)); assert.match(read(s, 'SKILL.md'), new RegExp(`owner ${dept}`));
  }
  const q = read('query-tuning', 'SKILL.md');
  for (const p of [/Index/, /Narrow/, /Sargable/, /Warm/, /loop/, /EXPLAIN ANALYZE/, /test database/, /never.*production/i]) assert.match(q, p);
  assert.doesNotMatch(read('dept-data', 'procedures.md'), /\*\*Sargable\.\*\*/, 'moved, not copied');
});
