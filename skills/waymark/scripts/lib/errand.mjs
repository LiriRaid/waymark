// Waymark · the errand (docs/adr/0110): the user says they will not be there and that the work goes on. Read by its two senses, never by a fixed phrase; what the words
// do not make plain is left to the agent, which starts one with `W errand on`. Kept by session in ~/.waymark/.errands.json until the user writes again.
// Waymark directs nobody: it says how to go on alone, sets aside what cannot be undone, and keeps what was decided.
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome } from './paths.mjs';
import { readJson, writeJson } from './fs.mjs';
import { orderFile } from './order.mjs';
import { shellRuns } from '../runs.mjs';

const W = (s, f = 'iu') => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${s})(?![\p{L}\p{N}])`, f);
// The user's own words: not code, what they pasted, what they quote, nor what they say about the phrase itself ("cuando te diga que voy a salir").
const own = (t) => String(t || '').replace(/```[\s\S]*?(?:```|$)/g, '\n').replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, '\n').replace(/"[^"\n]*"|«[^»]*»|“[^”]*”/g, ' ')
  .replace(/(?:cuando|si|que|como|donde)\s+(?:yo\s+)?(?:te\s+|le\s+)?(?:diga|digo|dice|dijera|dije|escriba|ponga)(?!\p{L})[^.\n]*/giu, ' ');
const PLACE = String.raw`(?:un\s+(?:rato|momento)|(?:unas?\s+|\d+\s+)?(?:horas?|minutos?)|(?:de|por|al?|con|la|el|mi|una?|hoy|ya|ahorita|ahora|fuera|afuera|casa|comer|almorzar|cenar|dormir|trabajar|comprar|caminar)(?!\p{L}))`;
const AWAY = W([
  String.raw`(?:me\s+)?(?:voy|ir[eé]|vamos)\s+a\s+(?:dormir|acostarme|descansar|ba[ñn]arme|duchar(?:me)?|salir(?=\s*(?:$|[.,;:!]|y\s(?!no\s))|\s+(?!de\s+(?:la|el|una?)\s)${PLACE})|comer|cenar|almorzar|desayunar|estar\s+(?:fuera|afuera|ocupad[oa]|en\s+(?:una\s+)?reuni[oó]n)|una\s+(?:reuni[oó]n|cita|junta)|entrar\s+a\s+(?:una\s+)?reuni[oó]n)`,
  String.raw`me\s+voy(?=\s*(?:$|[.,;:!]|y\s|ya\b|un\s+rato|por\s+\S+\s+(?:horas?|minutos?)|a\s+(?:la\s+cama|casa|mi\s+casa|dormir|la\s+calle)))|me\s+(?:acuesto|duermo|ausento)`,
  String.raw`(?:entro|estoy|estar[eé])\s+(?:a|en)\s+(?:una\s+|la\s+)?(?:reuni[oó]n|junta|clase|cita)|salgo\s+(?:a|un|por|de)\s+(?:comer|cenar|almorzar|rato|\S+\s+(?:horas?|minutos?)|casa|viaje|la\s+calle)`,
  String.raw`no\s+(?:voy\s+a\s+estar|estar[eé])(?=\s*(?:$|[.,;:!]|y\s)|\s+(?:en|por|hasta|disponible|aqu[ií]|delante))|mientras\s+(?:duermo|como|salgo|me\s+ba[ñn]o|no\s+estoy|ceno|estoy\s+fuera)`,
  String.raw`(?:vuelvo|regreso)\s+(?:en\s+(?:\d+|un[ao]?s?\s|media|dos|tres|cuatro|cinco)|a\s+las?\s+\d+|ma[ñn]ana|m[aá]s\s+tarde)|cuando\s+(?:vuelva|regrese|despierte|me\s+levante|me\s+despierte)(?=\s*(?:$|[.,;:!])|\s+(?:lo|la|los|quiero|reviso|veo|te))`,
  String.raw`(?:ma[ñn]ana|m[aá]s\s+tarde|en\s+la\s+(?:noche|ma[ñn]ana|tarde))\s+(?:temprano\s+)?(?:lo|la|los)\s+(?:reviso|veo|miro|checo)|(?:lo\s+|la\s+)?(?:reviso|veo|miro)\s+(?:ma[ñn]ana|cuando\s+(?:vuelva|regrese|despierte))`,
  String.raw`te\s+dejo\s+(?:trabajando|solo|sola|a\s+cargo|haci[eé]ndolo|con\s+(?:eso|esto|todo))|(?:i'?m|i\s+am)\s+(?:going\s+(?:to\s+(?:sleep|bed|lunch|a\s+meeting)|out)|off\s+to|heading\s+out|leaving)|(?:i'?ll|i\s+will)\s+(?:be\s+(?:away|out|back|asleep)|check\s+(?:it\s+)?(?:tomorrow|later))|while\s+i(?:'?m|\s+am)?\s+(?:away|sleep|out|asleep)|(?:back|brb)\s+(?:in|at)\s+\d`,
].join('|'));
const GO = W(String.raw`contin[uú]a(?:l[oa])?|segu?[ií](?:r|le|me)?|sigue(?:le)?|termin(?:a|á|alo|ala|en|ar|es)|acab(?:a|alo|ala|ar)|complet(?:a|alo|ar)|trabaj(?:a|á|as|es|ando|ar)|avanz(?:a|á|ar|ando)|haz(?:lo|la)?|hac[eé](?:lo|la)?|haciendo(?:lo|la)?|ha(?:s|z)me|enc[aá]rgate|a\s+cargo|d[eé]ja(?:lo|me)?\s+(?:listo|lista|hecho|hecha|terminad[oa]|todo)|resuelve(?:lo)?|arregla(?:lo)?|agrega|a[ñn]ade|crea|implementa|construye|corrige|migra|reorganiza|(?:lo|la|los)\s+(?:reviso|veo|miro)|reviso|te\s+dejo\s+(?:trabajando|solo|sola|haci[eé]ndolo|con)|keep\s+(?:going|working)|carry\s+on|go\s+on|continue|finish|work\s+on|do\s+it|add|fix|build|check\s+it`);
const HOLD = W(String.raw`(?:no|a[uú]n\s+no|todav[ií]a\s+no|ni|nunca)\s+(?:(?:lo|la|me|te|le)\s+)*(?:empieces|empec[eé]s|empezar|sigas|contin[uú]es|hagas\s+(?:nada|eso|esto|m[aá]s)|toques\s+nada|arranques|trabajes|avances|inicies)|para(?:l[oa])?\s+(?:aqu[ií]|ah[ií]|todo)|d[eé]jalo\s+(?:as[ií]|ah[ií]|aqu[ií])|lo\s+(?:dejamos|vemos|seguimos)\s+(?:ma[ñn]ana|luego|ah[ií]|para)|(?:ma[ñn]ana|luego)\s+(?:seguimos|continuamos|empezamos|lo\s+hacemos)|esp[eé]rame|don'?t\s+(?:start|continue|do\s+anything)|stop\s+here`);
// → 'on' (away, and the work goes on) | 'maybe' (away, and only the sense of it can tell) | 'hold' (away, and nothing is to be done) | ''
export function errandIn(prompt) {
  const whole = own(prompt), text = whole.length > 700 ? `${whole.slice(0, 250)}\n${whole.slice(-350)}` : whole; // in a long message it is said at the start or at the end; in the middle those words tell what an app does
  if (!AWAY.test(text)) return '';
  return HOLD.test(text) ? 'hold' : GO.test(text.replace(new RegExp(AWAY.source, 'giu'), (m) => (/reviso|veo|miro|te\s+dejo|check/i.test(m) ? m : ' '))) ? 'on' : 'maybe';
}

// ---- the errand of a session ----
const file = () => path.join(waymarkHome(), '.errands.json'), KEEP = 7 * 86400000;
export const readErrand = (session) => readJson(file(), {})?.[session || 'unknown'] || null;
export const onErrand = (session) => !!readErrand(session);
function put(session, entry) {
  const all = readJson(file(), {}) || {}, id = session || 'unknown';
  for (const [k, v] of Object.entries(all)) if (Date.now() - (v?.at || 0) > KEEP) delete all[k];
  if (entry) all[id] = entry; else delete all[id];
  writeJson(file(), all);
}
export const startErrand = (session, said, now = Date.now()) => put(session, { at: readErrand(session)?.at || now, said: String(said || '').replace(/\s+/g, ' ').trim().slice(0, 600), windows: readErrand(session)?.windows || 0 });
export const endErrand = (session) => { if (readErrand(session)) put(session, null); };
export const countWindow = (session) => { const e = readErrand(session); if (e) put(session, { ...e, windows: (e.windows || 0) + 1 }); };
// When they said they are back, in their words.
const BACK = /(?:(?:vuelvo|regreso|back)\s+(?:(?:en|a\s+las?|in|at)\s+)?[^.,;\n]{1,24}|\b(?:\d+|un[ao]?|dos|tres|cuatro|media)\s+(?:horas?|minutos?|hours?|minutes?)|ma[ñn]ana|tomorrow)/iu;
export const backAt = (said) => own(said).match(BACK)?.[0]?.trim() || '';

// ---- what is not done alone ----
const HEAD = String.raw`^\s*(?:[A-Za-z_]\w*=\S*\s+)*(?:(?:npx|bunx|sudo|(?:pnpm|yarn|npm|bundle|poetry|uv)\s+(?:exec|dlx|run)|pnpm|yarn|bun|python\d?|php|bin\/)\s*(?:--?\S+\s+)*)?`;
const cmd = (s) => new RegExp(HEAD + s, 'i');
const LOCAL = /^(?:localhost|127\.0\.0\.1|\[?::1\]?|0\.0\.0\.0|[\w.-]+\.(?:localhost|test))$/i, MADE = /^(?:\.\/)?(?:[\w.-]+\/)*(?:node_modules|dist|build|out|coverage|tmp|temp|\.next|\.nuxt|\.cache|\.turbo|\.angular|target|__pycache__)(?:\/.*)?$/;
const KINDS = [
  ['sube commits', /push\p{L}*|sube(?:l[oae]s?)?|subas?/, [cmd(String.raw`git\s+(?:-C\s+\S+\s+)?push\b`)]],
  ['abre, mezcla o comenta fuera', /pull\s+requests?|PRs?|mezcla|merge|release|issues?/, [cmd(String.raw`gh\s+(?:pr|issue|release|workflow|repo)\s+(?:create|merge|close|edit|comment|review|reopen|delete|run|upload)\b`)]],
  ['publica un paquete', /publi(?:ca|c[aá]lo|sh)|release/, [cmd(String.raw`(?:npm|pnpm|yarn|cargo|bun)\s+publish\b`), cmd(String.raw`(?:publish\b|gem\s+push\b|twine\s+upload\b|docker\s+(?:image\s+)?push\b|dotnet\s+nuget\s+push\b)`)]],
  ['despliega', /desplieg|deploy|sube(?:lo)?\s+a\s+(?:producci[oó]n|staging)/, [cmd(String.raw`(?:vercel|netlify|fly|flyctl|railway|firebase|serverless|sls|eb|cap|kamal|wrangler|surge|gcloud|az|aws)\b(?=.*\b(?:deploy|--prod|up|publish|sync|delete|update)\b)`), cmd(String.raw`(?:terraform|tofu|pulumi)\s+(?:apply|destroy|up)\b`), cmd(String.raw`kubectl\s+(?:apply|delete|create|patch|scale|rollout|replace|set)\b`), cmd(String.raw`helm\s+(?:install|upgrade|uninstall|rollback)\b`)]],
  ['cambia una base de datos', /migra(?:ci[oó]n|ciones|r|te|tions?)?|base\s+de\s+datos/, [cmd(String.raw`prisma\s+(?:migrate\s+(?:deploy|dev|reset)|db\s+(?:push|execute|seed))\b`), cmd(String.raw`(?:rails|rake)\s+db:\S+`), cmd(String.raw`(?:sequelize(?:-cli)?|knex|typeorm|alembic|flyway|liquibase|artisan|drizzle-kit|(?:\S*manage\.py))\s+(?:db:)?(?:migrat\S*|upgrade|downgrade|push|migration:run|migration:revert)`), cmd(String.raw`dotnet\s+ef\s+database\s+update\b`), cmd(String.raw`(?:psql|mysql|mariadb|sqlite3|mongosh?|sqlcmd)\b(?=[\s\S]*\b(?:drop|truncate|delete|update|insert|alter|deleteMany|dropDatabase)\b)`)]],
  ['pierde trabajo sin guardar', /descarta|deshaz|borra|elimina|reset|discard|delete/, [cmd(String.raw`git\s+(?:-C\s+\S+\s+)?(?:reset\s+--hard|clean\s+-\w*f\w*|branch\s+(?:-D|--delete\s+--force)|stash\s+(?:drop|clear)|filter-branch|filter-repo)\b`)]],
];
const NO = /(?:\bno|\bsin|\bnunca|\bni|n't|\bnever|\bwithout)\s+(?:\S+\s+){0,3}$/i;
const allows = (said, re) => [...own(said).matchAll(new RegExp(re.source, 'giu'))].some((m) => !NO.test(own(said).slice(0, m.index).split(/[.;,\n]/).at(-1)));
// A command that cannot be undone, or that reaches beyond this machine, read part by part. `runs`: the parts the shell runs (runs.mjs shellRuns), so what a text quotes is none.
// A secret file and the GitHub account have their own guard, errand or not. → what it does, or ''; '' too when the user's words allowed it.
export function irreversible(command, said, runs = shellRuns(command)) {
  for (const { text } of runs) {
    for (const [what, words, res] of KINDS) if (res.some((re) => re.test(text)) && !allows(said, words)) return what;
    if (/^\s*(?:sudo\s+)?(?:rm\s+(?:-\S+\s+)*-\S*[rR]|Remove-Item\b(?=.*-Recurse)|rmdir\s+\/s)/i.test(text) && !allows(said, /borra|elimina|delete|remove/)) { const at = text.trim().split(/\s+/).slice(1).filter((w) => !/^[-/]\w*$|^-/.test(w)).map((w) => w.replace(/^["']|["']$/g, '').replace(/\\/g, '/')); if (at.some((w) => !MADE.test(w))) return 'borra una carpeta'; }
    if (/^\s*(?:curl|wget|http|https|Invoke-(?:RestMethod|WebRequest))\b/i.test(text) && /(?:\s-X\s*|--request[ =]|-Method\s+)["']?(?:POST|PUT|PATCH|DELETE)\b|\s(?:-d|--data(?:-\w+)?|-F|--form|--json|--post-data|-Body)\b/i.test(text)) { const hosts = [...text.matchAll(/https?:\/\/(?:[^/\s"'@]*@)?(\[[^\]]+\]|[^/:\s"']+)/gi)].map((m) => m[1]); if (hosts.some((h) => !LOCAL.test(h)) && !allows(said, /env[ií]a|manda|post(?:ea)?|send/)) return 'envía datos fuera de la máquina'; }
  }
  return '';
}

// ---- the delivery ----
export const deliveryFile = (dir, id) => orderFile(dir, id)?.replace(/\.md$/, '-entrega.md') || '';
const PARTS = ['Lo que pediste', 'Todo lo que cambió', 'Decisiones que tomé por ti', 'Pruebas', 'Cómo verificarlo tú', 'Te espera', 'Riesgos y lo que no pude comprobar'];
const flat = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
// → the parts it lacks: no heading, or nothing under it
export function deliveryGaps(f) {
  const parts = read(f).replace(/\r/g, '').split(/^##[ \t]+/m).slice(1).map((p) => { const [head, ...body] = p.split('\n'); return [flat(head), body.join('').trim()]; });
  return PARTS.filter((p) => !parts.some(([h, body]) => h.startsWith(flat(p)) && body));
}
// A large task, one that took over an hour, or when the user asked for it.
export const deliveryDue = (e, level, now = Date.now()) => !!e && (Number(level) >= 3 || now - e.at > 3600000 || /entrega|informe|documento|report/i.test(own(e.said)));
const clock = (t) => new Date(t).toLocaleString('sv').slice(0, 16);
// The part only the hook knows: when it began and ended, and what it used. Written once, renewed at each close.
export function finishDelivery(dir, id, e, { tokens = 0, by = '' } = {}, now = Date.now()) {
  const f = deliveryFile(dir, id), was = f && read(f);
  if (!was) return false;
  const min = Math.max(0, Math.round((now - e.at) / 60000)), took = min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
  fs.writeFileSync(f, `${was.replace(/\n*## Tiempo y consumo\n[\s\S]*?(?=\n## |(?![\s\S]))/, '').trimEnd()}\n\n## Tiempo y consumo\n- Te fuiste el ${clock(e.at)}; terminó el ${clock(now)}: ${took}\n${tokens ? `- ${(tokens / 1e6).toFixed(2).replace('.', ',')} M tokens\n` : ''}${by ? `- ${by}\n` : ''}`);
  return true;
}

// ---- what the agent is told ----
// quota: the % of the usage window already spent and when it renews, when it is known and high.
export const startText = ({ said, delivery, quota = null }) => ` This is an errand: the user will not be there${backAt(said) ? ` (${backAt(said)})` : ''} and the work goes on until they write again. Reply once, first, in up to four lines: what you will finish, how far you go, what you leave for their return${quota ? `, that ${quota.pct} % of the usage window is already spent (it renews at ${quota.at}), so it may be cut and goes on later from the exact point` : ''}, and that the computer must not sleep nor this agent stop to ask for a permission. A doubt only they can settle goes in that same message, without waiting for the answer. Then work to the end in this same turn: never end the turn with a question or announcing a step, and open no choice window, whatever another rule says.
- Decide yourself: what meets everything asked with evidence; among those, what can be undone; then the simplest. A doubt of theirs takes the option easiest to change and is marked «por confirmar». What cannot be decided without inventing (a datum, a key, their taste) is left prepared, and the rest goes on.
- Real decisions and named risks go to the judgement together, once, before the code. A decision that turns out wrong is judged again; at the third, leave that part and go on.
- Never alone, unless their words allow it: push, pull request, publish, deploy, delete data, a migration on a real database, a payment, a message to others, a secret file. Leave it ready and written under "Te espera"; it stops nothing else.
- Each subtask closes with its tests before the next one begins. Commits only if they allowed them; if not, suggested.
- The delivery, in ${delivery} (form: waymark/templates/delivery.template.md), at L3, when it takes over an hour or when they ask for it: written as you go, a subtask at a time, not at the end. What was not checked is said.
- Before the Cierre go over every point asked and do what is missing. If you finish early, go over it again; invent no new work. The chat, at the end: what is finished, what is not, what waits for them and where the document is.`;
export const MAYBE = (w) => ` The user says they will not be there. If by the sense of their words they also want the work to go on, run ${w} errand on and follow what it prints; if not (they only say good night, or leave it for later), answer in one line and change nothing.`;
export const HOLD_TEXT = ' The user leaves and asks not to go on: answer in one line, with where it stands, and change nothing.';
export const backText = (delivery) => ` The user is back, so the errand is over: windows and questions work again. If they do not ask for something else, tell them first what is finished, what is not, what waits for them with your recommendation, and what you decided marked «por confirmar»${delivery ? `; the whole delivery is in ${delivery}` : ''}. If this message only answers a doubt and they are still away, apply it and go on as before (W errand on). A decision they do not agree with reopens only its subtask.`;
export const NO_WINDOW = 'Waymark: the user is not there (they left you an errand), so nobody would answer this window. Take the option you recommend, the easiest to change if in doubt, write it as "Decidí: <what> ← <why> · por confirmar", and go on. What only they can give (a datum, a key, a permission) goes under "Te espera", with your recommendation, and the rest of the work goes on.';
