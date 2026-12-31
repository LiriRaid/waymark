// Waymark · the permissions the pre-tool hook asks with the agent's own prompt (docs/adr/0079). An agent that can ask (`asks` in its adapter) stops the call and
// shows the user why; a yes lets that same call run. The hook is not told the answer, so it keeps what it asked and reads it back from the transcript at the next
// call: a result that is not a refusal means the user said yes, and the permission is kept for as long as the prompt said (a file: this session; a related
// repository: this project). A permission the user writes in their own message counts the same, before anything is asked.
import fs from 'node:fs';
import path from 'node:path';
import { waymarkHome, norm } from './paths.mjs';
import { readJson } from './fs.mjs';
import { recordGrants } from './grants.mjs';
import { allowDep } from './deps.mjs';

const WEEK = 7 * 86400000;
const ASKED = () => path.join(waymarkHome(), '.asked.json');
const REPOS = () => path.join(waymarkHome(), '.repo-ok.json');
const save = (file, data) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); return true; } catch { return false; } };

// Whether a result proves the call ran, which is what a yes looks like: it is no error, or it is the exit code of a command that failed. Any other error (a refusal,
// a prompt nobody could answer, a call skipped) proves nothing, so nothing is kept and the call is asked again.
const ran = (r) => !r.is_error || /^\s*(?:Error:\s*)?Exit code \d/i.test(textOf(r.content));
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text || '').join(' ') : '');

// Keeps what was asked, by the id of the call. grant: { kind: 'sensitive', path } | { kind: 'dep', deps } | { kind: 'eyes', host } | { kind: 'repo', project, repo }.
// from: the transcript of the subagent that made the call, when it was one.
export function keepAsk(session, id, grant, from = null, now = Date.now()) {
  if (!id || !grant) return;
  const all = readJson(ASKED(), {});
  for (const [k, v] of Object.entries(all)) if (!(now - (v.at || 0) <= WEEK)) delete all[k];
  all[session] = { at: now, list: [...(all[session]?.list || []), { id, grant, ...(from ? { from } : {}) }].slice(-20) };
  save(ASKED(), all);
}

// Reads the answers of what this session asked and keeps the permissions given. `lines(file)` ('' is the session's own transcript) and `ctx` are called only when something waits. → how many were given.
export function settleAsks(session, lines, ctx = () => ({})) {
  const all = readJson(ASKED(), {}), list = all[session]?.list;
  if (!list?.length) return 0;
  const results = new Map();
  for (const file of new Set(list.map((a) => a.from || ''))) for (const d of lines(file) || []) if (d.type === 'user') for (const c of Array.isArray(d.message?.content) ? d.message.content : []) if (c.type === 'tool_result') results.set(c.tool_use_id, c);
  const waiting = [];
  let given = 0;
  for (const a of list) {
    const r = results.get(a.id);
    if (!r) { waiting.push(a); continue; }
    if (!ran(r)) continue;
    give(a.grant, { session, ...ctx() });
    given++;
  }
  if (waiting.length) all[session].list = waiting; else delete all[session];
  save(ASKED(), all);
  return given;
}

function give(g, ctx) {
  if (g.kind === 'dep') for (const d of g.deps) allowDep(ctx.session, d); // the same package is not asked about twice in a session
  else if (g.kind === 'repo') {
    const all = readJson(REPOS(), {}), key = norm(g.project), repo = String(g.repo).toLowerCase();
    if (!(all[key] || []).includes(repo)) { all[key] = [...(all[key] || []), repo]; save(REPOS(), all); }
  } else recordGrants([g.kind === 'eyes' ? { kind: 'eyes', host: g.host, scope: 'session' } : { path: g.path, scope: 'session' }], ctx);
}

// The repositories the user let this project's sessions change, by folder name.
export const allowedRepos = (project) => { const l = readJson(REPOS(), {})[norm(project)]; return Array.isArray(l) ? l : []; };

// ---- a permission in the user's own words ----
const WORDS = String.raw`(?:te\s+doy|ten[eé]s|tienes|cuentas\s+con)\s+(?:todos?\s+)?(?:los?\s+|el\s+|mi\s+)?permisos?|(?:s[ií],?\s+)?(?:puedes|pod[eé]s)\s+(?:leer|ver|usar|abrir|revisar|editar|entrar)|you\s+(?:can|may)\s+(?:read|use|open|edit)|i\s+(?:give|grant)\s+you\s+permission`;
// an order opens its sentence: "usa el .env" gives the permission, "la app usa el .env" describes the app
const ORDER = /^\s*(?:(?:ok|s[ií]|dale|entonces|ahora|y|por\s+favor|yes|please|then)[\s,]+)*(?:lee|usa|abre|revisa|edita|read|use|open)(?:lo|la|los|las)?(?![\p{L}])/iu;
const GIVES = new RegExp(String.raw`(?<![\p{L}])(?:${WORDS})`, 'iu');
const NOT = /(?<![\p{L}])(?:no|nunca|jam[aá]s|sin|tampoco|not|never|don't|without)(?![\p{L}])/iu;
const ALL = /(?<![\p{L}])(?:te\s+doy|ten[eé]s|tienes)\s+(?:todos\s+los\s+permisos|permiso\s+(?:para|de|a)\s+todo)(?![\p{L}])|(?<![\p{L}])you\s+have\s+(?:full|every)\s+permission/iu;
const ENV_WORDS = /variables?\s+de\s+entorno|environment\s+variables?|credenciales|credentials/i;
// Text the user pasted or quoted is not the user giving a permission.
const own = (t) => String(t).replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, ' ').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/^\s*>.*$/gm, ' ')
  .replace(/¿[^?\n]*\??|[^.\n;!?¿]*\?/g, ' '); // a question about a permission gives none
const sentences = (t) => own(t).split(/[\n;!?]+|\.(?=\s|$)|,(?=\s)|\s(?:pero|but)\s/i).filter((s) => s.trim());

// Whether the user's messages let the agent use this file: a sentence, with no denial in it, that gives a permission and names the file (or, for a .env, the
// environment variables or the credentials), or that gives every permission. The latest sentence about the file decides, so a later "no" takes it back.
export function fileGranted(texts, file) {
  const base = path.posix.basename(String(file).replace(/\\/g, '/')).toLowerCase(), env = /^\.env/.test(base);
  let ok = false;
  for (const t of texts || []) for (const s of sentences(t)) {
    const low = s.toLowerCase(), named = new RegExp(`(?<![\\w-])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-]*\\w)`).test(low) || (env && (/(?<![\w.])\.env(?![\w.])/.test(low) || ENV_WORDS.test(low)));
    if (named) { if (NOT.test(s)) ok = false; else if (GIVES.test(s) || ORDER.test(s)) ok = true; }
    else if (ALL.test(s) && !NOT.test(s)) ok = true;
  }
  return ok;
}
