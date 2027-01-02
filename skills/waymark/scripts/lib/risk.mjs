// Risk of a change, from routine.json `risk` (docs/adr/0027, 0101): what makes the review due, and the sensitive-path
// list the tool guard shares. Defaults live in routine.json; a project may override them in <project>/.waymark/risk.json
// (`maxFiles`, `maxLines`, `mode`, and the pattern lists: `sensitive`/`critical` replace, `allow` adds).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slash, waymarkHome } from './paths.mjs';
import { activeAllow } from './grants.mjs';

const ROUTINE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'routine.json');
const FALLBACK = { review: { mode: 'always' }, sensitive: [], critical: [], allow: [] };

const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// The effective config: routine.json's `risk` block, then the project's override. A missing block keeps the old rule
// (review always, as before 2.0.16), so a broken file never lowers the bar.
export function loadRisk(root = null, ctx = {}) {
  const base = read(ROUTINE_FILE)?.risk;
  const cfg = base && typeof base === 'object' ? { ...FALLBACK, ...base, review: { ...FALLBACK.review, ...base.review } } : { ...FALLBACK };
  const mode = process.env.WAYMARK_REVIEW_MODE; // always | proportional, over the file's (tests pin it; a user can force the old rule)
  if (mode === 'always' || mode === 'proportional') cfg.review = { ...cfg.review, mode };
  cfg.allow = [...cfg.allow, ...userAllow(ctx)];
  const own = root ? read(path.join(root, '.waymark', 'risk.json')) : null;
  if (!own || typeof own !== 'object') return cfg;
  return {
    ...cfg,
    review: { ...cfg.review, ...(own.review && typeof own.review === 'object' ? own.review : {}) },
    sensitive: Array.isArray(own.sensitive) ? own.sensitive : cfg.sensitive,
    critical: Array.isArray(own.critical) ? own.critical : cfg.critical,
    allow: [...cfg.allow, ...(Array.isArray(own.allow) ? own.allow : [])],
  };
}

// The user's own allowed paths: a line `Sensitive allow: <path>, <path>` in ~/.waymark/preferences.md (each entry matches as a
// fragment of the path, case-insensitive), with the scope the choice window gave it (lib/grants.mjs: always, this task, this session).
// Read at call time, because the user edits the file between tasks and the hook writes it when they answer.
// An entry as a pattern. A whole path stops at its own name: `/p/.env` is not `/p/.env.production`; a folder still covers what is in it.
export const allowPattern = (entry) => slash(entry).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/^(?:[a-z]:)?\/.*[^\/]$/i.test(slash(entry)) ? '(?![\\w.-])' : '');
export function userAllow(ctx = {}) {
  try {
    const text = fs.readFileSync(path.join(waymarkHome(), 'preferences.md'), 'utf8');
    return activeAllow(text, ctx).map(allowPattern);
  } catch { return []; }
}

const compile = (list) => list.flatMap((p) => { try { return [new RegExp(p, 'i')]; } catch { return []; } });

// A secret-bearing path (read or edit guarded) unless the allow list names it.
export const isSensitive = (file, cfg) => {
  const f = slash(file);
  return compile(cfg.sensitive).some((r) => r.test(f)) && !compile(cfg.allow).some((r) => r.test(f));
};
// A path whose change is risky for what it protects or holds (auth, migrations) even when small.
export const isCritical = (file, cfg) => compile(cfg.critical).some((r) => r.test(slash(file)));

const count = (s) => (s ? String(s).split('\n').length : 0);
// Lines a turn's edit calls changed (the larger of old and new text per edit, a write's whole content, a patch's +/-
// lines). null when a call changed the project without a countable edit (a shell command): the size is then unknown.
export function editedLines(tools, isShellChange = () => false) {
  let n = 0;
  for (const t of tools) {
    const i = t.input || {};
    if (isShellChange(t)) return null;
    if (t.name === 'Edit') n += Math.max(count(i.old_string), count(i.new_string));
    else if (t.name === 'MultiEdit') for (const e of i.edits || []) n += Math.max(count(e.old_string), count(e.new_string));
    else if (t.name === 'Write') n += count(i.content);
    else if (t.name === 'NotebookEdit') n += count(i.new_source);
    else if (/apply_patch/.test(t.name)) n += String(i.input || i.patch || i.command || '').split('\n').filter((l) => /^[+-](?![+-]{2})/.test(l)).length;
  }
  return n;
}

// The limits of size only a project sets for itself (its risk.json): Waymark has none, because a size is no risk (docs/adr/0101). lines null: a shell command changed files. → '' | the reason
function overLimits({ code, lines, cfg }) {
  const { maxFiles, maxLines } = cfg.review;
  if (maxFiles !== undefined && code.length > maxFiles) return `${code.length} files > ${maxFiles}`;
  if (maxLines === undefined) return '';
  return lines === null ? 'size unknown (a shell command changed files)' : lines > maxLines ? `${lines} lines > ${maxLines}` : '';
}

// Why a change is more than the L1 it was declared (docs/adr/0086, 0101): a critical path, or a limit the project set. `code` are the code files changed, `lines` the lines edited
// in them. → '' | the reason
export function raisedBy({ code, lines, cfg }) {
  const hot = code.find((f) => isCritical(f, cfg));
  return hot ? `critical path ${path.basename(slash(hot))}` : overLimits({ code, lines, cfg });
}

// → { review: boolean, reason } for a turn that changed `code` (and `changed` files of any kind). `named` is the risk the plan names: a level or a size alone calls nobody.
// review=false carries the reason the record shows as `omitido: riesgo bajo (<reason>)`.
export function reviewRisk({ code, changed, lines, cfg, named = '' }) {
  if (!code.length) return { review: false, reason: 'no code changed' };
  if (cfg.review.mode !== 'proportional') return { review: true, reason: 'always' };
  if (named) return { review: true, reason: `risk: ${named}` };
  const hot = changed.find((f) => isSensitive(f, cfg) || isCritical(f, cfg));
  if (hot) return { review: true, reason: `sensitive path ${path.basename(hot)}` };
  const over = overLimits({ code, lines, cfg });
  return over ? { review: true, reason: over } : { review: false, reason: 'no risk named, no sensitive path' };
}
