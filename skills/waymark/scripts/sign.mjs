#!/usr/bin/env node
// Waymark · signatures (docs/adr/0034): who vouches for an anchor and for an attestation, with the user's own ssh key.
// At a task's close the hook signs the anchor that already chains the records (one ssh-keygen call per task, namespace
// waymark-anchor) and keeps the signature as a `kind: "sig"` line appended to the same notes ref; `attest --out` writes a
// `.sig` next to the statement (namespace waymark-attestation). The hook never prompts for a passphrase: a locked key is
// recorded as `locked` and `waymark.mjs sign --pending` signs those from the user's terminal. The key is never read here,
// only handed to ssh-keygen by its path. With no key of the user's, the anchors are signed with one Waymark makes on this
// machine (recordsKey, docs/adr/0112): no step for the user, and it vouches for the records only, never for an attestation.
//   node sign.mjs                   which key would sign, and whether it can without asking
//   node sign.mjs --pending         sign the anchors a locked key left (asks for the passphrase in this terminal)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addAnchor, readAnchors } from './notes.mjs';
import { waymarkHome as HOME } from './lib/paths.mjs';

export const NS_ANCHOR = 'waymark-anchor';
export const NS_ATTEST = 'waymark-attestation';
const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keygen = (args, opts = {}) => spawnSync('ssh-keygen', args, { encoding: 'utf8', timeout: 10000, windowsHide: true, ...opts });

// ---- the key ----
// The key to sign with: WAYMARK_SIGNING_KEY, else the `Signing key: <path>` line of ~/.waymark/preferences.md, else git's
// user.signingkey when gpg.format is ssh. A public key file works with ssh-agent. null: no key of the user's.
// An empty variable, or `Signing key: none`, turns signing off (signingOff).
let gitKey;
const NONE = /^(?:none|no|off|ninguna)$/i;
function toldKey(env) { // what the user wrote: a path, '' (off), or undefined (nothing)
  const given = env.WAYMARK_SIGNING_KEY;
  if (given !== undefined) return NONE.test(given.trim()) ? '' : given.trim();
  try {
    const m = fs.readFileSync(path.join(HOME(), 'preferences.md'), 'utf8').match(/^[-*\s]*(?:\[[^\]]*\]\s*)?Signing key:\s*(.+?)\s*$/im);
    if (m) return NONE.test(m[1]) ? '' : m[1].replace(/^["']|["']$/g, '');
  } catch {}
  return undefined;
}
export const signingOff = (env = process.env) => toldKey(env) === '';
export function signingKey(cwd = process.cwd(), env = process.env) {
  const told = toldKey(env);
  if (told !== undefined) return told || null;
  if (gitKey === undefined) {
    const cfg = (k) => spawnSync('git', ['config', '--get', k], { cwd, encoding: 'utf8', timeout: 3000 }).stdout?.trim() || '';
    gitKey = cfg('gpg.format') === 'ssh' && cfg('user.signingkey') && !cfg('user.signingkey').startsWith('key::') ? cfg('user.signingkey') : null;
  }
  return gitKey;
}
// The key of this machine for its records: made the first time a task closes, with no passphrase, in ~/.waymark/keys, and trusted
// here for the namespace of the anchors alone. → its path, or null (it could not be made; or `make: false` and there is none)
export const OWN = 'waymark-records';
export function recordsKey({ make = true } = {}) {
  const file = path.join(HOME(), 'keys', 'records.key');
  if (fs.existsSync(file)) return file;
  if (!make) return null;
  const tmp = `${file}.${process.pid}`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (keygen(['-q', '-t', 'ed25519', '-N', '', '-C', OWN, '-f', tmp]).status !== 0) return null;
    try { fs.linkSync(tmp, file); } catch (e) { if (e.code === 'EEXIST') return file; fs.renameSync(tmp, file); } // another close made it in the same instant: that one stays
    fs.renameSync(`${tmp}.pub`, `${file}.pub`);
    const list = path.join(HOME(), 'ALLOWED_SIGNERS'), had = fs.existsSync(list) ? fs.readFileSync(list, 'utf8') : '';
    fs.appendFileSync(list, `${had && !had.endsWith('\n') ? '\n' : ''}${OWN} namespaces="${NS_ANCHOR}" ${fs.readFileSync(`${file}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`);
  } catch {} finally { for (const f of [tmp, `${tmp}.pub`]) try { fs.rmSync(f, { force: true }); } catch {} }
  return fs.existsSync(file) ? file : null;
}
export const home = (p) => (String(p).startsWith('~/') ? path.join(os.homedir(), String(p).slice(2)) : p);

// ---- signing ----
// With no terminal of its own to ask in: on macOS and Linux ssh-keygen opens the user's (/dev/tty) for the passphrase, whatever its stdin is.
const OWN_SESSION = process.platform === 'win32' ? {} : { detached: true };
// → { ok: true, sig } | { ok: false, state: 'nokey' | 'locked' | 'error', error }
// interactive: the user is at a terminal, so ssh-keygen may ask for the passphrase; the hook is never interactive.
export function signData(data, ns, keyFile, { interactive = false } = {}) {
  if (!keyFile) return { ok: false, state: 'nokey' };
  const file = home(keyFile);
  if (!fs.existsSync(file)) return { ok: false, state: 'error', error: `no key at ${keyFile}` };
  const args = ['-Y', 'sign', '-f', file, '-n', ns, ...(file.endsWith('.pub') ? ['-U'] : [])];
  const r = interactive
    ? keygen(args, { input: data, timeout: 120000, stdio: ['pipe', 'pipe', 'inherit'] })
    : keygen(args, { input: data, ...OWN_SESSION, env: { ...process.env, SSH_ASKPASS_REQUIRE: 'never', DISPLAY: '' } });
  if (r.status === 0 && String(r.stdout).includes('BEGIN SSH SIGNATURE')) return { ok: true, sig: r.stdout };
  const why = `${r.stderr || ''} ${r.error?.message || ''}`;
  return { ok: false, state: /passphrase|incorrect|decrypt|agent|communication/i.test(why) || r.error?.code === 'ETIMEDOUT' ? 'locked' : 'error', error: why.trim().slice(0, 200) };
}

// What an anchor's signature covers: the log, the kind, how many records, the last hash and when it was anchored.
export const anchorPayload = (a) => `waymark-anchor/v1\n${a.m}\n${a.kind || 'anchor'}\n${a.n}\n${a.hash}\n${a.at}\n`;

// The signature line of an anchor, or null with no key (signing is off, or ssh-keygen is not here): then nothing is written.
export function signatureLine(cwd, anchor, { keyFile = signingKey(cwd) || (signingOff() ? null : recordsKey()), interactive = false, late = false } = {}) {
  const r = signData(anchorPayload(anchor), NS_ANCHOR, keyFile, { interactive });
  if (r.state === 'nokey') return null;
  return { m: anchor.m, kind: 'sig', n: anchor.n, hash: anchor.hash, at: anchor.at, signedAt: Date.now(), ...(anchor.kind ? { of: anchor.kind } : {}), ...(late ? { late: true } : {}),
    ...(r.ok ? { state: 'signed', sig: r.sig } : { state: r.state === 'locked' ? 'locked' : 'error' }) };
}
// Signs one anchor already written and keeps the result next to it. → 'signed' | 'locked' | 'nokey' | 'error'
export function signAnchor(cwd, anchor, opts) {
  const line = signatureLine(cwd, anchor, opts);
  if (!line) return 'nokey';
  try { addAnchor(cwd, line); } catch {}
  return line.state;
}

// ---- trust ----
// The signers verify trusts: the release's ALLOWED_SIGNERS plus the user's own (~/.waymark/ALLOWED_SIGNERS), several keys each
// with ssh's own valid-after / valid-before; and the keys revoked in REVOKED_SIGNERS (release and user), one public key per line.
export function trust(skillDir = SKILL) {
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  const lines = (t) => t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !/^gpg\s/i.test(l));
  const allowed = [...lines(read(path.join(skillDir, 'ALLOWED_SIGNERS'))), ...lines(read(path.join(HOME(), 'ALLOWED_SIGNERS')))];
  const revokedText = [read(path.join(skillDir, 'REVOKED_SIGNERS')), read(path.join(HOME(), 'REVOKED_SIGNERS'))].join('\n');
  const revoked = new Set();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-trust-'));
  try {
    const f = path.join(tmp, 'revoked.pub');
    fs.writeFileSync(f, lines(revokedText).join('\n') + '\n');
    if (lines(revokedText).length) for (const l of String(keygen(['-lf', f]).stdout).split('\n')) { const fp = l.match(/SHA256:\S+/)?.[0]; if (fp) revoked.add(fp); }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return { allowed, revoked, principals: [...new Set(allowed.map((l) => l.split(/\s+/)[0]))] };
}
// ssh-keygen -Y verify takes an identity, not a pattern: a principal with a wildcard is checked with a name it matches (`*` → waymark), since
// the ssh-keygen of Git for Windows expands a bare `*` argument as a file glob and then finds no principal. A list takes its first pattern.
export const identityOf = (principal) => (String(principal).split(',').find((p) => p && !p.startsWith('!')) || '').replace(/\*/g, 'waymark').replace(/\?/g, 'w');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';

// The state of a signature over `data`: { state: 'signed' | 'revoked' | 'outside' | 'untrusted' | 'bad' | 'unchecked', by?, fingerprint? }.
// `at` is when it was signed: a key is valid or not as of that time. Without ssh-keygen nothing can be checked.
export function verifySignature(data, sigText, ns, { at = Date.now(), t = trust() } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-sig-'));
  try {
    const sigFile = path.join(tmp, 'x.sig'), allowedFile = path.join(tmp, 'allowed');
    fs.writeFileSync(sigFile, sigText);
    fs.writeFileSync(allowedFile, t.allowed.join('\n') + '\n');
    const ask = (who) => keygen(['-Y', 'verify', '-f', allowedFile, '-I', identityOf(who), '-n', ns, '-s', sigFile, `-Overify-time=${stamp(at)}`], { input: data });
    if (!t.revoked.size && t.principals.includes(OWN) && ask(OWN).status === 0) return { state: 'signed', by: OWN }; // this machine's, the usual one: one call
    const c = keygen(['-Y', 'check-novalidate', '-n', ns, '-s', sigFile], { input: data });
    if (c.error) return { state: 'unchecked' };
    if (c.status !== 0) return { state: 'bad' };
    const fingerprint = `${c.stdout}${c.stderr}`.match(/SHA256:\S+/)?.[0] || null;
    if (fingerprint && t.revoked.has(fingerprint)) return { state: 'revoked', fingerprint };
    let outside = false;
    for (const who of t.principals) {
      const v = ask(who);
      if (v.status === 0) return { state: 'signed', by: who, fingerprint };
      if (/expired|not yet valid/i.test(`${v.stderr}`)) outside = true;
    }
    return { state: outside ? 'outside' : 'untrusted', fingerprint };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---- the anchors of a log and their signatures ----
// One row per anchor of the log `m`, oldest first: { n, hash, at, kind?, state, by? } where state is signed | revoked | outside |
// untrusted | bad | locked | unsigned. The newest signature line of an anchor wins (a later `sign --pending` supersedes `locked`).
// `only`: the hash of one record, to ask ssh-keygen about its anchor alone. `last`: how many of the newest signatures are asked about; the older ones are
// `covered`: an anchor names the whole log up to it, and the chain says whether the older ones still fit.
export function anchorStates(cwd, m, t = trust(), only = null, last = Infinity) {
  const all = readAnchors(cwd).filter((a) => a.m === m && (!only || a.hash === only));
  const sigs = all.filter((a) => a.kind === 'sig');
  return all.filter((a) => a.kind !== 'sig').sort((a, b) => (a.at || 0) - (b.at || 0)).reverse().map((a) => {
    const mine = sigs.filter((s) => s.n === a.n && s.hash === a.hash).sort((x, y) => (x.signedAt || 0) - (y.signedAt || 0));
    const line = mine.filter((s) => s.state === 'signed').pop() || mine.pop();
    const row = { n: a.n, hash: a.hash, at: a.at, ...(a.kind ? { kind: a.kind } : {}) };
    if (!line) return { ...row, state: 'unsigned' };
    if (line.state !== 'signed') return { ...row, state: line.state === 'locked' ? 'locked' : 'unsigned' };
    if (last-- <= 0) return { ...row, state: 'covered' };
    const v = verifySignature(anchorPayload(a), line.sig, NS_ANCHOR, { at: line.signedAt || a.at, t });
    return { ...row, state: v.state === 'unchecked' ? 'unsigned' : v.state, ...(v.by ? { by: v.by } : {}), ...(line.late ? { late: true } : {}) };
  }).reverse();
}

// The anchors a locked key left, to sign now with the user at the terminal. → { signed, locked, error }
export function signPending(cwd, m, { keyFile = signingKey(cwd), interactive = true } = {}) {
  const out = { signed: 0, locked: 0, error: 0, todo: 0 };
  const rows = anchorStates(cwd, m).filter((r) => r.state === 'locked');
  out.todo = rows.length;
  const all = readAnchors(cwd).filter((a) => a.m === m && a.kind !== 'sig');
  for (const r of rows) {
    const a = all.find((x) => x.n === r.n && x.hash === r.hash && x.at === r.at);
    if (!a) continue;
    const s = signAnchor(cwd, a, { keyFile, interactive, late: true });
    out[s === 'signed' ? 'signed' : s === 'locked' ? 'locked' : 'error']++;
    if (s !== 'signed') break; // a wrong passphrase once is enough: do not ask the same thing again
  }
  return out;
}

// ---- a file and its .sig (the attestation) ----
export function signFile(file, ns, keyFile = signingKey(path.dirname(file)), opts = {}) {
  const r = signData(fs.readFileSync(file), ns, keyFile, opts);
  if (r.ok) fs.writeFileSync(`${file}.sig`, r.sig);
  return r.ok ? { state: 'signed', file: `${file}.sig` } : { state: r.state, error: r.error };
}
export function fileSignature(file, ns, t = trust()) {
  if (!fs.existsSync(`${file}.sig`)) return { state: 'unsigned' };
  return verifySignature(fs.readFileSync(file), fs.readFileSync(`${file}.sig`, 'utf8'), ns, { at: fs.statSync(`${file}.sig`).mtimeMs, t });
}

// The words verify and the CLI use for each state.
export const SAYS = { covered: () => 'signed, under a newer signature', signed: (r) => `signed by ${r.by === OWN ? 'this machine' : r.by}${r.late ? ' (signed later)' : ''}`, revoked: () => 'signed, key revoked', outside: () => 'signed outside its validity', untrusted: () => 'signed, key not trusted', bad: () => 'BAD signature', locked: () => 'unsigned (key locked)', unsigned: () => 'unsigned', unchecked: () => 'unchecked (ssh-keygen is not available here)' };
export const say = (r) => SAYS[r.state](r);

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const key = signingKey(process.cwd()), own = !key && !signingOff();
  if (process.argv.includes('--pending')) {
    const { projectHome, logId, logFile } = await import('./provenance.mjs');
    const cwd = process.cwd(), m = logId(logFile(cwd));
    const todo = anchorStates(cwd, m).filter((r) => r.state === 'locked').length;
    if (!key) { console.log('sign: no signing key (WAYMARK_SIGNING_KEY, a `Signing key: <path>` line in ~/.waymark/preferences.md, or git user.signingkey with gpg.format ssh)'); process.exitCode = 1; }
    else if (!todo) console.log('sign: nothing pending (no anchor was left by a locked key)');
    else { const r = signPending(projectHome(cwd).root, m, { keyFile: key }); console.log(`sign: ${r.signed} of ${r.todo} signed${r.locked ? ` · the key is still locked (wrong passphrase?)` : ''}${r.error ? ` · ${r.error} failed` : ''}`); process.exitCode = r.signed === r.todo ? 0 : 1; }
  } else {
    const probe = key ? signData('waymark-probe', NS_ANCHOR, key) : { state: 'nokey' };
    console.log(own ? `sign: your tasks are signed with the key of this machine (${recordsKey({ make: false }) || 'made when the next one closes'}). To sign them as you: WAYMARK_SIGNING_KEY, a \`Signing key: <path>\` line in ~/.waymark/preferences.md, or git user.signingkey with gpg.format ssh; \`Signing key: none\` turns it off`
      : !key ? 'sign: signing is turned off (WAYMARK_SIGNING_KEY is empty, or `Signing key: none` in ~/.waymark/preferences.md)'
      : probe.ok ? `sign: ready: ${key} signs without asking` : `sign: ${probe.state === 'locked' ? 'the key is locked (a passphrase): tasks are recorded as locked; run `sign --pending` from your terminal' : `cannot sign (${probe.error || probe.state})`}`);
  }
}
