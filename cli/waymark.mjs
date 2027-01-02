#!/usr/bin/env node
// Waymark · the command line (docs/adr/0082): `waymark install | update | reinstall | doctor | uninstall`, and every command of the installed skills (`waymark tasks`,
// `waymark check`…), passed on as it is. No dependencies, no network except the version lookup of `update`.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NAME = '@liriraid/waymark', PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version;
const es = /^es/i.test(process.env.WAYMARK_LANG || process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale);
const t = (a, b) => (es ? a : b);
const HELP = t(`Waymark ${VERSION} · la cadena de suministro del trabajo de tu agente

  waymark install      deja este comando global y configura todos los agentes de tu usuario
  waymark update       baja la última versión, limpia la que tienes y deja la nueva en todo, comando global incluido
  waymark reinstall    limpia lo que Waymark escribió y lo deja de nuevo, sin que tengas que devolver nada
  waymark doctor       comprueba la instalación: archivos, firma, hooks y versión
  waymark uninstall    quita hooks, reglas y skills; tu memoria (~/.waymark) se queda
  waymark version      la versión de este programa y la instalada

Opciones de install y update:
  --agents a,b   solo esos agentes (claude, codex, opencode, gemini, cursor…)
  --no-global    no instala el comando global
  --dry-run      muestra el plan y no escribe nada
  --yes          no pregunta

Los demás comandos van a la instalación: waymark resume (¿por dónde voy?), tasks, check, cost, verify…`, `Waymark ${VERSION} · the supply chain of your agent's work

  waymark install      leaves this command global and configures every agent of your user
  waymark update       gets the latest version, cleans the one you have and leaves the new one everywhere, the global command included
  waymark reinstall    cleans what Waymark wrote and leaves it anew, with nothing for you to put back
  waymark doctor       checks the install: files, signature, hooks and version
  waymark uninstall    removes hooks, rules and skills; your memory (~/.waymark) stays
  waymark version      the version of this program and the installed one

Options of install and update:
  --agents a,b   only those agents (claude, codex, opencode, gemini, cursor…)
  --no-global    does not install the global command
  --dry-run      shows the plan and writes nothing
  --yes          asks nothing

Any other command goes to the install: waymark resume (where was I?), tasks, check, cost, evaluate, verify…`);

const say = (s = '') => console.log(s), fail = (s) => { console.error(s); return 1; };
const flag = (args, n) => args.includes(n);
const option = (args, n) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null; };
async function confirm(question, args) {
  if (flag(args, '--yes') || flag(args, '-y')) return true;
  if (!process.stdin.isTTY) { say(t('No hay terminal para preguntar: no se escribió nada. Repite con --yes.', 'No terminal to ask in: nothing was written. Run it again with --yes.')); return false; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return /^\s*(s|si|sí|y|yes)\s*$/i.test(await rl.question(`${question} ${t('(s/N)', '(y/N)')} `)); } finally { rl.close(); }
}

async function install(args, { clean = false } = {}) {
  const S = await import('./setup.mjs');
  const checked = await S.verifySource();
  if (!checked.ok) return fail(`${t('Este paquete no coincide con su manifest firmado: no se instala.', 'This package does not match its signed manifest: it is not installed.')}\n${checked.out}`);
  if (checked.unchecked) say(t('Aviso: sin ssh-keygen en este equipo no se pudo comprobar la firma; los archivos sí coinciden con el manifest.', 'Note: with no ssh-keygen on this machine the signature could not be checked; the files do match the manifest.'));
  const pick = option(args, '--agents')?.split(',').map((a) => a.trim()).filter(Boolean) || null;
  const p = await S.plan({ pick });
  if (p.unknown.length) return fail(t(`No encuentro: ${p.unknown.join(', ')}. En este equipo hay: ${p.found.map((a) => a.key).join(', ') || 'ninguno'}.`, `Not found: ${p.unknown.join(', ')}. On this machine: ${p.found.map((a) => a.key).join(', ') || 'none'}.`));
  if (p.blocked === 'framework') return fail(t(`Otro framework ya gobierna tus agentes (${p.frameworks.join(', ')}). Pide a tu agente que instale Waymark con INSTALL.md §1.1: ahí eliges quién manda.`, `Another framework already governs your agents (${p.frameworks.join(', ')}). Ask your agent to install Waymark with INSTALL.md §1.1, where you choose who leads.`));
  if (p.blocked === 'agents') return fail(t('No encontré ningún agente compatible en este usuario.', 'No supported agent was found for this user.'));
  say(p.from ? `Waymark ${p.from} → ${p.to}` : `Waymark ${p.to}`);
  say(t(`  Skills: ${p.skills.length} en ${S.installedSkills()}`, `  Skills: ${p.skills.length} in ${S.installedSkills()}`));
  say(t(`  Hooks y reglas: ${p.agents.map((a) => a.name).join(', ')}`, `  Hooks and rules: ${p.agents.map((a) => a.name).join(', ')}`));
  const from = S.origin(), command = from.once && !flag(args, '--no-global') ? S.globalCommand(from.manager, VERSION) : '';
  if (command) say(t(`  Comando global: ${command}`, `  Global command: ${command}`));
  if (p.from && p.from !== p.to) say(t('  Se limpia lo que dejó la versión anterior.', '  What the previous version left is cleaned.'));
  say(t('  Antes se guarda una copia; tu memoria, tus sesiones y tus MCP no se tocan.', '  A backup is made first; your memory, sessions and MCP servers are not touched.'));
  if (flag(args, '--dry-run')) { say(t('Solo el plan: no se escribió nada.', 'Plan only: nothing was written.')); return 0; }
  if (!await confirm(t('¿Lo instalo?', 'Install it?'), args)) return 1;
  const told = { say: (step, ok) => say(`  ${ok ? '✔' : '✘'} ${step}`) }, r = await S.install(p, { ...told, pick, clean });
  for (const f of r.failed) say(`\n✘ ${f.step}\n${f.out.split('\n').slice(-6).join('\n')}`);
  say(t(`Copia de seguridad: ${r.backup}`, `Backup: ${r.backup}`));
  if (!r.ok) return fail(t('Quedó incompleto: lo de arriba falló.', 'Incomplete: the steps above failed.'));
  if (command) { // last: the agents are configured even where the package manager cannot write its global folder
    const g = spawnSync(command, { shell: true, encoding: 'utf8', timeout: 180000 });
    say(g.status === 0 ? t('  ✔ comando global: waymark', '  ✔ global command: waymark') : t(`  ⚠ No se pudo dejar el comando global; tus agentes sí quedaron configurados. Ejecuta: ${command}\n${String(g.stderr || g.stdout || '').trim().split('\n').slice(-3).join('\n')}`, `  ⚠ The global command could not be installed; your agents are configured. Run: ${command}\n${String(g.stderr || g.stdout || '').trim().split('\n').slice(-3).join('\n')}`));
  }
  say(t('Listo. Abre sesiones nuevas en tus agentes.', 'Done. Open new sessions in your agents.') + (p.agents.some((a) => a.key === 'codex') ? t(' En Codex, abre /hooks y confía en los de Waymark.', ' In Codex, open /hooks and trust Waymark\'s.') : ''));
  return 0;
}

const newer = async (a, b) => (await import('../skills/waymark/scripts/lib/version.mjs')).newer(a, b);
const Latest = () => import('../skills/waymark/scripts/lib/latest.mjs');
const published = async () => (await Latest()).fetchLatest({ timeout: 8000 });
// What a terminal says after any command while the install is behind: from the version kept by the hooks, with no wait for the network, on stderr so that the
// output of a command stays what it was.
async function remind() {
  try {
    const L = await Latest(), S = await import('./setup.mjs'), have = S.versionOf(S.installedSkills()), latest = L.readLatest()?.latest;
    if (!process.env.WAYMARK_NO_REFRESH && L.refreshDue()) L.startRefresh();
    if (have && latest && await newer(latest, have)) console.error(t(`\nWaymark ${latest} está disponible (tienes la ${have}): waymark update`, `\nWaymark ${latest} is available (you have ${have}): waymark update`));
  } catch {}
}
async function update(args) {
  const latest = await published();
  if (!latest) return fail(t('No pude leer la última versión en npm. Revisa la red y repite.', 'Could not read the latest version on npm. Check the network and try again.'));
  if (await newer(latest, VERSION)) { // this copy is older than what is published: the new one installs itself
    say(`${NAME} ${VERSION} → ${latest}`);
    const S = await import('./setup.mjs'), r = spawnSync(`${S.onceCommand(S.origin().manager, latest)} install ${args.filter((a) => /^[\w,.-]+$/.test(a)).join(' ')}`, { stdio: 'inherit', shell: true });
    return r.status ?? 1;
  }
  const S = await import('./setup.mjs'), have = S.versionOf(S.installedSkills());
  if (have && !await newer(VERSION, have)) { say(t(`Ya tienes la última: ${have}.`, `You have the latest: ${have}.`)); return 0; }
  return install(args);
}

async function reinstall(args) {
  const S = await import('./setup.mjs'), have = S.versionOf(S.installedSkills());
  if (have && await newer(have, VERSION)) return fail(t(`Este programa es la ${VERSION} y tienes instalada la ${have}: ejecuta antes waymark update.`, `This program is ${VERSION} and ${have} is installed: run waymark update first.`));
  return install(args, { clean: !!have });
}

async function installed(args) { // a command of the installed skills
  const S = await import('./setup.mjs'), script = path.join(S.installedSkills(), 'waymark', 'scripts', 'waymark.mjs');
  if (!fs.existsSync(script)) return fail(t('Waymark no está instalado. Ejecuta: waymark install', 'Waymark is not installed. Run: waymark install'));
  return spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' }).status ?? 1;
}

async function uninstall(args) {
  const S = await import('./setup.mjs');
  if (!S.versionOf(S.installedSkills())) return fail(t('Waymark no está instalado.', 'Waymark is not installed.'));
  say(t('Se quitan los hooks, las reglas y las skills de Waymark (con copia antes). Tu memoria en ~/.waymark se queda.', 'Waymark\'s hooks, rules and skills are removed (backup first). Your memory in ~/.waymark stays.'));
  if (flag(args, '--dry-run')) return 0;
  if (!await confirm(t('¿Lo quito?', 'Remove it?'), args)) return 1;
  const r = S.remove();
  if (!r.ok) return fail(r.out);
  say(t(`Listo: ${r.skills} skills quitadas. Copia: ${r.backup}`, `Done: ${r.skills} skills removed. Backup: ${r.backup}`));
  return 0;
}

async function main([cmd, ...args]) {
  if (!cmd && process.stdin.isTTY) { const S = await import('./setup.mjs'); if (!S.versionOf(S.installedSkills())) return install([]); } // the command alone, with nothing installed yet: what is missing is the install, which asks first
  if (!cmd || /^(-h|--help|help)$/.test(cmd)) { say(HELP); return 0; }
  if (/^(-v|--version|version)$/.test(cmd)) { const S = await import('./setup.mjs'); say(`${NAME} ${VERSION} · ${t('instalada', 'installed')}: ${S.versionOf(S.installedSkills()) || t('ninguna', 'none')}`); return 0; }
  if (cmd === 'install') return install(args);
  if (cmd === 'update') return update(args);
  if (cmd === 'reinstall') return reinstall(args);
  if (cmd === 'uninstall') return uninstall(args);
  if (cmd === 'doctor') { // skills older than this program have no doctor of their own
    const S = await import('./setup.mjs'), skills = S.installedSkills();
    if (S.versionOf(skills) && !fs.existsSync(path.join(skills, 'waymark', 'scripts', 'doctor.mjs'))) { const a = await installed(['verify', '--install']), b = await installed(['check']); return a || b; }
  }
  return installed([cmd, ...args]);
}
const argv = process.argv.slice(2);
process.exitCode = await main(argv);
if (!/^(?:install|update|reinstall|uninstall)$/.test(argv[0] || '')) await remind();
