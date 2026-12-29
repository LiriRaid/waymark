#!/usr/bin/env node
// query-tuning · where a backend is likely to lose time in its queries, by the six points, read from its code and its Prisma schema. It only reads and connects to nothing:
// each line is a candidate to measure with EXPLAIN ANALYZE, not a verdict.   node scan.mjs [folder] [--json] [--all]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CODE = /\.(?:[cm]?[jt]s|sql|rb|py|php|java|kt|cs|go)$/i, SKIP = /(?:^|\/)(?:node_modules|dist|build|coverage|vendor|generated|migrations?|migrate|seeds?|scripts|prisma|\.[^/]+)\/|\.(?:spec|test)\.|_(?:spec|test)\.|\.d\.ts$|(?:^|\/)seed\./i;
const QUERY = /\b(?:prisma|tx|db|knex|manager|repo(?:sitory)?|\w+(?:Repo|Repository|Model))\b[\w.$]*\.(?:find\w*|create\w*|update\w*|upsert|delete\w*|count|aggregate|groupBy|save|query|execute|\$queryRaw\w*|\$executeRaw\w*)\s*(?:<[^>]*>)?[(`]|\.(?:\$queryRaw\w*|\$executeRaw\w*)/;
const LOOP = /^\s*(?:for\s*(?:await\s*)?\(|while\s*\()|\.(?:map|forEach|flatMap|reduce)\s*\(\s*async\b/;
const lineAt = (t, i) => t.slice(0, i).split('\n').length;
const indent = (l) => l.search(/\S/);
// The text of a call from its opening bracket to the one that closes it.
function callText(t, open) { let n = 0; for (let i = open; i < t.length && i < open + 6000; i++) { if (t[i] === '(') n++; else if (t[i] === ')' && --n === 0) return t.slice(open, i + 1); } return t.slice(open, open + 6000); }
const top = (call, key) => { let n = 0; for (const m of call.matchAll(/[{([]|[})\]]|\b(\w+)\s*(?=[:,}])/g)) { if (/^[{([]$/.test(m[0])) n++; else if (/^[})\]]$/.test(m[0])) n--; else if (n === 2 && m[1] === key) return true; } return /\.\.\.|^\(\s*\w+\s*\)$/.test(call); }; // options passed whole are not judged

export const PARTS = { indexes: '1 · Índices: relaciones sin índice', calculations: '1 · Cálculos que hace la base de datos', unbounded: '2 · Sin límite o sin filtro', sargable: '3 · Filtros que no pueden usar un índice', loops: '5 · Consultas dentro de un bucle' };
export function scan(root) {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }), out = Object.fromEntries(Object.keys(PARTS).map((k) => [k, []]));
  for (const file of (r.stdout || '').split('\n').filter((f) => f && (/\.prisma$/.test(f) || (CODE.test(f) && !SKIP.test(f))))) {
    let t = ''; try { t = fs.readFileSync(path.join(root, file), 'utf8'); } catch { continue; }
    if (t.length > 600000) continue;
    const at = (i) => `${file}:${lineAt(t, i)}`;
    if (/\.prisma$/.test(file)) { // the database makes no index for a relation by itself (PostgreSQL)
      for (const m of t.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
        const first = [...m[2].matchAll(/@@(?:index|unique|id)\(\s*(?:fields:\s*)?\[\s*(\w+)/g)].map((x) => x[1]), alone = [...m[2].matchAll(/^\s*(\w+)\s+\S+[^\n]*@(?:id|unique)\b/gm)].map((x) => x[1]);
        for (const rel of m[2].matchAll(/@relation\([^)]*fields:\s*\[\s*(\w+)/g)) if (!first.includes(rel[1]) && !alone.includes(rel[1])) out.indexes.push({ at: at(m.index + m[0].indexOf(m[2]) + rel.index), what: `${m[1]}.${rel[1]}: relación sin @@index que empiece por ella` });
      }
      continue;
    }
    const rows = t.split('\n');
    rows.forEach((l, i) => { if (!LOOP.test(l) || /^\s*(?:\/\/|\*|#)/.test(l)) return;
      for (let j = i + 1; j < rows.length && j < i + 60; j++) { if (rows[j].trim() && indent(rows[j]) <= indent(l)) break; if (QUERY.test(rows[j]) && /await|return|yield/.test(rows.slice(Math.max(i, j - 2), j + 1).join(' '))) { if (!out.loops.some((x) => x.at === `${file}:${j + 1}`)) out.loops.push({ at: `${file}:${j + 1}`, what: `${rows[j].trim().slice(0, 100)} (bucle en la línea ${i + 1})` }); } } });
    for (const m of t.matchAll(/\.findMany\s*(?:<[^>]*>)?\(/g)) { const call = callText(t, m.index + m[0].length - 1), no = [!top(call, 'take') && !/\bin:/.test(call) && 'take', !top(call, 'where') && 'where', !top(call, 'select') && !top(call, 'include') && !top(call, 'omit') && 'select'].filter(Boolean); if (no.includes('take')) out.unbounded.push({ at: at(m.index), what: `findMany sin ${no.join(', ')}` }); }
    for (const m of t.matchAll(/\b(?:contains|endsWith)\s*:[^\n]*\n?[^\n]*mode\s*:\s*['"]insensitive/g)) out.sargable.push({ at: at(m.index), what: 'contains/endsWith sin distinguir mayúsculas: es ILIKE \'%x%\'; necesita un índice trigram o una columna de búsqueda' });
    const sql = /\.sql$/i.test(file) ? [[t, 0]] : [...t.matchAll(/`[^`]*\b(?:SELECT|UPDATE|DELETE)\b[^`]*`|(["'])(?:(?!\1)[^\n])*\bSELECT\b(?:(?!\1)[^\n])*\1/gi)].map((m) => [m[0], m.index]);
    for (const [q, from] of sql) {
      for (const m of q.matchAll(/\b(lower|upper|date|date_trunc|to_char|coalesce|cast|trim|unaccent|extract|substring)\s*\([^()]*\)(?:::\w+)?\s*(?:=|<>|[<>]=?|\bi?like\b|\bbetween\b|\bin\b)/gi)) out.sargable.push({ at: at(from + m.index), what: `función sobre la columna filtrada: ${m[0].replace(/\s+/g, ' ').slice(0, 80)}` });
      for (const m of q.matchAll(/\bi?like\s+['"]%[^'"]*/gi)) out.sargable.push({ at: at(from + m.index), what: `comodín al inicio: ${m[0].slice(0, 60)}` });
      const calc = [...new Set([...q.matchAll(/\b(count|sum|avg|percentile_\w+|generate_series|row_number|rank|string_agg|json_agg|jsonb_agg)\s*\(/gi)].map((m) => m[1].toLowerCase()))];
      if (calc.length) out.calculations.push({ at: at(from), what: `${calc.join(', ')}: ¿se puede guardar ya calculado o hacer una vez?` });
    }
    for (const m of t.matchAll(/\.(aggregate|groupBy)\s*\(/g)) if (/prisma|tx|this\.\w+/.test(t.slice(Math.max(0, m.index - 60), m.index))) out.calculations.push({ at: at(m.index), what: `${m[1]} en cada petición` });
  }
  out.unbounded.sort((a, b) => /where/.test(b.what) - /where/.test(a.what)); // the ones that read a whole table first
  return out;
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), r = scan(path.resolve(args.find((a) => !a.startsWith('--')) || '.')), max = args.includes('--all') ? Infinity : 12;
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else { for (const [k, title] of Object.entries(PARTS)) { console.log(`\n${title}: ${r[k].length}`); for (const x of r[k].slice(0, max)) console.log(`- ${x.at} · ${x.what}`); if (r[k].length > max) console.log(`- … y ${r[k].length - max} más (--all)`); } console.log('\n4 · Calentar y 6 · EXPLAIN ANALYZE se miden corriendo la base de datos de pruebas, no leyendo el código.'); }
}
