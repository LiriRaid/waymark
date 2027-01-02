// Waymark 2.0.25 · point 14 (docs/adr/0112): from an ask to its decisions, commits, pull request, tag and version on npm, and back; and the records signed with no step for the user.
// Run: node --test tests/trace.test.mjs
import './helpers/isolate.mjs'; // first: no test touches the real home or inherits the session's environment
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'waymark', 'scripts');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-trace-'));
process.env.WAYMARK_ENGRAM = ''; process.env.WAYMARK_HOME = process.env.WAYMARK_AGENTS_HOME = path.join(base, 'wm');
delete process.env.WAYMARK_SIGNING_KEY; // signing as it comes
process.env.GIT_CONFIG_GLOBAL = path.join(base, 'none'); // no signing key of git's
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const T = await import(`file://${SCRIPTS}/trace.mjs`);
const S = await import(`file://${SCRIPTS}/sign.mjs`);
const V = await import(`file://${SCRIPTS}/verify.mjs`);
const { appendRecord } = await import(`file://${SCRIPTS}/provenance.mjs`);

const DAY = new Date().toLocaleDateString('sv'), id = (k) => `${DAY} · T${k}`;
let n = 0;
function repo() {
  const d = path.join(base, `p${++n}`); fs.mkdirSync(path.join(d, '.waymark'), { recursive: true });
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); if (r.status) throw new Error(`${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(d, '.waymark', 'memory.md'), '# P\n\n## Work in progress\n');
  fs.writeFileSync(path.join(d, '.git', 'info', 'exclude'), '.waymark/\n');
  const commit = (file, text, msg, task) => { fs.writeFileSync(path.join(d, file), text); git('add', '-A'); git('commit', '-qm', `${msg}${task ? `\n\nWaymark-Task: ${task}` : ''}`); return git('rev-parse', 'HEAD'); };
  commit('package.json', JSON.stringify({ name: 'demo-pkg', version: '1.0.0' }), 'chore: start'); git('tag', 'v1.0.0');
  return { d, git, commit };
}
const rec = (k, commits, more = {}) => ({ id: id(k), agent: 'claude', at: new Date().toISOString(), session: `s${k}`, prompt: `pedido ${k}`, files: [], commits, decisions: [], cierre: `## Cierre · ${id(k)}\nResultado: hecho\nDecidí: redondear al final ← evita un céntimo de más\nEvidencia: observada x\nAprendido: y`, outcome: { result: 'hecho' }, ...more });
// main ← PR #7 (develop) ← PR #5 (the branch of the task); then the tag
function released() {
  const r = repo(), { git, commit, d } = r;
  git('switch', '-qc', 'develop'); git('switch', '-qc', 'feat/cupon');
  const a = commit('cart.js', 'a', 'feat(cart): coupon', id(1)), b = commit('cart.js', 'ab', 'fix(cart): rounding', `${id(1)}b`);
  git('switch', '-q', 'develop'); git('merge', '-q', '--no-ff', '-m', 'Merge pull request #5 from me/feat/cupon', 'feat/cupon');
  const other = commit('mail.js', 'm', 'feat(mail): receipt (#6)', id(2)); // squashed
  git('switch', '-q', 'main'); git('merge', '-q', '--no-ff', '-m', 'Merge pull request #7 from me/develop', 'develop');
  commit('package.json', JSON.stringify({ name: 'demo-pkg', version: '1.1.0' }), 'release: 1.1.0'); git('tag', 'v1.1.0');
  const later = commit('x.js', 'x', 'feat(x): later', id(3));
  appendRecord(d, rec(1, [a])); appendRecord(d, rec('1b', [b])); appendRecord(d, rec(2, [other])); appendRecord(d, rec(3, [later]));
  return { ...r, a, b, other, later };
}
const npm = async (name, version) => (name === 'demo-pkg' && version === '1.1.0' ? { at: '2026-12-30T10:00:00.000Z' } : { missing: true });

test('14: from the ask to npm: its decisions, its commits with the ones of its follow-up, both pull requests, the tag and the published version', async () => {
  const { d, a, b } = released(), t = await T.trace(d, 'T1', { npm });
  assert.equal(t.tasks.length, 1); const x = t.tasks[0];
  assert.equal(x.id, id(1)); assert.equal(x.asked, 'pedido 1');
  assert.ok(x.decisions.some((s) => /redondear al final/.test(s)));
  assert.deepEqual(x.commits.map((c) => c.sha).sort(), [a, b].sort());
  for (const c of x.commits) { assert.deepEqual(c.prs, [5, 7]); assert.equal(c.tag, 'v1.1.0'); }
  assert.deepEqual(x.published, [{ name: 'demo-pkg', version: '1.1.0', tag: 'v1.1.0', at: '2026-12-30T10:00:00.000Z' }]);
  assert.match(T.traceText(t), /pedido 1[\s\S]*redondear[\s\S]*#5[\s\S]*#7[\s\S]*v1\.1\.0[\s\S]*demo-pkg@1\.1\.0/);
});

test('14: and back: from the version, the tag, a pull request or a commit to the asks behind it', async () => {
  const { d, a, other } = released(), ids = async (what) => (await T.trace(d, what, { npm })).tasks.map((x) => x.id).sort();
  assert.deepEqual(await ids('demo-pkg@1.1.0'), [id(1), id(2)]);
  assert.deepEqual(await ids('1.1.0'), [id(1), id(2)]); assert.deepEqual(await ids('v1.1.0'), [id(1), id(2)]);
  assert.deepEqual(await ids('#5'), [id(1)]); assert.deepEqual(await ids('#6'), [id(2)]); assert.deepEqual(await ids('#7'), [id(1), id(2)]);
  assert.deepEqual(await ids(a.slice(0, 9)), [id(1)]); assert.deepEqual(await ids(other), [id(2)]);
});

test('14: what has not left yet is said, not guessed: no tag, no network, a task with no commit, something unknown', async () => {
  const { d } = released(); appendRecord(d, rec(4, []));
  const t = await T.trace(d, 'T3', { npm });
  assert.equal(t.tasks[0].commits[0].tag, null); assert.match(T.traceText(t), /sin publicar todavía/);
  const off = await T.trace(d, 'T1', { npm: async () => null });
  assert.equal(off.tasks[0].published[0].at, null); assert.match(T.traceText(off), /sin comprobar en npm/);
  assert.match(T.traceText(await T.trace(d, 'T4', { npm })), /sin commit/);
  assert.match((await T.trace(d, 'T99', { npm })).error, /T99/); assert.match((await T.trace(d, '9.9.9', { npm })).error, /9\.9\.9/);
});

test('14: a commit rebased since is followed by its trailer, not shown twice', async () => {
  const { d, git, commit } = repo(), old = (git('switch', '-qc', 'f'), commit('a.js', '1', 'feat: a', id(1)));
  appendRecord(d, rec(1, [old]));
  git('commit', '-q', '--amend', '-m', `feat: a, better\n\nWaymark-Task: ${id(1)}`);
  const t = await T.trace(d, 'T1', { npm });
  assert.deepEqual(t.tasks[0].commits.map((c) => c.sha), [git('rev-parse', 'HEAD')]);
});

test('14: the records are signed with no step for the user: a key of this machine, made once, that vouches only for the records', () => {
  const { d } = repo(), wm = process.env.WAYMARK_HOME;
  fs.rmSync(path.join(wm, 'keys'), { recursive: true, force: true }); fs.mkdirSync(wm, { recursive: true }); fs.writeFileSync(path.join(wm, 'ALLOWED_SIGNERS'), '# mine'); // no line break at its end
  appendRecord(d, rec(1, [])); appendRecord(d, rec(2, []));
  const rows = V.anchorReport(d).rows;
  assert.deepEqual(rows.map((r) => r.state), ['signed', 'signed']); assert.match(S.say(rows[0]), /this machine/);
  const line = fs.readFileSync(path.join(wm, 'ALLOWED_SIGNERS'), 'utf8').replace('# mine\n', '').trim();
  assert.equal(line.split('\n').length, 1); assert.match(line, /namespaces="waymark-anchor"/);
  const f = path.join(base, 'st.json'); fs.writeFileSync(f, '{}');
  assert.equal(S.signFile(f, S.NS_ATTEST).state, 'nokey', 'an attestation keeps asking for the user\'s own key');
  const forged = S.signData('x', S.NS_ATTEST, S.recordsKey());
  assert.notEqual(S.verifySignature('x', forged.sig, S.NS_ATTEST).state, 'signed', 'and one made with this key is not trusted');
});

test('14: signing can be turned off, the user\'s own key goes first, and a questions-only log makes no key', () => {
  const { d } = repo(), key = S.recordsKey({ make: false }), wm = process.env.WAYMARK_HOME;
  fs.rmSync(path.dirname(key || path.join(wm, 'keys', 'x')), { recursive: true, force: true }); fs.rmSync(path.join(wm, 'ALLOWED_SIGNERS'), { force: true });
  appendRecord(d, { kind: 'Q', at: new Date().toISOString(), session: 's', prompt: 'q' }); assert.equal(S.recordsKey({ make: false }), null);
  fs.writeFileSync(path.join(wm, 'preferences.md'), '- Signing key: none\n');
  appendRecord(d, rec(1, [])); assert.equal(S.recordsKey({ make: false }), null); assert.ok(V.anchorReport(d).rows.every((r) => r.state === 'unsigned'));
  fs.rmSync(path.join(wm, 'preferences.md'));
});
