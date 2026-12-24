// The lists on the Activity page: what a stored entry may look like, and the limits. Pure.
export const K = { log: "rx.nt.log", alerts: "rx.nt.alerts", friends: "rx.nt.friends", items: "rx.nt.items", creators: "rx.nt.creators", pins: "roxtra.friends.pins" } as const;
export const NAMES = "rx.nt.names";
export const MAX_FRIENDS = 50, MAX_CREATORS = 10, MAX_ITEMS = 20, MAX_NAMES = 300;

export type Row = { t: number; id: number; n: string; u: string; k: "online" | "game"; g: string; rp: number };
export type ItemType = "Asset" | "Bundle";
export type Alert = { t: number; id: number; type: ItemType; name: string; message: string };
export type Watch = { id: number; type: ItemType; name: string; target: number | null; added: number };
export type CreatorType = "User" | "Group";
export type Creator = { id: number; type: CreatorType; name: string; added: number };
export type Name = { n: string; u: string };
/** The reason is for the user. Nothing was changed. */
export class Refused extends Error {}

export const keyOf = (x: { id: number; type: string }): string => `${x.type}:${x.id}`;
// ── reading what is stored: broken entries are skipped, nothing throws ──
const DAY = 86_400_000, ALERT_DAYS = 30, MAX_ALERTS = 100, AHEAD = 2 * 60_000; // AHEAD: a clock that was set back a little
const LAST_DATE = 8.64e15; // a later time makes `new Date(t).toISOString()` throw
type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObj) : []);
const idOf = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) > 0 ? v as number : 0);
const timeOf = (v: unknown): number => (typeof v === "number" && v > 0 && v <= LAST_DATE ? v : 0);
const line = (v: unknown, max = 100): string => (typeof v === "string" ? v.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim().slice(0, max) : "");
/** Each type and id once, the first counts. */
function once<T extends { id: number; type: string }>(list: readonly T[], max: number): T[] {
  const had = new Set<string>();
  return list.filter((x) => x.id > 0 && !had.has(keyOf(x)) && had.add(keyOf(x))).slice(0, max);
}

/** Newest first; stored is oldest first. */
export const logOf = (v: unknown): Row[] => rows(v)
  .map((r): Row => ({ t: timeOf(r["t"]), id: idOf(r["id"]), n: line(r["n"]), u: line(r["u"]), k: r["k"] === "game" ? "game" : "online", g: line(r["g"]), rp: idOf(r["rp"]) }))
  .filter((r) => r.id && r.t).reverse().sort((a, b) => b.t - a.t);
export const alertsOf = (v: unknown, now: number): Alert[] => rows(v).flatMap((r): Alert[] => {
  const t = timeOf(r["t"]), id = idOf(r["id"]), { type, name, message } = r;
  if (!id || (type !== "Asset" && type !== "Bundle") || typeof name !== "string" || typeof message !== "string" || !t || t < now - ALERT_DAYS * DAY || t > now + AHEAD) return [];
  return [{ t, id, type, name: line(name), message: line(message, 300) }];
}).slice(0, MAX_ALERTS);
export const itemsOf = (v: unknown): Watch[] => once(rows(v).map((r): Watch => {
  const id = idOf(r["id"]), target = r["target"];
  return { id, type: r["type"] === "Bundle" ? "Bundle" : "Asset", name: line(r["name"]) || `Item ${id}`, target: typeof target === "number" && Number.isFinite(target) && target >= 0 ? target : null, added: timeOf(r["added"]) };
}), MAX_ITEMS);
export const creatorsOf = (v: unknown): Creator[] => once(rows(v).map((r): Creator => ({ id: idOf(r["id"]), type: r["type"] === "Group" ? "Group" : "User", name: line(r["name"]), added: timeOf(r["added"]) })), MAX_CREATORS);
export const idsOf = (v: unknown): number[] => (Array.isArray(v) ? [...new Set(v.map(idOf).filter(Boolean))] : []);
export const namesOf = (v: unknown): Record<string, Name> => Object.fromEntries(Object.entries(isObj(v) ? v : {})
  .flatMap(([id, x]) => (String(idOf(Number(id))) === id && isObj(x) ? [[id, { n: line(x["n"]), u: line(x["u"]) }]] : [])));

/** Nothing typed is in every text, so it gives the whole list. */
export function searchLog(list: readonly Row[], query: string): readonly Row[] {
  const typed = query.trim().toLowerCase();
  return list.filter(({ n, u, g }) => `${n}\n${u}\n${g}`.toLowerCase().includes(typed));
}
/** Chosen first, so pins never push one out. */
export const watched = (chosen: readonly number[], pins: readonly number[], usePins: boolean): number[] => [...new Set(usePins ? [...chosen, ...pins] : chosen)].slice(0, MAX_FRIENDS);

/** Without both names an entry changes nothing: Roblox's friends list answers with empty names since December 2026. */
export function addNames(have: Readonly<Record<string, Name>>, more: readonly { id: number; n: string; u: string }[]): Record<string, Name> {
  const all: Record<string, Name> = { ...have }, added = new Set<string>();
  for (const { id, n, u } of more) if (n || u) { all[id] = { n: n || u, u: u || all[id]?.u || "" }; added.add(String(id)); }
  // the added ones first: an object keeps ids sorted by number, so cutting it could drop one of them
  return Object.fromEntries([...new Set([...added, ...Object.keys(all)])].slice(0, MAX_NAMES).map((id) => [id, all[id]!]));
}

// ── what the user types ──
/** null: any drop. Commas and spaces only between thousands: "12,5" is how many countries write 12.5, and "0,500" is a half. */
export function targetOf(text: string): number | null {
  const s = text.trim();
  if (!s) return null;
  if (!/^(?:\d{1,12}|[1-9]\d{0,2}([,\s])\d{3}(?:\1\d{3}){0,2})$/.test(s)) throw new Refused("The price has to be a whole number of Robux. An empty field means any drop.");
  return Number(s.replace(/[,\s]/g, ""));
}
const KINDS = new Map<string, CreatorType>([["users", "User"], ["communities", "Group"], ["groups", "Group"]]);
/** A bare id is of the `type` given. A link says itself what it is. */
export function parseCreator(text: string, type: CreatorType): { id: number; type: CreatorType } | null {
  const typed = text.trim().toLowerCase(), read = (id = ""): number => (/^\d{1,15}$/.test(id) ? Number(id) : 0);
  if (read(typed)) return { id: read(typed), type };
  // by hand: `URL` would also take "x@roblox.com" and "/a/../users/5"
  const [host = "", ...path] = typed.replace(/^https?:\/\//, "").replace(/[?#].*$/s, "").split("/");
  if (!/^[a-z\d.-]+$/.test(host) || !`.${host}`.endsWith(".roblox.com") || `.${host}`.includes("..")) return null;
  if (/^[a-z]{2,3}(-[a-z\d]{2,4})?$/.test(path[0] ?? "")) path.shift(); // the language
  const kind = KINDS.get(path[0] ?? ""), id = read(path[1]);
  return kind && id ? { id, type: kind } : null;
}

// ── one change each, to the list that is stored at that moment ──
export function addFriend(chosen: readonly number[], pins: readonly number[], usePins: boolean, who: number): number[] {
  if (chosen.includes(who)) return [...chosen];
  if (watched(chosen, pins, usePins).length >= MAX_FRIENDS) throw new Refused(`At most ${MAX_FRIENDS} friends`);
  return [...chosen, who];
}
export function addCreator(list: readonly Creator[], c: Creator): Creator[] {
  if (list.some((x) => keyOf(x) === keyOf(c))) throw new Refused("Already watching that creator");
  if (list.length >= MAX_CREATORS) throw new Refused(`At most ${MAX_CREATORS} creators.`);
  return [...list, c];
}
/** Undo: `x` goes back to its old place `at`, or to the end of a list that got shorter. */
export function putBack<T>(list: readonly T[], x: T, at: number, max: number, same: (x: T) => boolean): T[] {
  const next = [...list];
  if (next.some(same)) return next; // Undo pressed twice
  if (next.length >= max) throw new Refused(`No room to put it back: the list holds at most ${max}. Remove one first.`);
  next.splice(at, 0, x); // past the end: at the end
  return next;
}
