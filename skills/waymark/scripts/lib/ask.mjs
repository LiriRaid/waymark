// Waymark · reading the ask (docs/adr/0106): its points, a list the user is still making, what they decide against something written before, what they blame, and the
// corrections of a task. Words only: it never judges whether the user is right, it tells the agent how to take what was said.
import path from 'node:path';
import { waymarkHome } from './paths.mjs';
import { readJson, writeJson } from './fs.mjs';

const W = (s, f = 'iu') => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${s})(?![\p{L}\p{N}])`, f);
const bare = (t) => String(t || '').replace(/```[\s\S]*?(?:```|$)/g, '\n').replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, '\n');

// ---- the points of the ask ----
const ALSO = W(String.raw`y\s+de\s+paso|de\s+paso|adem[aá]s|tambi[eé]n|aparte|(?:y\s+)?que\s+no|sin\s+(?:tocar|cambiar|romper)|pero\s+(?:que|no|sin)|also|by\s+the\s+way|without\s+(?:touching|changing)|but\s+(?:not|don't)`);
// → { items: the list as the user numbered it, loose: what is asked outside it }; no list of two or more → both empty.
export function pointsOf(prompt) {
  const lines = bare(prompt).split('\n'), row = lines.map((l) => l.match(/^\s*(?:\d{1,2}[.)]|[-*•])\s+(\S.*)$/)?.[1]?.trim());
  let items = row.filter(Boolean), rest = lines.filter((_, i) => !row[i]).join('\n');
  if (items.length < 2) {
    const text = bare(prompt).replace(/\s+/g, ' '), at = [];
    for (const m of text.matchAll(/(?:^|\s)(\d{1,2})[.)]\s+(?=\S)/g)) if (Number(m[1]) === at.length + 1) at.push(m);
    if (at.length < 2) return { items: [], loose: [] };
    items = at.map((m, i) => text.slice(m.index + m[0].length, at[i + 1]?.index ?? text.length).trim().replace(/[;,.]+$/, '')); rest = text.slice(0, at[0].index);
  }
  const loose = rest.split(/[\n.;,](?:\s|$)|\n/).map((s) => s.trim()).filter((s) => s.length > 8 && ALSO.test(s));
  return { items, loose };
}
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// What is asked in prose, clause by clause: most asks come with no list (519 of 1,263 real messages were over 300 characters and none of those had one).
const ASKS = W(String.raw`necesito\s+que|quiero\s+que|quisiera\s+que|que\s+(?:se\s+)?(?:muestre|salga|avise|guarde|tenga|aparezca|quede|pueda)|deb(?:e|en|er[ií]a|er[ií]an)\s+(?:ser|tener|mostrar|salir|quedar|poder|ir|estar|haber)|otra\s+cosa|tambi[eé]n|adem[aá]s|aparte|(?:y\s+)?de\s+paso|agrega|a[ñn]ade|cambia|corrige|arregla|quita|elimina|revisa|haz|pon(?:le)?|crea|actualiza|should|must|also|add|change|fix|remove`, 'giu');
const asksIn = (prompt) => bare(prompt).split(/[\n,;]|\.(?:\s|$)|\s+y\s+(?=(?:tambi|adem|aparte|otra|de\s+paso|que\b|quiero|necesito))/i).filter((s) => { ASKS.lastIndex = 0; return ASKS.test(s); }).length;
const ANSWER = 'In the Cierre, after "Qué cambió", answer every one, a line each: "**Lo que pediste**", "- ✔ 1 · <point> — <proof>", "- ✘ 2 · <point> — <why not>".';
export function askLine(prompt) {
  const { items, loose } = pointsOf(prompt);
  if (items.length < 3) return items.length || bare(prompt).trim().length < 120 || asksIn(prompt) < 3 ? '' : ` The ask is in prose and holds several things: before the first change number each one, also what is said in passing (a condition, something not to touch), in the user's words. ${ANSWER}`;
  return ` The ask has ${items.length} points in a list${loose.length ? `, and outside it: ${loose.slice(0, 4).map((x) => `«${short(x, 90)}»`).join(', ')}` : ''}. Read it whole once more for what nobody numbered (a condition, something not to touch) and number that too, after them. ${ANSWER}`;
}

// ---- a list the user is still making ----
const GATHERS = W(String.raw`(?:vamos\s+a|voy\s+a|vayamos|quiero)\s+(?:ir\s+)?(?:junta(?:r|ndo)|reuni(?:r|endo)|anota(?:r|ndo)|apunta(?:r|ndo)|agrega(?:r|ndo)|suma(?:r|ndo))\s+(?:m[aá]s\s+)?(?:las\s+|unas\s+|algunas\s+)?(?:ideas|puntos|cosas)|otro\s+punto\s+(?:es|m[aá]s|ser[ií]a|que)|faltan?\s+agregar\s+(?:m[aá]s\s+)?(?:puntos|cosas|ideas)|(?:agreg(?:a|uemos)|a[ñn]ad(?:e|amos)|sum(?:a|emos)|apunta|anota)(?:l[oe]s?)?\s+(?:es[oea]|est[eoa]|otr[oa]|un)?(?:\s+\S+){0,3}\s*(?:al\s+plan|a\s+la\s+lista)|arm(?:emos|ar)\s+(?:la|una)\s+lista|lista\s+de\s+(?:ideas|puntos)\s+para|(?:todav[ií]a\s+no|no)\s+(?:empieces|empecemos|construyas|arranques)|a[uú]n\s+no\s+empieces|let'?s\s+(?:gather|collect)\s+(?:the\s+)?ideas|don'?t\s+start\s+yet`);
const WHOLE = W(String.raw`eso\s+es\s+todo|ser[ií]a\s+todo|nada\s+m[aá]s|ya\s+est[aá]\s+(?:completo|completa|todo)|(?:lista|plan)\s+(?:completa|completo|cerrad[ao])|ya\s+puedes?\s+(?:empezar|construir)|empieza|empecemos|constr[uú]ye(?:lo|la)?|arranca|hazlo\s+ya|that'?s\s+(?:all|it)|you\s+can\s+start|go\s+ahead`);
const NOT_YET = W(String.raw`(?:no|todav[ií]a|a[uú]n)\s+(?:no\s+)?(?:empieces|empecemos|construyas|arranques|empieza)|don'?t\s+start`);
const YES = /^\s*(?:s[ií]|yes|ok(?:ay)?|vale|dale|perfecto|claro|de\s+acuerdo)[\s,.!]*$/iu;
const file = () => path.join(waymarkHome(), '.gathering.json');
export function gatherLine(prompt, session, now = Date.now()) {
  const text = bare(prompt), all = readJson(file(), {}) || {}, on = now - (all[session] || 0) < 24 * 3600000;
  if (!on && !GATHERS.test(text)) return '';
  if (WHOLE.test(text) && !NOT_YET.test(text)) { if (on) { delete all[session]; writeJson(file(), all); } return ''; }
  for (const [k, at] of Object.entries(all)) if (now - at > 24 * 3600000) delete all[k];
  all[session] = now; writeJson(file(), all);
  return ` The user is still making this list: write down each point as it comes and ask "¿Qué más agregamos?"; a gap you see, propose it in one line.${YES.test(text) ? ' This yes is only for that point, not to begin.' : ''} Build nothing, and never say it can start, nor offer it, nor give it as a button: it begins when they say the list is complete.`;
}

// ---- what the user decides, and what they blame ----
const DECIDES = W(String.raw`(?:ya\s+)?no\s+(?:quiero|queremos|lo\s+quiero)|prefiero|en\s+(?:vez|lugar)\s+de|mejor\s+(?:usa|haz|que|as[ií]|sin|con)|decid[ií]|hemos\s+decidido|cambi[eé]\s+de\s+(?:idea|opini[oó]n)|de\s+ahora\s+en\s+adelante|i\s+(?:don'?t\s+want|prefer|decided)|instead\s+of|from\s+now\s+on`);
export const decidesLine = (prompt) => (DECIDES.test(bare(prompt)) ? " The user decides something here: it rules over any guide, plan or memory written before. If a document says otherwise, correct that document in this same task and say which one." : '');
const BROKEN = W(String.raw`error|falla|fall[oó]|no\s+(?:carga|funciona|sale|aparece|guarda|abre|llega|anda|se\s+ve)|sale\s+mal|est[aá]\s+mal|se\s+(?:rompe|cuelga|queda|cae|duplica)|lent[oa]|tarda|bug|broken|fails?|wrong|doesn'?t\s+(?:work|load|save)|slow`);
const BLAMES = W(String.raw`(?:creo|pienso|supongo|imagino)\s+que\s+(?:es|son|ser[aá]|viene|tiene\s+que\s+ver|se\s+debe)|seguro\s+(?:que\s+)?(?:es|son)|debe\s+ser\s+(?:por|que|culpa)|parece\s+que\s+(?:es|son)|por\s+culpa\s+de|ha\s+de\s+ser|(?:it'?s\s+)?probably|i\s+(?:think|guess)\s+it'?s|must\s+be`);
export const guessLine = (prompt) => { const t = bare(prompt); return BROKEN.test(t) && BLAMES.test(t) ? ' What the user sees is the evidence; what they say causes it is a guess: reproduce the symptom first, and if the cause is another say so with what shows it.' : ''; };

// ---- the corrections of a task ----
const WRONG = W(String.raw`no\s+(?:es|era)\s+(?:eso|as[ií]|lo\s+que)|(?:me|te|le|nos)\s+falt[oó]|(?<!lo\s+que\s+)falt[oó]\s+(?:el|la|los|las|que|agregar|arreglar|poner)|te\s+(?:olvidaste|saltaste)|(?:nunca\s+)?te\s+dije|(?:solo\s+arreglaste|arreglaste\s+solo)|no\s+funciona|deshaz(?:lo)?|deshice|sigue\s+(?:sin|igual|fallando|mal|roto|rota)|(?:eso|esto|as[ií])\s+est[aá]\s+mal|est[aá]\s+mal\s+hecho|as[ií]\s+no(?:\s+me)?(?:\s+(?:gusta|sirve|va))?|no\s+me\s+(?:gusta|convence|sirve)|no\s+qued[oó]\s+bien|(?:otra\s+vez|de\s+nuevo)\s+(?:el\s+mismo|lo\s+mismo|mal|falla)|todav[ií]a\s+(?:falla|no\s+funciona)|not\s+what\s+i\s+asked|you\s+(?:missed|forgot)|still\s+(?:broken|fails|not|doesn'?t|wrong)|that'?s\s+(?:wrong|not)|i\s+don'?t\s+like`);
const WRONG_FIRST = /^\s*(?:(?:no|pero|mira|ok)[\s,.]+)*est[aá]n?\s+mal(?!\p{L})/iu; // "está mal" is a correction where the message begins; further in, it may speak of anything
export const isCorrection = (prompt) => { const t = bare(prompt).trim(); return t.length > 0 && t.length < 4000 && (WRONG.test(t) || WRONG_FIRST.test(t)); };
// By task, its follow-ups (T5b) added to it: a follow-up counts from its first message, a task from its second. → { tasks, corrections, clean: tasks with none }
export function correctionsBy(records) {
  const by = new Map(), heard = new Map();
  for (const r of records || []) {
    const m = String(r.id || '').match(/^(.*T\d+)([a-z]*)$/);
    if (!m || r.kind) continue;
    const said = r.prompts?.length ? r.prompts : [r.prompt], before = heard.get(m[1]) || heard.set(m[1], new Set()).get(m[1]);
    by.set(m[1], (by.get(m[1]) || 0) + said.slice(m[2] ? 0 : 1).filter((t) => !before.has(t) && isCorrection(t)).length);
    for (const t of said) before.add(t); // a follow-up carries the messages before it
  }
  const n = [...by.values()];
  return { tasks: n.length, corrections: n.reduce((a, b) => a + b, 0), clean: n.filter((x) => !x).length };
}
