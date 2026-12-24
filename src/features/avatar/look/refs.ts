// Item ids out of whatever people paste: ids, links, or both mixed. Text only: a link is never opened, nor does this say that the item exists.
import { posInt } from "./types";

export type Ref = { id: number; kind: "asset" | "bundle" };
/** Room for a whole avatar with its layers. No more: a bundle in it costs requests of its own. */
export const MAX_REFS = 50;

// (?!\w): "/catalog/12ab" is no id, but a dot or bracket after a link is fine.
const LINK = /\/(?:(bundles)|catalog|library|store\/asset|marketplace\/asset|creations\/(?:store|catalog))\/(\d+)(?!\w)|(?:rbxassetid:\/\/|[?&](?:asset)?id=)(\d+)(?!\w)/i;

export function parseRefs(text: string, max = MAX_REFS): Ref[] {
  const out = new Map<string, Ref>();
  for (const piece of text.split(/[\s,;]+/)) {
    if (out.size >= max) break;
    const link = LINK.exec(piece), digits = /^\d+$/.test(piece) ? piece : link?.[2] ?? link?.[3];
    const id = posInt(Number(digits)), kind = link?.[1] ? "bundle" : "asset"; // too big to hold exactly: posInt drops it
    if (id && !out.has(kind + id)) out.set(kind + id, { id, kind });
  }
  return [...out.values()];
}
/** "" when nothing was cut off. */
export const cutText = (text: string): string => parseRefs(text, MAX_REFS + 1).length > MAX_REFS ? `Only the first ${MAX_REFS} were taken.` : "";
