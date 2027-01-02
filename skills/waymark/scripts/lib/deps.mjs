// Waymark · the packages a task adds (docs/adr/0114), read by the hooks: which ones a command or an edit adds, what is already known of each, and what is said. Nothing here
// goes to the network: deps.mjs does it in a process of its own, once per package and version, and leaves what it found in ~/.waymark/deps/.
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome, WAYMARK_CMD } from './paths.mjs';
import { readJson, writeJson } from './fs.mjs';
import { shellRuns } from '../runs.mjs';

// ---------- what is added ----------
const words = (t) => (String(t).match(/"[^"]*"|'[^']*'|\S+/g) || []).map((w) => w.replace(/^["']|["']$/g, ''));
const LOCAL = /^(?:\.{1,2}(?:[\\/]|$)|[\\/~]|[A-Za-z]:[\\/]|(?:file|link|portal|workspace|catalog|patch|git|git\+\w+|https?|ssh|github|gitlab|bitbucket):)|\.(?:tgz|whl|tar\.gz|gem)$/i;
const dep = (eco, name, version = '') => { const v = String(version || '').trim(); return !name || LOCAL.test(name) || LOCAL.test(v) || !/^@?[\w.-]+(?:\/[\w.~/-]+)?$/.test(name) ? null : { eco, name, version: v === 'latest' || v === '*' ? '' : v }; };
const NPM = (w) => { const at = w.indexOf('@', 1), name = at > 0 ? w.slice(0, at) : w, v = at > 0 ? w.slice(at + 1) : '', alias = v.match(/^npm:(.+)$/); return alias ? NPM(alias[1]) : /^@?[\w.-]+(?:\/[\w.-]+)?$/.test(name) && (name[0] === '@') === name.includes('/') ? dep('npm', name, v) : null; };
const PIP = (w) => { const m = w.match(/^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*(?:(===?)\s*([\w.!+-]+)|[<>~!=@].*)?$/); return m ? dep('PyPI', m[1], m[2] ? m[3] : '') : null; };
const AT = (eco) => (w) => { const m = w.match(/^(.+?)(?:[@:]([^@:]+))?$/); return dep(eco, m[1], m[2]); };
const one = (eco) => (w) => dep(eco, w);
// Each manager: how its command that adds begins, how a name is written, and the options that take a value.
const MANAGERS = [
  [/^(?:npm|cnpm)\s+(?:-\S+\s+(?:(?=[^-\s]*[\\/.])\S+\s+)?)*(?:i|install|add)\s/, NPM, /^(?:-w|--workspace|--prefix|-C|--registry|--tag|--cache|--loglevel)$/], [/^(?:pnpm|yarn|bun)\s+(?:(?:--filter|-F|--dir|-C|--cwd|workspace)[ =]\S+\s+|-\S+\s+)*(?:add|(?<=^(?:pnpm|bun)\s(?:.*\s)?)i(?:nstall)?)\s/, NPM, /^(?:--filter|-F|--dir|-C|--cwd|--registry)$/],
  [/^(?:(?:python[\d.]*|py)\s+-m\s+)?pip[\d.]*\s+install\s|^uv\s+(?:pip\s+install|add)\s|^poetry\s+add\s|^pipenv\s+install\s|^pdm\s+add\s/, PIP, /^(?:-r|--requirement|-c|--constraint|-e|--editable|-i|--index-url|--extra-index-url|-t|--target|-f|--find-links|-G|--group|--source)$/],
  [/^bundle\s+add\s|^gem\s+install\s/, one('RubyGems'), /^(?:-v|--version|-g|--group|-s|--source|-r|--require|-i|--install-dir)$/], [/^cargo\s+add\s/, AT('crates.io'), /^(?:-F|--features|-p|--package|--rename|--path|--git|--branch|--registry)$/],
  [/^composer\s+(?:-\S+\s+)*require\s/, AT('Packagist'), /^(?:-d|--working-dir)$/], [/^go\s+get\s/, (w) => { const d = AT('Go')(w); return d && /^[\w-]+\.\w/.test(d.name) ? d : null; }, /^$/],
];
const QUICK = /\b(?:npm|pnpm|yarn|bun|pip[\d.]*|uv|poetry|pipenv|pdm|bundle|gem|cargo|composer|go)\b[^\n]*\b(?:i|install|add|require|get)\s/;
export function fromCommand(command) {
  if (!QUICK.test(String(command || ''))) return [];
  return shellRuns(command).flatMap(({ text }) => {
    const t = `${text} `, m = MANAGERS.find(([re]) => re.test(t));
    if (!m) return [];
    const [re, read, valued] = m, w = words(t.replace(re, '')), out = [];
    let version = '';
    if (/\s(?:--index-url|-i|--registry|--source)[ =]/.test(t) && !/registry\.npmjs\.org|pypi\.org|rubygems\.org/.test(t)) version = null; // another registry, named here
    for (let i = 0; i < w.length; i++) { if (/^[>&|]|^\d>/.test(w[i])) break; if (w[i].startsWith('-')) { const [k, v] = w[i].split('='); if (/^(?:-v|--version)$/.test(k) && /^(?:bundle|gem)/.test(t)) version = (v || w[i + 1] || '').replace(/^[~<>= ]+/, ''); if (!v && valued.test(k)) i++; continue; } const d = read(w[i]); if (d) out.push(d); }
    return out.map((d) => (version === null ? { ...d, own: true } : version && !d.version ? { ...d, version } : d));
  });
}
// The packages a manifest names → { eco, deps: Map(name → version) }, or null when the file is none.
const table = (text, re) => { const out = []; let on = false; for (const l of String(text).split('\n')) { const h = l.match(/^\s*\[+([^\]]+)\]+/); if (h) { on = re.test(h[1].trim()); continue; } if (on) out.push(l); } return out; };
const pairs = (list) => list.map((l) => l.match(/^\s*["']?([\w./-]+)["']?\s*=\s*(?:["']([^"']*)["']|\{(.*)\})?/)).filter(Boolean).flatMap((m) => (m[3] && /\b(?:path|git|workspace)\s*=/.test(m[3]) ? [] : [[m[1], m[2] ?? m[3]?.match(/version\s*=\s*["']([^"']*)/)?.[1] ?? '']]));
const pins = (list) => list.map((s) => s.replace(/\s*[;#].*$/, '').trim()).filter((s) => s && !s.startsWith('-')).map(PIP).filter(Boolean).map((d) => [d.name, d.version]);
export function manifest(file, text) {
  const b = path.basename(String(file)), json = (keys) => { const o = JSON.parse(text || '{}'); return keys.flatMap((k) => Object.entries(o[k] || {})); };
  try {
    if (b === 'package.json') return { eco: 'npm', deps: new Map(json(['dependencies', 'devDependencies', 'optionalDependencies'])) };
    if (b === 'composer.json') return { eco: 'Packagist', deps: new Map(json(['require', 'require-dev']).filter(([k]) => k.includes('/'))) };
    if (/^requirements[\w.-]*\.txt$/.test(b)) return { eco: 'PyPI', deps: new Map(pins(String(text).split('\n'))) };
    if (b === 'pyproject.toml') return { eco: 'PyPI', deps: new Map([...pins([...String(text).matchAll(/^\s*(?:dependencies|dev|test|tests|docs|lint)\s*=\s*\[([\s\S]*?)\]\s*$/gm)].flatMap((m) => [...m[1].matchAll(/["']([^"'\n]+)["']/g)].map((x) => x[1]))), ...pairs(table(text, /^tool\.poetry(?:\.group\.[\w-]+)?\.(?:dev-)?dependencies$/)).filter(([k]) => k !== 'python')]) };
    if (b === 'Cargo.toml') return { eco: 'crates.io', deps: new Map(pairs(table(text, /(?:^|\.)(?:dev-|build-)?dependencies$/))) };
    if (b === 'Gemfile') return { eco: 'RubyGems', deps: new Map([...String(text).matchAll(/^\s*gem\s+["']([\w-]+)["'](?:\s*,\s*["']([^"']+)["'])?([^\n]*)/gm)].filter((m) => !/\b(?:path|git|github):/.test(m[3])).map((m) => [m[1], m[2] || ''])) };
    if (b === 'go.mod') return { eco: 'Go', deps: new Map([...String(text).matchAll(/^\s*(?:require\s+)?([\w-]+\.[\w./~-]+)\s+(v\d\S*)(?!.*\/\/ indirect)/gm)].map((m) => [m[1], m[2]])) };
  } catch {} // half written: the close reads it whole
  return null;
}
export function fromManifest(file, before, after) {
  const now = manifest(file, after), was = now && manifest(file, before)?.deps;
  return !now ? [] : [...now.deps].filter(([k, v]) => !was?.has(k) || was.get(k) !== v).map(([k, v]) => dep(now.eco, k, v)).filter(Boolean);
}
const MANIFEST = /(?:^|[\\/])(?:package\.json|composer\.json|requirements[\w.-]*\.txt|pyproject\.toml|Cargo\.toml|Gemfile|go\.mod)$/;
export const isManifest = (f) => MANIFEST.test(String(f)) && !/[\\/]node_modules[\\/]/.test(String(f));
// The packages this call of a tool adds: its command, or the edit of a manifest worked out on the file as it is.
export function addedBy(call, input = {}, cwd = process.cwd()) {
  if (call?.command !== undefined) return fromCommand(call.command);
  const file = (call?.files || []).find(isManifest);
  if (!file) return [];
  let was = ''; try { was = fs.readFileSync(path.resolve(cwd, file), 'utf8'); } catch {}
  const edits = input.edits || (input.old_string !== undefined ? [input] : null);
  const now = typeof input.content === 'string' ? input.content : edits ? edits.reduce((t, e) => t.replace(e.old_string, () => e.new_string ?? ''), was) : was;
  return fromManifest(file, was, now);
}

// ---------- names that imitate ----------
const KNOWN = {
  npm: 'react react-dom react-router react-router-dom react-native react-redux redux next nuxt vue vue-router vuex pinia vite vitest svelte astro angular preact solid-js lodash lodash-es underscore express express-session fastify koa hapi nest axios got node-fetch cross-fetch undici superagent request moment moment-timezone dayjs date-fns luxon typescript ts-node ts-jest tsx tslib eslint prettier webpack webpack-cli rollup esbuild parcel babel jest mocha chai sinon cypress playwright puppeteer jsdom cheerio chalk commander yargs inquirer ora debug winston pino morgan dotenv cross-env cors helmet body-parser cookie-parser multer passport jsonwebtoken bcrypt bcryptjs argon2 uuid nanoid zod yup joi ajv class-validator class-transformer mongoose mongodb mysql mysql2 pg sqlite3 better-sqlite3 redis ioredis prisma typeorm sequelize knex drizzle-orm graphql apollo-server socket.io socket.io-client ws rxjs zone.js immer zustand mobx recoil jotai swr formik react-hook-form tailwindcss postcss autoprefixer sass less styled-components bootstrap jquery three chart.js d3 leaflet nodemailer sharp jimp archiver glob rimraf mkdirp fs-extra minimist semver async bluebird colors ansi-styles event-stream node-gyp nodemon pm2 concurrently husky lint-staged stripe openai firebase firebase-admin aws-sdk discord.js telegraf ethers web3 vuetify primeng ngx-toastr hono execa zx turbo lerna',
  PyPI: 'requests urllib3 httpx aiohttp flask django fastapi starlette uvicorn gunicorn pydantic sqlalchemy alembic psycopg2 psycopg2-binary pymongo redis celery numpy pandas scipy matplotlib seaborn scikit-learn tensorflow keras torch torchvision transformers pillow opencv-python beautifulsoup4 lxml selenium scrapy pytest tox black flake8 ruff mypy pylint isort setuptools wheel pip virtualenv poetry click typer rich colorama tqdm pyyaml python-dotenv python-dateutil pytz jinja2 markupsafe werkzeug cryptography paramiko boto3 botocore awscli openai langchain jsonschema marshmallow attrs six certifi idna chardet charset-normalizer',
  RubyGems: 'rails rack rake puma sidekiq devise pundit rspec rspec-rails rubocop pg mysql2 sqlite3 redis nokogiri faraday httparty bundler activerecord activesupport sinatra capybara factory_bot factory_bot_rails faker pry byebug kaminari pagy jwt bcrypt dotenv dotenv-rails sprockets webpacker turbo-rails stimulus-rails importmap-rails jbuilder bootsnap',
  'crates.io': 'serde serde_json tokio reqwest hyper axum actix-web clap anyhow thiserror rand regex log env_logger tracing chrono uuid futures async-trait sqlx diesel rayon itertools lazy_static once_cell bytes base64 syn quote proc-macro2',
  Packagist: 'laravel/framework symfony/symfony symfony/console guzzlehttp/guzzle monolog/monolog phpunit/phpunit doctrine/orm nesbot/carbon twig/twig vlucas/phpdotenv',
};
for (const k of Object.keys(KNOWN)) KNOWN[k] = KNOWN[k].split(' ');
const flat = (s) => s.toLowerCase().replace(/[-_.]/g, ''), sorted = (s) => [...s].sort().join('');
// One letter more, less or changed, or two that swapped places.
function oneAway(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) || (a.length > 4 && sorted(a) === sorted(b) && a[0] === b[0]);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
// The known package a name imitates, or ''. A name people know imitates none; a short one says nothing.
export function looksLike(eco, name) {
  const list = KNOWN[eco] || [], n = String(name).toLowerCase(), f = flat(n);
  if (list.includes(n) || n.startsWith('@') || f.length < 5) return '';
  return list.find((k) => k.length >= 4 && flat(k) === f) || list.find((k) => k.length >= 5 && oneAway(f, flat(k))) || '';
}
// What the project already has that does the same work.
const JOBS = { npm: ['moment dayjs date-fns luxon', 'axios got node-fetch ky superagent request undici', 'lodash lodash-es underscore ramda remeda', 'zod yup joi valibot superstruct ajv', 'jest vitest mocha jasmine ava', 'uuid nanoid cuid ulid', 'redux zustand mobx recoil jotai pinia vuex @reduxjs/toolkit', 'prisma @prisma/client typeorm sequelize knex drizzle-orm mikro-orm', 'winston pino bunyan log4js', 'formik react-hook-form', 'styled-components @emotion/react', 'chart.js recharts apexcharts echarts highcharts', 'express fastify koa hono', 'bcrypt bcryptjs argon2', 'playwright cypress puppeteer', 'socket.io ws', 'sweetalert2 react-toastify ngx-toastr sonner react-hot-toast'], PyPI: ['requests httpx aiohttp urllib3', 'black ruff yapf', 'flake8 pylint ruff', 'pydantic marshmallow attrs', 'flask django fastapi', 'pytest nose'], RubyGems: ['faraday httparty rest-client', 'kaminari pagy will_paginate', 'pundit cancancan', 'rspec minitest'] };
export function sameJob(eco, name, have) {
  const all = new Set(have);
  if (all.has(name)) return '';
  for (const j of JOBS[eco] || []) { const l = j.split(' '); if (l.includes(name)) { const hit = l.find((x) => all.has(x)); if (hit) return hit; } }
  return '';
}

// ---------- what is known of each ----------
const dir = () => path.join(waymarkHome(), 'deps'), factsFile = () => path.join(dir(), 'facts.json'), sessionFile = (s) => path.join(dir(), `${String(s || 'unknown').replace(/[^\w-]/g, '_').slice(0, 80)}.json`);
export const keyOf = (d) => `${d.eco}:${d.name}@${d.asked ?? d.version ?? ''}`;
const MONTH = 30 * 86400000, RETRY = 600000;
// What was found of a package, while it is worth: a month, for faults are found later; ten minutes when it could not be asked.
export function factsOf(d, now = Date.now()) { const f = readJson(factsFile(), {})[keyOf(d)]; return f && now - f.at < (f.offline ? RETRY : MONTH) ? f : null; }
export function keepFacts(...list) {
  const all = readJson(factsFile(), {});
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v.at || 0) > 3 * MONTH) delete all[k];
  for (const f of list) all[keyOf({ ...f, asked: f.asked ?? f.version })] = f;
  writeJson(factsFile(), all);
}

// → { level: 'bad' | 'warn' | 'good' | 'unknown', says: [what was found, for the user], instead }
const YEARS = 3, MANY = 100000;
export function judge(f, now = Date.now()) {
  if (f.own) return { level: 'unknown', says: ['sin comprobar: viene de un registro propio, y su nombre no se manda fuera'], instead: '' };
  if (f.exists === undefined && !f.offline) { const like = looksLike(f.eco, f.name); return { level: like ? 'bad' : 'unknown', says: [...(like ? [`su nombre se parece a ${like} y no es él`] : []), 'sin comprobar todavía'], instead: like }; }
  if (f.offline) { const like = looksLike(f.eco, f.name); return { level: like ? 'bad' : 'unknown', says: [...(like ? [`su nombre se parece a ${like} y no es él`] : []), 'sin comprobar: no se pudo preguntar'], instead: like }; }
  const like = f.downloads > MANY ? '' : looksLike(f.eco, f.name);
  if (!f.exists) return { level: 'bad', says: [`no existe ${f.missing === 'version' ? `la versión ${f.version || f.asked}` : `en ${WHERE[f.eco] || f.eco}`}${like ? `; ¿querías ${like}?` : ''}`], instead: like };
  const bad = [], warn = [], note = [], faults = f.vulns || [], grave = faults.filter((v) => v.malware || /CRITICAL|HIGH/.test(v.severity || '')), age = f.last ? (now - Date.parse(f.last)) / (365 * 86400000) : 0;
  if (faults.some((v) => v.malware)) bad.push('está denunciado como malicioso');
  if (like) bad.push(f.downloads === undefined ? `su nombre se parece a ${like}: comprueba que es el que quieres` : `su nombre se parece a ${like} y lo usa poca gente (${f.downloads} descargas al mes)`);
  if (faults.length) (grave.length ? bad : warn).push(`${faults.length} fallo${faults.length > 1 ? 's' : ''} conocido${faults.length > 1 ? 's' : ''}${grave.length ? `, ${grave.length} grave${grave.length > 1 ? 's' : ''}` : ''}: ${[...grave, ...faults.filter((v) => !grave.includes(v))].slice(0, 2).map((v) => `${v.what || v.id} (${v.id})`).join('; ')}`);
  if (f.deprecated) warn.push('su autor lo da por abandonado');
  else if (age > YEARS) warn.push(`sin versiones nuevas desde ${new Date(f.last).getFullYear()}`);
  if (f.created && now - Date.parse(f.created) < MONTH && !(f.downloads > MANY)) warn.push('se publicó hace menos de un mes');
  if (/\bA?GPL/i.test(f.license || '')) warn.push(`licencia ${f.license}: puede obligar a publicar tu código`); else if (f.license) note.push(`licencia ${f.license}`); else if (f.license === '') warn.push('no dice su licencia');
  if (f.scripts) (bad.length ? bad : note).push('ejecuta código al instalarse');
  const fixed = faults.map((v) => v.fixed).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  return { level: bad.length ? 'bad' : warn.length ? 'warn' : 'good', says: [...bad, ...warn, ...note], instead: like || (fixed && (faults.length === faults.filter((v) => v.fixed).length) ? `${f.name} ${fixed}` : '') };
}
const WHERE = { npm: 'npm', PyPI: 'PyPI', RubyGems: 'RubyGems', 'crates.io': 'crates.io', Packagist: 'Packagist', Go: 'el registro de Go' };
export const sayDep = (d, j) => `${d.name}${d.version ? ` ${d.version}` : ''}: ${j.says.join('; ')}${j.instead ? `. En su lugar: ${j.instead}` : ''}`;

// ---------- the packages of a session ----------
export const pendingOf = (session) => { const f = sessionFile(session); return fs.existsSync(f) ? readJson(f, null) : null; };
export function notePending(session, deps, root) {
  const was = pendingOf(session) || { root, list: [] };
  for (const d of deps) if (!was.list.some((x) => keyOf(x) === keyOf(d))) was.list.push({ ...d, at: Date.now() });
  writeJson(sessionFile(session), was);
}
export const allowDep = (session, d) => { const was = pendingOf(session) || { list: [] }; writeJson(sessionFile(session), { ...was, allowed: [...new Set([...(was.allowed || []), keyOf(d)])] }); };
export const depAllowed = (session, d) => !!pendingOf(session)?.allowed?.includes(keyOf(d));
// What was found since the last call, said once and only when there is something to say. → the text, or ''
export function newsOf(session) {
  const was = pendingOf(session);
  if (!was?.list?.some((d) => !d.told)) return '';
  const say = [];
  for (const d of was.list) { if (d.told) continue; const f = d.own ? null : factsOf(d); if (!f) continue; d.told = true; const j = judge(f); if (j.level === 'bad' || j.level === 'warn') say.push(`- ${sayDep(f, j)}`); }
  if (was.list.some((d) => d.told)) writeJson(sessionFile(session), was);
  return say.length ? `Waymark: what was found of the packages this task added (it stops nothing; tell the user in your reply, and take the alternative when it is clear):\n${say.join('\n')}` : '';
}
// What a closed task added, for its record and its order: what its calls added, and what its manifests hold that they did not (`changed`: [{ file, before, after }]), so a package
// added by a script counts too. `said`: what the agent wrote, for why it was chosen. → { rows: [{ eco, name, version, level, found, why? }], left: [packages nobody has looked at] }
export function depsOfTask(session, changed, said = '') {
  const was = pendingOf(session), all = new Map(), id = (d) => `${d.eco}:${d.name}`;
  for (const d of (was?.list || []).filter((x) => !x.closed)) all.set(id(d), [d]);
  for (const { file, before, after } of changed) {
    const now = manifest(file, after);
    for (const [k, [d]] of all) if (now && d.eco === now.eco && !now.deps.has(d.name)) all.delete(k); // tried and taken out again
    for (const d of fromManifest(file, before, after)) all.set(id(d), [d, ...(all.get(id(d)) || [])]);
  }
  const left = [], rows = [...all.values()].map((ds) => {
    const f = ds.map((d) => (d.own ? d : factsOf(d))).find(Boolean), d = f || ds[0], j = judge(d);
    if (!f) left.push(ds[0]);
    const why = String(said).split('\n').map((l) => l.match(/Decid[ií]:\s*(.+?)\s*(?:←|<-)\s*(.+)$/)).filter((m) => m && new RegExp(`(?<![\\w-])${d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(m[1])).at(-1)?.[2];
    return { eco: d.eco, name: d.name, version: d.version || '', level: j.level, found: j.says.join('; '), ...(why ? { why: why.slice(0, 200) } : {}) };
  });
  if (was || left.length) { if (left.length) notePending(session, left, was?.root); const now = pendingOf(session); if (now) writeJson(sessionFile(session), { ...now, list: now.list.filter((d) => !d.told || d.at > Date.now() - 86400000).map((d) => ({ ...d, closed: true })) }); }
  return { rows, left };
}
export const depRow = (r) => `- \`${r.name}\`${r.version ? ` ${r.version}` : ''}: ${r.found}${r.why ? ` — elegido: ${r.why}` : ''}`;
export const lookLine = (deps) => `Waymark: ${deps.map((d) => d.name).join(', ')} ${deps.length > 1 ? 'are' : 'is'} sin comprobar (nobody has looked at ${deps.length > 1 ? 'them' : 'it'} on this machine yet): it is being looked at now, beside your work, and what is found reaches you at a next call. Before choosing a package, \`${WAYMARK_CMD} deps <name>\` answers in a second: that it exists, that it imitates no other, its known faults, license and age.`;
