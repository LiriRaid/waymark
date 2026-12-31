// The user wants a task taken back, in their words (docs/adr/0113). Read at every prompt, so it loads nothing else: recall.mjs does the rest.
import { WAYMARK_CMD } from './paths.mjs';

// "quita lo que hiciste en la T5" → 'T5'. The verb goes on the task itself, never on a piece of it ("quita el botón que agregaste en la T5"). '' otherwise.
const VERB = String.raw`(?:quit(?:a|á|es|ar|emos)|retir(?:a|á|es|ar|emos)|reviert(?:e|as)|revert(?:í|ir|amos)?|deshac(?:é|er)|desh(?:az|agas)|elimin(?:a|á|es|ar)|borr(?:a|á|es|ar)|saca(?:r)?|undo|revert|take\s+back|roll\s*back)`;
const WHOLE = String.raw`(?:(?:por\s+favor|please)\s+)?(?:(?:todo\s+)?(?:lo\s+(?:que\s+(?:hiciste|hicimos|se\s+hizo|cambiaste|agregaste)\s+(?:en|con|de)|(?:hecho|que\s+hay)\s+(?:en|de)|de)|(?:los|todos\s+los)\s+cambios\s+(?:de|que\s+hiciste\s+en)|el\s+trabajo\s+de|(?:what\s+you\s+did|everything|the\s+changes)\s+(?:in|from|of))\s+)?(?:(?:la|the|esa|esta)\s+)?(?:tarea\s+|task\s+)?`;
const ASKED = new RegExp(String.raw`(?<![\p{L}\p{N}])${VERB}\s+${WHOLE}(T\d+)[a-z]?(?=\s*(?:$|[.,;:!\n)]|(?:por\s+favor|please|porque|ya|completa|entera|y|que\s+no)(?![\p{L}])))`, 'iu');
const DENIED = /(?:(?<![\p{L}])(?:no|nunca|sin|not|don't|never)(?:\s+(?:quiero|me|la|lo|que))*|cuando\s+(?:te\s+)?(?:diga|digo)\s*)\s*$/iu;
export function recallAsked(prompt) {
  const t = String(prompt || '').slice(0, 1500).replace(/<pasted_content\b[\s\S]*?(?:<\/pasted_content[^>]*>|$)/gi, ' ').replace(/"[^"\n]*"|«[^»]*»|“[^”]*”/g, ' '), m = t.match(ASKED);
  return m && !DENIED.test(t.slice(0, m.index)) ? m[1].toUpperCase() : '';
}
export const recallLine = (prompt) => { const id = recallAsked(prompt); return id ? ` The user wants ${id} taken back: run ${WAYMARK_CMD} recall ${id} first (it changes nothing), show them what it touched, what is built on it and what git does not undo, and go on as it says; never undo it by hand nor rewrite the history.` : ''; };
