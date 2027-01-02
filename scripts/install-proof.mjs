#!/usr/bin/env node
// Waymark 2.0.25 · point 27 (docs/adr/0117): a new install on this system, as a user gets it: the package packed, installed in a folder of its own and run on an empty home with
// two agents. Then a hook is started the way the agent starts it, a task's first messages go through it, and the uninstall leaves the user's rules. It touches nothing of this machine.
// Only a release is signed, so the packed copy is signed here with a key made for this run: the signature is made and checked with the ssh-keygen of each system.
//   node scripts/install-proof.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), win = process.platform === 'win32';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-install-')), home = path.join(base, 'home of ana'), pkg = path.join(base, 'pkg'), project = path.join(home, 'shop'); // a name with spaces, as people have
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(WAYMARK_|CLAUDE|CODEX_|XDG_|npm_)/i.test(k)));
Object.assign(env, { HOME: home, USERPROFILE: home, WAYMARK_NO_REFRESH: '1', WAYMARK_ENGRAM: '', WAYMARK_LANG: 'en' });
const read = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8'); } catch { return ''; } };
function must(ok, what, detail = '') {
  console.log(`${ok ? '✔' : '✘'} ${what}`);
  if (!ok) throw new Error(`${what}\n${String(detail).trim().split('\n').slice(-25).join('\n')}`);
}
function run(what, program, args, o = {}) {
  const r = spawnSync(program, args, { encoding: 'utf8', timeout: 240000, env, cwd: base, ...o }), out = `${r.stdout || ''}${r.stderr || ''}${r.error?.message || ''}`;
  must(r.status === 0, what, out);
  return r.stdout || out;
}
const npm = (what, args, o) => run(what, `npm ${args.map((a) => `"${a}"`).join(' ')}`, [], { shell: true, ...o }); // npm is a .cmd on Windows

try {
  for (const d of [path.join(home, '.claude'), path.join(home, '.codex'), pkg, project]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), '# My rules\n'); fs.writeFileSync(path.join(home, '.codex', 'config.toml'), '');
  npm('the package packs', ['pack', '--pack-destination', pkg], { cwd: ROOT, env: { ...env, HOME: process.env.HOME || '', USERPROFILE: process.env.USERPROFILE || '' } });
  npm('the package installs from its tarball', ['install', '--prefix', pkg, '--no-audit', '--no-fund', path.join(pkg, fs.readdirSync(pkg).find((f) => f.endsWith('.tgz')))]);
  const own = path.join(pkg, 'node_modules', '@liriraid', 'waymark'), core = path.join(own, 'skills', 'waymark'), key = path.join(base, 'key');
  run('ssh-keygen makes a key', 'ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'proof', '-f', key]);
  fs.writeFileSync(path.join(core, 'ALLOWED_SIGNERS'), `proof namespaces="waymark" ${read(`${key}.pub`).split(' ').slice(0, 2).join(' ')}\n`);
  run('the manifest is written', process.execPath, [path.join(core, 'scripts', 'manifest.mjs'), '--write']);
  run('and signed', process.execPath, [path.join(core, 'scripts', 'manifest.mjs'), '--sign', key]);

  const waymark = (what, ...a) => run(what, `"${path.join(pkg, 'node_modules', '.bin', win ? 'waymark.cmd' : 'waymark')}" ${a.join(' ')}`, [], { shell: true });
  waymark('waymark install', 'install', '--yes', '--no-global');
  const skills = path.join(home, '.agents', 'skills'), settings = read(home, '.claude', 'settings.json');
  must(fs.existsSync(path.join(skills, 'waymark', 'SKILL.md')) && fs.existsSync(path.join(home, '.claude', 'skills', 'waymark', 'SKILL.md')), 'the skills are there, and Claude Code sees them');
  must(/waymark:begin[\s\S]*# My rules/.test(read(home, '.claude', 'CLAUDE.md')) && /waymark:begin/.test(read(home, '.codex', 'AGENTS.md')), 'the rules are written, and the user\'s stay');
  const doctor = waymark('waymark doctor finds nothing broken', 'doctor'); must(/Signature valid/.test(doctor) && !/✘/.test(doctor), 'its files and its signature are right', doctor);

  run('a project', 'git', ['init', '-q'], { cwd: project }); fs.writeFileSync(path.join(project, 'package.json'), '{ "name": "shop", "scripts": { "test": "node --test" } }\n');
  const hooks = JSON.parse(settings).hooks, hook = (event, more) => run(`the hook of ${event}, as the agent starts it`, hooks[event][0].hooks[0].command, [], { shell: true, cwd: project, input: JSON.stringify({ session_id: 'proof', cwd: project, hook_event_name: event, ...more }) });
  must(/Waymark/.test(hook('SessionStart', { source: 'startup' })), 'a session starts with its card'); must(/Waymark/.test(hook('UserPromptSubmit', { prompt: 'arregla el total del carrito' })), 'a request gets its routine');
  waymark('waymark uninstall', 'uninstall', '--yes');
  must(!/hook-run/.test(read(home, '.claude', 'settings.json')) && read(home, '.claude', 'CLAUDE.md').trim() === '# My rules' && !fs.existsSync(path.join(skills, 'waymark')), 'nothing of it is left but the user\'s own');
  console.log(`install-proof: clean on ${process.platform} ${process.arch}, Node ${process.versions.node}`);
} catch (e) { console.error(`install-proof: FAILED\n${e.message}`); process.exitCode = 1; } finally { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
