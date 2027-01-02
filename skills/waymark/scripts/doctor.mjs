// Waymark · doctor: the state of the install and of this project, written for the person at the terminal (docs/adr/0085). `check` says the same things to the agent,
// with what to offer and how; here each one is a plain line and its command. Read-only. --full adds the agent's text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemLine } from './lib/system.mjs';
import { thumbnailOn } from './thumbnail.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SKILLS = path.resolve(HERE, '..', '..');
const spanish = (env = process.env) => /^es/i.test(env.WAYMARK_LANG || env.LC_ALL || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale);

// [what a line of `check` starts with, whether it is a problem (else advice), Spanish, English, the command]. The first that matches; m: its groups.
const KINDS = [
  [/^update: Waymark (\S+) → (\d+\.\d+\.\d+(?:-[\w.]+)?)\.?(?:\s|$)/, true, (m) => `Hay una versión nueva: ${m[2]} (tienes la ${m[1]})`, (m) => `A new version is out: ${m[2]} (you have ${m[1]})`, 'waymark update'],
  [/^hooks: not answering: ([^—]+?) —/, true, (m) => `Hooks que no responden: ${m[1]}. Ahí las tareas no se registran`, (m) => `Hooks that do not answer: ${m[1]}. Tasks there are not recorded`, 'waymark install'],
  [/^hooks: (\d+) errors?/, true, (m) => `Los hooks fallaron ${m[1]} vez/veces en 7 días (detalle con --full)`, (m) => `The hooks failed ${m[1]} time(s) in 7 days (--full shows it)`, ''],
  [/^hooks slower than their cap[^:]*: ([^.]+?(?:\.\d[^.]*?)*)\. Tell/, false, (m) => `Hooks más lentos que su límite: ${m[1]}`, (m) => `Hooks slower than their cap: ${m[1]}`, ''],
  [/^hooks: (.+?) on this machine without/, true, (m) => `Agentes sin los hooks de Waymark: ${m[1].replace(/ \(--agent \w+\)/g, '')}`, (m) => `Agents without Waymark's hooks: ${m[1].replace(/ \(--agent \w+\)/g, '')}`, 'waymark install'],
  [/^connect: /, false, () => 'Hay agentes sin conectar a la memoria del proyecto', () => 'Some agents are not connected to the project memory', 'waymark connect'],
  [/^agents: (.+?) on this machine/, false, (m) => `Agentes que Waymark aún no sabe usar: ${m[1].replace(/ \([^)]*\)/g, '')}`, (m) => `Agents Waymark cannot use yet: ${m[1].replace(/ \([^)]*\)/g, '')}`, ''],
  [/^skills: /, false, () => 'La lista de skills cambió desde la última sincronización', () => 'The list of skills changed since the last sync', 'waymark sync'],
  [/^skill-fit: (\d+)/, false, (m) => `${m[1]} skills o plugins sin uso en 30 días ocupan contexto en cada sesión`, (m) => `${m[1]} skills or plugins unused in 30 days take context in every session`, 'waymark skill-fit'],
  [/^mcp-fit: /, false, () => 'Hay servidores MCP que este proyecto no usa', () => 'Some MCP servers are not used by this project', 'waymark mcp-fit'],
  [/^engram: not installed/, false, () => 'engram no está instalado: lo aprendido no se comparte entre agentes', () => 'engram is not installed: what is learned is not shared between agents', ''],
  [/^engram: /, false, () => 'engram no es la versión probada con Waymark (detalle con --full)', () => 'engram is not the version tested with Waymark (--full shows it)', ''],
  [/^open: (.+?) in Work in progress/, false, (m) => `Tareas abiertas: ${m[1]}. Ciérralas si ya funcionan`, (m) => `Open tasks: ${m[1]}. Close them if they work`, (m) => `waymark done ${m[1].split(/,\s*/).map((x) => `"${x}"`).join(' ')}`],
  [/^rule: (.+?) → |^rule: (.+?) in this/, false, (m) => `Un paso falla seguido: ${m[1] || m[2]}. Tu agente puede guardar la lección`, (m) => `A step keeps failing: ${m[1] || m[2]}. Your agent can keep the lesson`, 'waymark incidents'],
  [/^preference: ("[^"]*")/, false, (m) => `Corregiste esto más de una vez: ${m[1]}. Tu agente puede guardarlo como preferencia`, (m) => `You corrected this more than once: ${m[1]}. Your agent can keep it as a preference`, ''],
  [/^procedure: /, false, () => 'Repites un procedimiento que podría ser una skill del proyecto', () => 'A procedure you repeat could be a project skill', ''],
  [/^gates: (\d+)/, true, (m) => `${m[1]} comando(s) de verificación de la memoria no pueden ser correctos`, (m) => `${m[1]} gate command(s) in the memory cannot be right`, 'waymark gates'],
  [/^package manager: this repo uses (\w+)/, true, (m) => `La memoria nombra otro gestor de paquetes; el proyecto usa ${m[1]}`, (m) => `The memory names another package manager; the project uses ${m[1]}`, ''],
  [/^repo: /, false, () => 'Waymark dejó líneas en el .gitignore del proyecto; pueden vivir solo en tu copia', () => 'Waymark left lines in the project\'s .gitignore; they can live in your clone only', 'waymark localize'],
  [/^notes: (\d+)?.*not pushed to origin/, false, () => 'Hay registros de tareas sin subir al remoto', () => 'Some task records are not on the remote', 'waymark notes push'],
  [/^notes: fetches from/, false, () => 'Este clon no trae los registros de tareas de otras máquinas', () => 'This clone does not fetch the task records of other machines', 'waymark notes setup'],
  [/^notes: /, false, () => 'El repositorio permite squash o rebase, que separan los registros de sus commits', () => 'The repository allows squash or rebase, which part the records from their commits', ''],
  [/^git: core\.longpaths/, false, () => 'Windows puede fallar con rutas largas en este repositorio', () => 'Windows can fail on long paths in this repository', 'git config core.longpaths true'],
  [/^copies: (\d+)/, false, (m) => `${m[1]} copia(s) temporal(es) quedaron en el disco`, (m) => `${m[1]} temporary copies were left on the disk`, 'waymark copy --clean'],
  [/^eyes: ego is installed but/, false, () => 'ego está instalado pero no en el PATH', () => 'ego is installed but not on the PATH', ''],
  [/^eyes: (\d+)/, false, (m) => `${m[1]} carpeta(s) de capturas; se borran solas a los 7 días`, (m) => `${m[1]} capture folder(s); they go by themselves after 7 days`, ''],
  [/^session: .*~(\d+)k/, false, (m) => `La última sesión aquí tiene ~${m[1]}k tokens: conviene abrir una nueva`, (m) => `The latest session here holds ~${m[1]}k tokens: better open a new one`, ''],
];
// → { problem, text, command } for one line of `check`; a kind with no line here keeps its first sentence, so nothing is hidden.
export function plain(item, es = spanish()) {
  for (const [re, problem, inSpanish, inEnglish, command] of KINDS) {
    const m = String(item).match(re);
    if (m) return { problem, text: (es ? inSpanish : inEnglish)(m), command: typeof command === 'function' ? command(m) : command };
  }
  return { problem: false, text: String(item).split(/\.\s/)[0].slice(0, 200), command: '' };
}

// `check`: waymark.mjs's own, handed by it (importing it back from here would wait for itself).
// → the exit code: 1 when the install itself is broken, 0 otherwise (advice breaks nothing).
export async function doctor({ cwd = process.cwd(), full = false, say = console.log, es = spanish(), check, skills = SKILLS } = {}) {
  const t = (a, b) => (es ? a : b), M = await import('./manifest.mjs');
  const version = (() => { try { return fs.readFileSync(path.join(skills, 'waymark', 'VERSION'), 'utf8').trim(); } catch { return '?'; } })();
  say(`Waymark ${version}`);
  let r;
  try { r = M.checkManifest(skills); } catch { say(`✘ ${t('La instalación está incompleta: falta su manifest', 'The install is incomplete: its manifest is missing')}\n    → waymark install`); return 1; }
  const missing = [...r.changed, ...r.missing], sig = M.manifestSignature(path.join(skills, 'waymark', 'MANIFEST.json')).state;
  say(missing.length ? `✘ ${t(`${missing.length} archivo(s) no coinciden con la versión publicada: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? '…' : ''}`, `${missing.length} file(s) differ from the published version: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? '…' : ''}`)}\n    → waymark install`
    : `✔ ${t(`Archivos: ${r.checked} completos`, `Files: ${r.checked} complete`)}`);
  say(sig === 'signed' ? `✔ ${t('Firma válida', 'Signature valid')}` : sig === 'unchecked' ? `• ${t('Firma sin comprobar: falta ssh-keygen en este equipo', 'Signature not checked: ssh-keygen is missing here')}` : `✘ ${t('La firma no es válida', 'The signature is not valid')} (${sig})\n    → waymark install`);
  const system = systemLine(es, { thumbnail: thumbnailOn() });
  say(`• ${system.line}`);
  say(t('  Revisando los hooks, tus agentes y este proyecto…', '  Looking at the hooks, your agents and this project…'));
  const items = await check(cwd), lines = items.map((i) => plain(i, es));
  const show = (l) => `${l.text}${l.command ? `\n    → ${l.command}` : ''}`;
  for (const l of lines.filter((x) => x.problem)) say(`✘ ${show(l)}`);
  if (!lines.some((l) => l.problem)) say(`✔ ${t('Hooks y agentes responden', 'Hooks and agents answer')}`);
  const advice = [...(system.advice ? [system.advice] : []), ...lines.filter((l) => !l.problem)];
  if (advice.length) say(`\n${t('Recomendaciones (nada urgente):', 'Advice (nothing urgent):')}\n${advice.map((l) => `• ${show(l)}`).join('\n')}`);
  if (full && items.length) say(`\n${t('Detalle, como lo lee tu agente:', 'Detail, as your agent reads it:')}\n${items.map((i) => `- ${i}`).join('\n')}`);
  const broken = missing.length > 0 || !/^(?:signed|unchecked)$/.test(sig) || lines.some((l) => l.problem && /^hooks/.test(items[lines.indexOf(l)]));
  say(`\n${broken ? t('Hay algo que arreglar: sigue las flechas (→).', 'Something needs fixing: follow the arrows (→).') : t('Waymark está bien.', 'Waymark is fine.')} ${t('Esto solo revisa: no cambió nada.', 'This only looks: nothing was changed.')}`);
  return broken ? 1 : 0;
}
