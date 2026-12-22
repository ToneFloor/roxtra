// The lists on the Activity page: what a stored entry may look like, and the limits. Pure. discover-chat's worker writes the log and the
// alerts and keeps the same rules; when its public.ts offers them, these copies go (docs/rewrite/areas/settings-ui.md, "Needs").
export const K = { log: "rx.nt.log", alerts: "rx.nt.alerts", friends: "rx.nt.friends", items: "rx.nt.items", creators: "rx.nt.creators", pins: "roxtra.friends.pins" } as const;
export const NAMES = "rx.nt.names";
export const MAX_FRIENDS = 50, MAX_CREATORS = 10, MAX_ITEMS = 20, MAX_NAMES = 300;
const DAY = 86_400_000;

export type Row = { t: number; id: number; n: string; u: string; k: "online" | "game"; g: string; rp: number };
export type ItemType = "Asset" | "Bundle";
export type Alert = { t: number; id: number; type: ItemType; name: string; message: string };
export type Watch = { id: number; type: ItemType; name: string; target: number | null; added: number };
export type CreatorType = "User" | "Group";
export type Creator = { id: number; type: CreatorType; name: string; added: number };
export type Name = { n: string; u: string };
/** The reason is for the user. Nothing was changed. */
export class Refused extends Error {}

const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : []).filter((r) => !!r && typeof r === "object" && !Array.isArray(r));
const id = (v: unknown): number => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0;
const plain = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
const time = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
export const keyOf = (x: { id: number; type: string }): string => `${x.type}:${x.id}`;
/** Good entries, each once, at most `max`. */
function clean<T extends { id: number }>(v: unknown, max: number, make: (r: Record<string, unknown>, id: number) => T | null, key: (x: T) => string): T[] {
  const out = new Map<string, T>();
  for (const r of rows(v)) { const n = id(r["id"]), x = n ? make(r, n) : null; if (x && out.size < max && !out.has(key(x))) out.set(key(x), x); }
  return [...out.values()];
}

/** Newest first. */
export const logOf = (v: unknown): Row[] => rows(v).flatMap((r): Row[] => id(r["id"]) && time(r["t"]) ? [{ t: time(r["t"]), id: id(r["id"]), n: plain(r["n"], 80), u: plain(r["u"], 80), k: r["k"] === "game" ? "game" : "online", g: plain(r["g"], 120), rp: id(r["rp"]) }] : []).sort((a, b) => b.t - a.t);
export function searchLog(list: readonly Row[], query: string): readonly Row[] {
  const q = query.trim().toLowerCase();
  return q ? list.filter((r) => [r.n, r.u, r.g].some((s) => s.toLowerCase().includes(q))) : list;
}
/** The last 100 of the last 30 days. */
export const alertsOf = (v: unknown, now: number): Alert[] => rows(v).filter((r): r is Alert => time(r["t"]) >= now - 30 * DAY && time(r["t"]) <= now + 60_000 && !!id(r["id"]) && (r["type"] === "Asset" || r["type"] === "Bundle") && typeof r["name"] === "string" && typeof r["message"] === "string").slice(0, 100);
export const itemsOf = (v: unknown): Watch[] => clean<Watch>(v, MAX_ITEMS, (r, n) => ({ id: n, type: r["type"] === "Bundle" ? "Bundle" : "Asset", name: plain(r["name"], 120) || `Item ${n}`, target: typeof r["target"] === "number" && r["target"] >= 0 && Number.isFinite(r["target"]) ? r["target"] : null, added: time(r["added"]) }), keyOf);
export const creatorsOf = (v: unknown): Creator[] => clean<Creator>(v, MAX_CREATORS, (r, n) => ({ id: n, type: r["type"] === "Group" ? "Group" : "User", name: plain(r["name"], 80), added: time(r["added"]) }), keyOf);
export const idsOf = (v: unknown): number[] => [...new Set((Array.isArray(v) ? v : []).map(id).filter(Boolean))];
/** Who is watched: the chosen ones first, then the pinned ones when they count too. */
export const watched = (chosen: readonly number[], pins: readonly number[], usePins: boolean): number[] => [...new Set([...chosen, ...(usePins ? pins : [])])].slice(0, MAX_FRIENDS);

export const namesOf = (v: unknown): Record<string, Name> => v && typeof v === "object" ? Object.fromEntries(Object.entries(v).flatMap(([k, x]) => x && typeof x === "object" ? [[k, { n: plain((x as Name).n, 80), u: plain((x as Name).u, 80) }]] : [])) : {};
/** Friends lists answer with empty names since 2026-12: an empty one never replaces a name we know. The oldest go first when there are too many. */
export function addNames(have: Record<string, Name>, more: readonly { id: number; n: string; u: string }[]): Record<string, Name> {
  const out = { ...have };
  for (const { id: k, n, u } of more) if (n || u) out[k] = { n: n || u, u: u || out[k]?.u || "" };
  return Object.fromEntries(Object.entries(out).slice(-MAX_NAMES));
}

/** What someone typed as a target price. "": any drop. A text that is no price is refused, never read as "any drop". */
export function targetOf(text: string): number | null {
  const t = text.trim().replace(/[\s,]/g, "");
  if (!t) return null;
  if (!/^\d{1,12}$/.test(t)) throw new Refused("Type a whole number of Robux, or leave it empty for any drop.");
  return Number(t);
}
/** A bare id counts as `type`; a roblox.com profile or community link says itself what it is. */
export function parseCreator(text: string, type: CreatorType): { id: number; type: CreatorType } | null {
  const t = text.trim(), m = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(users|communities|groups)\/(\d{1,15})(?:[/?#]|$)/i.exec(t);
  const n = Number(m ? m[2] : /^\d{1,15}$/.test(t) ? t : 0);
  return n > 0 ? { id: n, type: m ? (m[1]!.toLowerCase() === "users" ? "User" : "Group") : type } : null;
}

// ── one change each, to the list that is stored at that moment ──
export function addFriend(chosen: readonly number[], pins: readonly number[], usePins: boolean, who: number): number[] {
  if (chosen.includes(who)) return [...chosen];
  if (watched(chosen, pins, usePins).length >= MAX_FRIENDS) throw new Refused(`At most ${MAX_FRIENDS} friends`);
  return [...chosen, who];
}
export function addCreator(list: readonly Creator[], c: Creator): Creator[] {
  if (list.some((x) => keyOf(x) === keyOf(c))) throw new Refused("Already watching that creator.");
  if (list.length >= MAX_CREATORS) throw new Refused(`At most ${MAX_CREATORS} creators.`);
  return [...list, c];
}
/** Put a removed entry back where it was, unless it is there again or the list has filled up. */
export function putBack<T>(list: readonly T[], x: T, at: number, max: number, same: (a: T) => boolean): T[] {
  if (list.some(same)) return [...list];
  if (list.length >= max) throw new Refused("There is no room for it any more.");
  return [...list.slice(0, at), x, ...list.slice(at)];
}
