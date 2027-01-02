#!/usr/bin/env node
// code-health · what a project carries without needing it: dead code, dead or repeated styles, repeated logic, tests that prove nothing, crossed boundaries, layers with one
// use and debt. It only reads, with no dependency and no network, and names candidates by file and line: a name used through a string, a template of another tool or another
// repository is not seen here, so each one is checked before anything is removed.   node scan.mjs [folder] [--json] [--all]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i, STYLE = /\.(?:css|scss|sass|less)$/i, MARKUP = /\.(?:html?|vue|svelte|[jt]sx)$/i;
const SPEC = /\.(?:spec|test|e2e)\.[cm]?[jt]sx?$|(?:^|\/)(?:__tests__|tests?|e2e)\//i, OUT = /(?:^|\/)(?:node_modules|dist|build|coverage|vendor|generated|migrations?|\.[^/]+)\/|\.d\.ts$|\.min\.|\.generated\./i;
const ENTRY = /(?:^|\/)(?:main|index|server|app|cli|worker|seed|setup|polyfills|environment[^/]*|[^/]*\.(?:config|routes|module|stories))\.[cm]?[jt]sx?$|(?:^|\/)(?:scripts|bin|prisma|public)\//i;
const MIN_LINES = 8, MIN_CHARS = 200, LONG = 500;
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
const words = (text) => text.match(/[A-Za-z_$][\w$]*/g) || [];

function read(root) {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => { const p = path.posix.join(d, e.name); return OUT.test(`${p}/`) ? [] : e.isDirectory() ? walk(p) : [p]; });
  return (r.status === 0 ? r.stdout.split('\n').filter(Boolean) : walk('')).filter((f) => !OUT.test(f) && (CODE.test(f) || STYLE.test(f) || MARKUP.test(f)))
    .flatMap((file) => { try { const text = fs.readFileSync(path.join(root, file), 'utf8'); return text.length < 400000 ? [{ file, text, spec: SPEC.test(file) }] : []; } catch { return []; } });
}
// The text without its comments, each line kept in its place.
const bare = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

function deadCode(files) {
  const code = files.filter((f) => CODE.test(f.file)), uses = new Map(), inSpec = new Set();
  for (const f of files) for (const w of new Set(words(bare(f.text)))) if (f.spec) inSpec.add(w); else uses.set(w, (uses.get(w) || 0) + 1);
  return code.filter((f) => !f.spec && !ENTRY.test(f.file)).flatMap((f) => {
    const t = bare(f.text), own = new Map(); for (const w of words(t)) own.set(w, (own.get(w) || 0) + 1);
    return [...t.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:const|let|function\*?|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm)].filter((m) => uses.get(m[1]) === 1 && own.get(m[1]) === 1)
      .map((m) => ({ at: `${f.file}:${lineAt(t, m.index)}`, what: inSpec.has(m[1]) ? `${m[1]}: solo lo usa su prueba` : `${m[1]}: exportado y sin uso` }));
  });
}
function styles(files) {
  const said = files.filter((f) => !STYLE.test(f.file)).map((f) => f.text).join('\n'), names = new Set(said.match(/[A-Za-z_-][\w-]*/g) || []);
  const prefixes = [...new Set([...said.matchAll(/([a-z][\w-]*-)(?:\$\{|\{\{|['"`]\s*\+)/gi)].map((m) => m[1]))], out = [], bodies = new Map();
  for (const f of files.filter((x) => STYLE.test(x.file))) {
    const t = bare(f.text), told = new Set();
    for (const m of t.matchAll(/\.(-?[A-Za-z_][\w-]*)(?=[^{};]*\{)/g)) {
      const c = m[1];
      if (told.has(c) || names.has(c) || /^(?:p|ng|mat|cdk|pi|fa|mce|ql|swiper|leaflet)-/.test(c) || prefixes.some((p) => c.startsWith(p)) || t[m.index - 1] === '&') continue;
      told.add(c); out.push({ at: `${f.file}:${lineAt(t, m.index)}`, what: `.${c}: clase sin uso` });
    }
    for (const m of t.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      const decl = m[2].split(';').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).sort();
      if (decl.length < 4) continue;
      const key = decl.join(';'); bodies.set(key, [...(bodies.get(key) || []), { at: `${f.file}:${lineAt(t, m.index + m[1].search(/\S/))}`, sel: m[1].replace(/\s+/g, ' ').trim().slice(0, 50) }]);
    }
  }
  for (const [key, l] of bodies) if (l.length > 1) out.push({ at: l[0].at, what: `la misma regla ${l.length} veces (${key.split(';').length} propiedades): ${l.slice(0, 4).map((x) => `${x.sel} ${x.at}`).join(' · ')}` });
  return out;
}
function duplicates(files) {
  const seen = new Map(), out = [];
  for (const f of files.filter((x) => CODE.test(x.file) && !x.spec)) {
    const rows = bare(f.text).split('\n').map((l, i) => [l.trim(), i + 1]).filter(([l]) => l && !/^(?:import\b|export \{|[{}()[\];,]+$|\} from )/.test(l));
    for (let i = 0; i + MIN_LINES <= rows.length; i++) { const part = rows.slice(i, i + MIN_LINES), key = part.map((r) => r[0]).join('\n'); if (key.length >= MIN_CHARS) seen.set(key, [...(seen.get(key) || []), { file: f.file, line: part[0][1] }]); }
  }
  const told = new Map(); // a repeated stretch is one finding, not one per window
  for (const places of seen.values()) {
    if (places.length < 2) continue;
    const key = places.map((p) => p.file).join('|'), last = told.get(key);
    if (last && places.every((p, i) => p.line > last.at[i].line - 1 && p.line <= last.to[i] + 3)) { last.to = places.map((p) => p.line); last.row.lines++; continue; }
    const row = { at: `${places[0].file}:${places[0].line}`, lines: MIN_LINES, places }; out.push(row); told.set(key, { at: places, to: places.map((p) => p.line), row });
  }
  return out.sort((a, b) => b.lines * b.places.length - a.lines * a.places.length).map((r) => ({ at: r.at, what: `${r.lines} líneas repetidas en ${r.places.length} lugares: ${r.places.slice(0, 4).map((p) => `${p.file}:${p.line}`).join(' · ')}` }));
}
// What a test that only says "it is there" checks, whatever its name promises.
const ONLY_EXISTS = /^(?:toBeTruthy|toBeDefined|toExist|ok|exist|toBeInTheDocument|toMatchSnapshot|toMatchInlineSnapshot)$/;
// How many commits changed each file, newest first by position: Map(file → [index of each commit]).
function history(root) {
  const r = spawnSync('git', ['log', '-n', '3000', '--no-merges', '--name-only', '--format=%x01'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20000 }), out = new Map();
  (r.status === 0 ? r.stdout.split('\x01').slice(1) : []).forEach((c, i) => { for (const f of c.split('\n').filter(Boolean)) out.set(f, [...(out.get(f) || []), i]); });
  return out;
}
const LEFT_BEHIND = 5; // changes of the piece since its test was last touched
function left(root, files) {
  const specs = files.filter((x) => x.spec && CODE.test(x.file)), byFile = new Map(files.map((f) => [f.file, f])), used = new Map(), log = specs.length ? history(root) : new Map(), out = [];
  for (const f of files) if (!f.spec) for (const w of new Set(words(bare(f.text)))) used.set(w, (used.get(w) || 0) + 1);
  for (const f of specs) {
    const t = bare(f.text), mine = [...t.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s+['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => { const b = path.posix.join(path.posix.dirname(f.file), m[2]); const file = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs'].map((x) => b + x).concat(b.replace(/\.[cm]?js$/, '.ts')).find((x) => byFile.has(x)); return { names: m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean), file }; }).filter((m) => m.file && !byFile.get(m.file).spec);
    // every name it takes from the project is known only by the file that declares it: the function and its test are both dead
    if (mine.length && !mine.some((m) => ENTRY.test(m.file)) && mine.every((m) => m.names.length && m.names.every((n) => used.get(n) === 1))) out.push({ at: `${f.file}:1`, what: `prueba algo que nadie más usa: ${mine.flatMap((m) => m.names).slice(0, 3).join(', ')} (se van las dos)` });
    for (const m of t.matchAll(/^[ \t]*(?:it|test)\s*\(\s*(['"`])([^\n]*?)\1\s*\)/gm)) out.push({ at: `${f.file}:${lineAt(t, m.index + m[0].search(/\S/))}`, what: `a medias: «${m[2].slice(0, 80)}» está sin escribir` });
    const own = mine.find((m) => path.posix.basename(m.file).replace(/\.\w+$/, '') === path.posix.basename(f.file).replace(/\.(?:spec|test)\.\w+$/, '')), last = log.get(f.file)?.[0], since = own && last !== undefined ? (log.get(own.file) || []).filter((i) => i < last).length : 0;
    if (since >= LEFT_BEHIND) out.push({ at: `${f.file}:1`, what: `quedó atrás: ${path.posix.basename(own.file)} cambió ${since} veces desde la última vez que se tocó esta prueba` });
  }
  return out;
}
function tests(root, files) {
  const out = left(root, files), bodies = new Map(), exists = (from, to) => { const b = path.join(root, path.dirname(from), to); return ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.vue', '.svelte', '.json', '/index.ts', '/index.js', '/index.tsx'].some((x) => fs.existsSync(b + x)) || (/\.[cm]?js$/.test(to) && fs.existsSync(b.replace(/js$/, 'ts'))); };
  for (const f of files.filter((x) => x.spec && CODE.test(x.file))) {
    const t = bare(f.text), at = (i) => `${f.file}:${lineAt(t, i)}`;
    for (const m of t.matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g)) if (!exists(f.file, m[1])) out.push({ at: at(m.index), what: `prueba de algo que no existe: ${m[1]}` });
    for (const m of t.matchAll(/^[ \t]*(?:x(?:it|describe|test)|(?:it|describe|test)\.(?:skip|todo))\s*\(\s*(['"`])(.*?)\1/gm)) out.push({ at: at(m.index + m[0].search(/\S/)), what: `se salta: «${m[2].slice(0, 80)}»` });
    for (const m of t.matchAll(/^([ \t]*)(?:it|test)\s*\(\s*(['"`])(.*?)\2\s*,/gm)) {
      const rest = t.slice(m.index + m[0].length), close = rest.search(new RegExp(`^${m[1]}\\}\\s*(?:,\\s*[\\w_]+\\s*)?\\)`, 'm')), line = rest.split('\n')[0], body = /\)\s*;?\s*$/.test(line) && /\}/.test(line) ? line : rest.slice(0, close < 0 ? 4000 : close);
      if (!/expect|assert|should|toThrow|verify|snapshot/i.test(body)) out.push({ at: at(m.index + m[1].length), what: `«${m[3].slice(0, 80)}» no comprueba nada (sin expect)` });
      else { const checks = [...body.matchAll(/\)\s*(?:\.not)?\.(to\w+)\s*\(|\bassert(?:\.(\w+))?\s*\(/g)].map((x) => x[1] || x[2] || 'ok'); if (checks.length && checks.every((c) => ONLY_EXISTS.test(c))) out.push({ at: at(m.index + m[1].length), what: `a medias: «${m[3].slice(0, 60)}» solo comprueba que existe` }); }
      const key = body.replace(/\s+/g, ' ').trim(); if (key.length < 60) continue;
      if (bodies.has(key)) out.push({ at: at(m.index + m[1].length), what: `«${m[3].slice(0, 60)}» repite la prueba de ${bodies.get(key)}` }); else bodies.set(key, at(m.index + m[1].length));
    }
  }
  return out;
}
// A feature that imports the inside of another: src/features/a → src/features/b/…, src/modules/a → src/modules/b/…. The way in is the other's index where it has one;
// where the project has none, its module, services, types and events are public by use, and only its data access and private folders are its inside. One row per pair.
const PRIVATE = /(?:^|\/)(?:internal|private|impl)\/|\.(?:repository|dao|sql|queries|mapper|entity)$/i;
function boundaries(files) {
  const owner = (p) => p.match(/(?:^|\/)(features|modules|domains|contexts|packages|apps)\/([^/]+)\/(.+)$/);
  const front = new Set(files.map((f) => f.file.match(/^(.*(?:features|modules|domains|contexts|packages|apps)\/[^/]+)\/(?:index|public[^/]*)\.[cm]?[jt]s$/)?.[1]?.split('/').pop()).filter(Boolean)), pairs = new Map();
  files.filter((f) => CODE.test(f.file) && !f.spec).flatMap((f) => { const from = owner(f.file); if (!from) return []; const t = bare(f.text);
    return [...t.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].flatMap((m) => { const to = owner(m[1].startsWith('.') ? path.posix.join(path.posix.dirname(f.file), m[1]) : m[1]); return to && to[1] === from[1] && to[2] !== from[2] && !/^(?:shared|common|core)$/.test(to[2]) && !/^(?:index|public[^/]*|contract[^/]*)$/.test(to[3]) && (front.has(to[2]) || PRIVATE.test(to[3])) ? [{ pair: `${from[2]} → ${to[2]}`, at: `${f.file}:${lineAt(t, m.index)}`, what: `${from[2]} entra a lo interno de ${to[2]}: ${m[1]}` }] : []; }); }).forEach((x) => { const p = pairs.get(x.pair); if (p) p.more++; else pairs.set(x.pair, { ...x, more: 0 }); });
  return [...pairs.values()].sort((a, b) => b.more - a.more).map(({ at, what, more }) => ({ at, what: more ? `${what} (y ${more} más)` : what }));
}
function overengineering(files) {
  const code = files.filter((f) => CODE.test(f.file) && !f.spec), all = code.map((f) => bare(f.text)).join('\n'), users = new Map();
  for (const m of all.matchAll(/\b(?:implements|extends)\s+([\w$,\s<>.]+?)(?=\s*\{)/g)) for (const n of new Set(words(m[1]))) users.set(n, (users.get(n) || 0) + 1);
  return code.flatMap((f) => { const t = bare(f.text);
    const one = [...t.matchAll(/^export\s+(?:(interface)|abstract\s+class)\s+([A-Za-z_$][\w$]*)/gm)].filter((m) => users.get(m[2]) === 1 && (!m[1] || new RegExp(`implements[^{]*\\b${m[2]}\\b`).test(all))).map((m) => ({ at: `${f.file}:${lineAt(t, m.index)}`, what: `${m[2]}: abstracción con una sola implementación` }));
    const methods = [...t.matchAll(/^\s+(?:public\s+|async\s+)*([a-z]\w*)\s*\([^)]*\)(?:\s*:\s*[^{]+)?\s*\{\s*\n?\s*([^\n]*)\n?\s*\}/gm)], pass = methods.filter((m) => new RegExp(`^return\\s+(?:await\\s+)?this\\.\\w+\\.${m[1]}\\(`).test(m[2]));
    return pass.length >= 3 && pass.length >= methods.length * 0.7 && !/controller|resolver/i.test(f.file) ? [...one, { at: `${f.file}:${lineAt(t, pass[0].index + 1)}`, what: `${pass.length} métodos que solo llaman a otro con el mismo nombre` }] : one; });
}
function debt(files) {
  return files.filter((f) => CODE.test(f.file)).flatMap((f) => { const rows = f.text.split('\n'), marks = rows.flatMap((l, i) => { const m = l.match(/\b(TODO|FIXME|HACK|XXX)\b|(@ts-ignore|@ts-nocheck|eslint-disable)/); return m && /\/\/|\/\*|\*|<!--/.test(l) ? [{ at: `${f.file}:${i + 1}`, what: l.trim().slice(0, 110) }] : []; });
    return [...marks, ...(!f.spec && rows.length > LONG ? [{ at: `${f.file}:1`, what: `archivo de ${rows.length} líneas` }] : [])]; });
}

export const PARTS = { dead: 'Código muerto', styles: 'Estilos y clases muertas o repetidas', duplicates: 'Lógica duplicada', tests: 'Pruebas muertas, a medias, que quedaron atrás o repetidas', boundaries: 'Límites entre módulos cruzados', overengineering: 'Sobreingeniería', debt: 'Deuda anotada y archivos enormes' };
export function scan(root) {
  const files = read(root);
  return { dead: deadCode(files), styles: styles(files), duplicates: duplicates(files), tests: tests(root, files), boundaries: boundaries(files), overengineering: overengineering(files), debt: debt(files) };
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), r = scan(path.resolve(args.find((a) => !a.startsWith('--')) || '.')), top = args.includes('--all') ? Infinity : 12;
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else for (const [k, title] of Object.entries(PARTS)) { console.log(`\n${title}: ${r[k].length}`); for (const x of r[k].slice(0, top)) console.log(`- ${x.at} · ${x.what}`); if (r[k].length > top) console.log(`- … y ${r[k].length - top} más (--all)`); }
}
