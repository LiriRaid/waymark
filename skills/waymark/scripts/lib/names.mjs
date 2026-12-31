// The names of the user's own projects, and where a text of one project names another (docs/adr/0093). The names live only on the user's machine:
// the index ~/.waymark/projects.md, which Waymark fills, and ~/.waymark/project-names.md, one name per line, for the ones the index does not have
// (a client, a short name, a command). They are never written in a repository.
import fs from 'node:fs';
import path from 'node:path';
import { norm, waymarkHome } from './paths.mjs';

const read = (file) => { try { return fs.readFileSync(path.join(waymarkHome(), file), 'utf8').replace(/<!--[\s\S]*?-->/g, ''); } catch { return ''; } };
// Words a project's folder is made of that say nothing of whose it is: a name of only these is left out of what the index gives.
const COMMON = new Set('api app apps web site website landing page front frontend backend back server client worker admin portal dashboard project projects workspace starter template demo test tests mobile desktop service services core main docs library shop store blog waymark'.split(' '));
const ROLE = /^(?:api|web|front|frontend|backend|server|client|worker|admin|app)$/i;
const partsOf = (name) => String(name).replace(/([a-z0-9])([A-Z])/g, '$1-$2').split(/[-_. ]+/).filter(Boolean);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A name as it may be written: its words joined, or parted by - _ . (and by a space when no word is so short that the phrase would be plain text).
// A short name in capitals counts only in capitals: "ABC" is a name, "abc" a piece of a word.
function pattern(parts, name) {
  const sep = parts.every((p) => p.length >= 4) ? '[-_. ]?' : '[-_.]?', acronym = name.length <= 4 && name === name.toUpperCase();
  return new RegExp(`(?<![\\p{L}\\p{N}])${parts.map(escape).join(sep)}(?![\\p{L}\\p{N}])`, acronym ? 'u' : 'iu');
}

// → [{ name, re, homes }], one per project: the API and the front of one product share the name without the role.
export function projectNames() {
  const out = new Map();
  const add = (name, home, asked) => {
    let parts = partsOf(name);
    if (!asked && parts.length > 1 && ROLE.test(parts.at(-1)) && (parts.length > 2 || parts[0].length > 4)) parts = parts.slice(0, -1);
    const key = parts.join('').toLowerCase();
    if (key.length < 2 || (!asked && (key.length < 5 || parts.every((p) => COMMON.has(p.toLowerCase()))))) return;
    const had = out.get(key) || { name: String(name), re: pattern(parts, String(name)), homes: [] };
    if (home) had.homes.push(norm(home));
    out.set(key, had);
  };
  for (const line of read('projects.md').split('\n')) {
    const [, slug, dir] = line.split('|').map((x) => x.trim());
    if (!slug || !dir || !/[\\/]/.test(dir)) continue; // the heading, the rule under it, a line of prose
    add(slug, dir); add(path.basename(dir.replace(/\\/g, '/')), dir);
  }
  for (const line of read('project-names.md').split('\n')) { const name = line.replace(/^[ \t]*[-*][ \t]+/, '').trim(); if (name && !name.startsWith('#')) add(name, null, true); }
  return [...out.values()];
}

// The ones that are another project's for a repository: not its own (the folder it lives in says its name) nor one its memory lists as related.
export function othersOf(root, memory = '', names = projectNames()) {
  const own = norm(root), related = String(memory).replace(/<!--[\s\S]*?-->/g, '').match(/^[ \t]*[-*]?[ \t]*Related projects?:[ \t]*([^\n]+)$/im)?.[1] || '';
  return names.filter((n) => !n.homes.some((h) => own === h || own.startsWith(`${h}/`)) && !n.re.test(String(root)) && !n.re.test(related));
}
// The repositories a session was asked to look at, for the idea and not for the name (docs/adr/0108): a link in the user's words, or one the agent cloned.
// A link to an issue, a pull request or a release is no source. → ['owner/name']
const LINK = /\b(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)[/:]([\w.-]+)\/([\w.-]+)(\/(?:-\/)?(?:issues|pull|pulls|merge_requests|discussions|releases|actions|security)\b)?/gi;
const CLONES = /\bgit\b[^\n;&|]*\sclone\s[^\n;&|]*|\bgh(?:\.exe)?\s+repo\s+clone\s+([\w.-]+\/[\w.-]+)/g;
const slugsIn = (text) => [...String(text).matchAll(LINK)].filter((m) => !m[3]).map((m) => `${m[1]}/${m[2].replace(/\.git$|\.+$/i, '')}`);
export function sourcesIn(asks, commands = []) {
  const out = asks.flatMap(slugsIn);
  for (const c of commands) for (const m of String(c).matchAll(CLONES)) out.push(...(m[1] ? [m[1]] : slugsIn(m[0])));
  return [...new Set(out)];
}
// The user's words let the source be named ("cita la fuente", "you may credit it"); a no before the verb is no permission.
const CREDIT = /(\b(?:no|sin|nunca|don't|do not|never|without)\s+(?:\S+\s+){0,2})?\b(?:cita(?:r|ndo)?|ac[r]?edita(?:r)?|menciona(?:r)?|nombra(?:r)?|enlaza(?:r)?|cite|credit|mention|link)\s+(?:to\s+)?(?:(?:a|la|el|al|su|the|its|that)\s+)*(?:fuente|repo(?:sitorio)?|origen|autor|source|repository|author)\b/gi;
export const creditAllowed = (asks) => asks.some((t) => [...String(t).matchAll(CREDIT)].some((m) => !m[1]));
// How each source may be written: owner/name always; the name alone when it is not made only of common words.
export function sourceNames(slugs) {
  return slugs.map((slug) => {
    const name = slug.split('/')[1], parts = partsOf(name), alone = parts.join('').length >= 5 && !parts.every((p) => COMMON.has(p.toLowerCase()));
    const full = new RegExp(`(?<![\\w.-])${escape(slug)}(?![\\w-])`, 'i'), bare = alone ? pattern(parts, name) : null;
    return { name: slug, bare: alone ? name : '', re: { test: (t) => full.test(t) || !!bare?.test(t) } };
  });
}
export const namesIn = (text, names) => names.filter((n) => n.re.test(String(text)));
