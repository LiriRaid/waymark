// Waymark · what the user's own words let the eyes open (docs/adr/0087): the sites they named, in a message or in an answer of the choice window, and, when they asked to go
// and look with ego, the sites the script opens. Read from the user alone, for the task in progress; a pasted text is not their word, and no answer here lets a script
// type a password or clear the profile (eyes.mjs refuses those before any host).
import { hostOf, urlsOf } from '../eyes.mjs';

const E = '(?![\\p{L}\\p{N}])', S = '(?<![\\p{L}\\p{N}])';
const NO = new RegExp(`${S}(?:no|nunca|jam[aá]s|sin|ni|don'?t|never|without)${E}(?:[^.;\\n]|\\.(?!\\s)){0,40}$`, 'iu');
const TOOL = `(?:ego[ -]?(?:lite|browser)?|navegador|browser|(?:un\\s+|otro\\s+|a\\s+)?(?:space|espacio)\\s+(?:aparte|nuevo|propio|separado)|(?:new|own|separate)\\s+space)`;
const GO = `(?:naveg\\p{L}+|investig\\p{L}+|recorr\\p{L}+|explor\\p{L}+|flujos?|casos?\\s+de\\s+uso|space|espacio|pesta[ñn]as?|(?:anda|ve|entra|vete)\\s+a|browse|navigate|investigate|go\\s+to|flows?|use\\s+cases?|tabs?)`;
const LOOKS = new RegExp(`${S}(?:naveg\\p{L}+|anda|ve|ver|vea|mira\\p{L}*|abr\\p{L}+|entra\\p{L}*|revis\\p{L}+|compar\\p{L}+|explor\\p{L}+|investig\\p{L}+|pesta[ñn]a|open|go|look|browse|visit|tab)${E}`, 'iu');
const YES = new RegExp(`^\\s*(?:s[ií]|yes|ok|dale|claro|abr\\p{L}+|open|naveg\\p{L}+|permit\\p{L}*|allow)${E}`, 'iu');
const URLS = /\bhttps?:\/\/[^\s'"`)<>\]]+/gi;
const BARE = /(?<![\w@./-])(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:com|org|net|io|dev|app|ai|co|edu|gov|cloud|site|store|shop|tech|info|es|mx|ni|cr|gt|hn|sv|pa|pe|cl|ar|br|us|uk|de|fr)(?![\w-]|\.\w)/gi;

const own = (text) => String(text || '').replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, ' ');
const refused = (text, at) => NO.test(text.slice(Math.max(0, at - 60), at));
// The sites a text names (`no`: the ones it says not to open).
const sitesIn = (text, no = false) => [...text.matchAll(URLS), ...text.replace(URLS, (u) => ' '.repeat(u.length)).matchAll(BARE)].filter((m) => refused(text, m.index) === no).map((m) => (/^http/i.test(m[0]) ? hostOf(m[0]) : m[0].toLowerCase())).filter(Boolean);
// Did the user ask to go and look with the browser? It needs the tool (ego, the browser, a space of its own) and the going (navigate, investigate, a flow, a tab).
export function browseAsked(texts) {
  return (texts || []).map(own).some((t) => {
    const tool = [...t.matchAll(new RegExp(S + TOOL + E, 'giu'))].filter((m) => !refused(t, m.index)), rest = tool.reduce((x, m) => x.replace(m[0], /space|espacio/i.test(m[0]) ? m[0] : ' '), t);
    return tool.length > 0 && [...rest.matchAll(new RegExp(S + GO + E, 'giu'))].some((m) => !refused(rest, m.index));
  });
}
// The site's own name (claude in claude.ai, shop in app.shop.com) said as a word in a message that asks to look.
const named = (texts, host) => {
  const label = host.split('.').at(-2) || '';
  return label.length >= 4 && texts.some((t) => { const at = t.search(new RegExp(`${S}${label.replace(/[^\p{L}\p{N}-]/gu, '')}${E}`, 'iu')); return at >= 0 && LOOKS.test(t) && !refused(t, at); });
};
// → the hosts the user's words allow, for a script (its own hosts are looked up only against those words)
export function spokenHosts({ texts, decisions = [], script = '' }) {
  const said = (texts || []).map(own), hosts = new Set(said.flatMap(sitesIn));
  for (const d of decisions) {
    const chosen = own(d.chosen);
    for (const h of sitesIn(chosen)) hosts.add(h);
    if (YES.test(chosen)) for (const h of sitesIn(own(d.question))) hosts.add(h);
  }
  const opened = [...new Set(urlsOf(script).map(hostOf).filter(Boolean))], all = opened.length > 0 && browseAsked(said);
  for (const h of opened) if (all || named(said, h)) hosts.add(h);
  for (const h of said.flatMap((t) => sitesIn(t, true))) hosts.delete(h);
  return [...hosts];
}
