// Watched items and creators: the lists, what Roblox's answers say about them, and what is news. It only computes; steps.ts asks and shows.
import { isObj, num, posId } from "../lists/clean";
import { DAY, LOG_DAYS, noteId, plain, posInt, price, recent, robux, rowsOf, type Keyed, type Note } from "./model";

export type ItemType = "Asset" | "Bundle";
export type CreatorType = "User" | "Group";
/** `target` null: any drop. */
export type Watch = { id: number; type: ItemType; name: string; target: number | null; added: number };
export type Creator = { id: number; type: CreatorType; name: string; added: number };
export type Refusal = "full" | "dup" | "bad";
export type Changed<T> = { list: T[]; ok: boolean; reason?: Refusal };
export const MAX_ITEMS = 20, MAX_CREATORS = 10, MAX_ALERTS = 100;
/** Several answers of 30, so an item that drops out of one is still known when it comes back. */
export const MAX_KNOWN = 300;
export const TTL_RELEASE = 14 * DAY;
const TTL_ITEM = DAY;

// ── the lists ──
type Row = Record<string, unknown>;
type Which<T extends string> = { id: number; type: T };
/** An asset and a bundle, or a user and a community, may have the same number. */
export const itemKey = ({ id, type }: Which<ItemType>): string => `${type}:${id}`;
export const creatorKey = ({ id, type }: Which<CreatorType>): string => `${type}:${id}`;
const same = (a: Which<string>, b: Which<string>): boolean => a.id === b.id && a.type === b.type;
const itemName = (v: unknown, id: number): string => plain(v) || `Item ${id}`;
const watchOf = (r: Row, id: number): Watch => ({ id, type: r["type"] === "Bundle" ? "Bundle" : "Asset", name: itemName(r["name"], id), target: price(r["target"]), added: num(r["added"]) });
const creatorOf = (r: Row, id: number): Creator => ({ id, type: r["type"] === "Group" ? "Group" : "User", name: plain(r["name"]), added: num(r["added"]) });
/** "dup" before "full": the callers treat "it is there already" as done. */
function add<T extends Which<string>>(list: T[], max: number, r: Row, of: (r: Row, id: number) => T): Changed<T> {
  const refuse = (reason: Refusal): Changed<T> => ({ list, ok: false, reason });
  const id = posInt(r["id"]);
  if (!id) return refuse("bad");
  const entry = of(r, id);
  if (list.some((o) => same(o, entry))) return refuse("dup");
  return list.length < max ? { list: [...list, entry], ok: true } : refuse("full");
}
/** Saved rows go in one by one, by the same rules as a new entry. */
const clean = <T extends Which<string>>(raw: unknown, max: number, of: (r: Row, id: number) => T): T[] =>
  Array.isArray(raw) ? raw.filter(isObj).reduce<T[]>((list, r) => add(list, max, r, of).list, []) : [];
export const cleanWatches = (raw: unknown): Watch[] => clean(raw, MAX_ITEMS, watchOf);
export const cleanCreators = (raw: unknown): Creator[] => clean(raw, MAX_CREATORS, creatorOf);
export const addWatch = (list: Watch[], w: Omit<Watch, "added">, now: number): Changed<Watch> => add(list, MAX_ITEMS, { ...w, added: now }, watchOf);
export const addCreator = (list: Creator[], c: { id: number; type: CreatorType; name?: string }, now: number): Changed<Creator> =>
  c.type === "User" || c.type === "Group" ? add(list, MAX_CREATORS, { ...c, added: now }, creatorOf) : { list, ok: false, reason: "bad" };
export const removeWatch = (list: Watch[], id: number, type: ItemType): Watch[] => list.filter((x) => !same(x, { id, type }));
export const removeCreator = (list: Creator[], id: number, type: CreatorType): Creator[] => list.filter((x) => !same(x, { id, type }));

const KINDS = new Map<string | undefined, CreatorType>([["users", "User"], ["communities", "Group"], ["groups", "Group"]]);
/** What the user pasted: a number (of the kind `fallback`) or a link to a profile or community, which decides the kind itself. */
export function parseCreatorInput(input: string, fallback: CreatorType): { id: number; type: CreatorType } | null {
  const s = input.trim(), bare = posId(s);
  if (bare) return { id: bare, type: fallback };
  const [host = "", ...path] = s.toLowerCase().replace(/^https?:\/\//, "").split("/");
  if (!/^([a-z\d-]+\.)?roblox\.com$/.test(host)) return null;
  if (/^[a-z]{2,3}(-[a-z\d]{2,4})?$/.test(path[0] ?? "")) path.shift(); // the language
  const type = KINDS.get(path[0]), id = posId(path[1]?.split(/[?#]/)[0]);
  return type && id ? { id, type } : null;
}

// ── prices ──
export const itemsBody = (list: readonly Watch[]): { items: { itemType: ItemType; id: number }[] } => ({ items: list.slice(0, MAX_ITEMS).map(({ id, type }) => ({ itemType: type, id })) });
/** Roblox writes the type as a word or a number, and has more words than two. */
const BUNDLE_MARKS = new Set<unknown>(["Bundle", 2]);
const itemOf = (r: Row): Which<ItemType> => ({ id: posInt(r["id"]), type: BUNDLE_MARKS.has(r["itemType"]) ? "Bundle" : "Asset" });
export function indexDetails(v: unknown): Map<string, Row> {
  const byKey = new Map<string, Row>();
  for (const row of rowsOf(v) ?? []) {
    const item = itemOf(row);
    if (item.id) byKey.set(itemKey(item), row);
  }
  return byKey;
}
export type ItemSnap = { price: number | null; resale: number | null; onSale: boolean };
const SALE_FIELDS = ["price", "lowestPrice", "isOffSale", "priceStatus"], NOT_SOLD = new Set<unknown>(["Off Sale", "No Resellers"]);
/** Nobody can buy it. Roblox still gives a price then, often 0, so 0 alone doesn't mean free. */
function blocked(d: Row): boolean {
  if (d["isOffSale"] === true || NOT_SOLD.has(d["priceStatus"])) return true;
  const limited = d["collectibleItemId"] && price(d["totalQuantity"]); // 0 or none: no fixed number of copies
  return !!limited && d["unitsAvailableForConsumption"] === 0;
}
/** null: not known. Never "off sale" then: the next full answer would be told as "on sale". */
export function snapOf(d: Record<string, unknown> | undefined): ItemSnap | null {
  if (!d || SALE_FIELDS.every((k) => !(k in d))) return null;
  const cost = [d["price"], d["lowestPrice"]].map(price).find((p) => p !== null) ?? null;
  return { price: cost, resale: price(d["lowestResalePrice"]) || null, onSale: cost !== null && !blocked(d) };
}

export type ItemEvent = { kind: "drop" | "onsale" | "resale"; id: number; type: ItemType; name: string; price: number; /** The price before, null when there was none. */ was: number | null; key: string; ttl: number };
export function diffItem(w: Watch, prev: ItemSnap | undefined, cur: ItemSnap): ItemEvent[] {
  const out: ItemEvent[] = [];
  if (!prev) return out;
  const tell = (kind: ItemEvent["kind"], p: number, was: number | null) => out.push({ kind, id: w.id, type: w.type, name: w.name, price: p, was, key: `i:${kind}:${itemKey(w)}:${p}`, ttl: TTL_ITEM });
  const cap = w.target ?? Infinity, was = price(prev.price), resold = price(prev.resale) || null, { resale } = cur;
  const cost = cur.onSale ? cur.price : null;
  if (cost !== null && !prev.onSale) tell("onsale", cost, was);
  else if (cost !== null && cost <= cap && cost < (was ?? 0)) tell("drop", cost, was);
  if (resale !== null && resale <= cap && resale < (resold ?? Infinity)) tell("resale", resale, resold);
  return out;
}
const noteKind = (type: ItemType) => type === "Bundle" ? "b" : "i";
export function itemNote(e: ItemEvent, now: number): Note {
  const to = robux(e.price), from = e.was === null ? "" : ` from ${robux(e.was)}`;
  return {
    id: noteId(noteKind(e.type), e.id, now, e.kind === "resale" ? 1 : undefined), // one look can give a sale and a resale: with the same id the second pop-up would replace the first
    title: e.name,
    message: e.kind === "onsale" ? `On sale now for ${to}.` : e.kind === "drop" ? `Price dropped${from} to ${to}.` : from ? `Lowest resale price fell${from} to ${to}.` : `Lowest resale price is now ${to}.`,
  };
}

// ── new releases ──
/** Sorted by last change: an old item that was edited comes to the top again. */
export const creatorSearchUrl = ({ id, type }: { id: number; type: CreatorType }): string =>
  `https://catalog.roblox.com/v1/search/items/details?Category=All&CreatorTargetId=${id}&CreatorType=${type}&SortType=3&SortAggregation=5&Limit=30`;
/** `created` is missing when Roblox gave no usable date. */
export type Release = { id: number; type: ItemType; name: string; price: number | null; creator: string; created?: number };
export type ReleaseEvent = Release & Keyed;
function releaseOf(r: Row): Release {
  const item = itemOf(r), s = snapOf(r), date = r["itemCreatedUtc"], created = Date.parse(typeof date === "string" ? date : "");
  const dated = created >= 365 * DAY; // the year 1 or 1970 is how servers write "no date"
  // 0 for what nobody can buy is no price
  return { ...item, name: itemName(r["name"], item.id), price: s?.onSale ? s.price : s?.price || null, creator: plain(r["creatorName"]), ...(dated ? { created } : {}) };
}
export function parseReleases(v: unknown): Release[] | null {
  const seen = new Set<string>();
  return rowsOf(v)?.map(releaseOf).filter((x) => x.id > 0 && !seen.has(itemKey(x)) && !!seen.add(itemKey(x))) ?? null;
}
const short = ({ id, type }: Which<ItemType>): string => (type === "Bundle" ? "b" : "a") + id;
/** `since`: nothing made before it is new. `prev` is no list: a silent first look. An empty one is real: the creator had nothing. */
export function diffReleases(prev: unknown, rows: readonly Release[], since = 0): { known: string[]; events: ReleaseEvent[] } {
  const known = new Set(rows.map(short)), old = new Set<string>(), newest = { Asset: 0, Bundle: 0 };
  if (Array.isArray(prev)) for (const x of prev) {
    if (typeof x !== "string" || !/^[ab][1-9]\d*$/.test(x)) continue;
    const type = x.startsWith("b") ? "Bundle" : "Asset";
    newest[type] = Math.max(newest[type], Number(x.slice(1)));
    old.add(x); known.add(x);
  }
  const events: ReleaseEvent[] = [];
  if (Array.isArray(prev)) for (const r of rows) {
    const later = since && r.created !== undefined ? r.created > since : r.id > newest[r.type];
    if (later && !old.has(short(r))) events.push({ ...r, key: `r:${itemKey(r)}`, ttl: TTL_RELEASE });
  }
  return { known: [...known].slice(0, MAX_KNOWN), events };
}
export const releaseNote = (e: ReleaseEvent, now: number): Note => ({
  id: noteId(noteKind(e.type), e.id, now),
  title: e.name,
  message: `${e.creator ? `${e.creator} released a new item.` : "A new item was released."} ${e.price === null ? "No price is given." : `It costs ${robux(e.price)}.`}`,
});

// ── past alerts ──
/** Newest first. */
export type ItemAlert = { t: number; id: number; type: ItemType; name: string; message: string };
export function itemAlerts(raw: unknown, now: number): ItemAlert[] {
  const good = (r: unknown): r is ItemAlert => isObj(r) && recent(r["t"], now, LOG_DAYS * DAY) && posInt(r["id"]) > 0
    && ["Asset", "Bundle"].includes(r["type"] as string) && [r["name"], r["message"]].every((s) => typeof s === "string");
  return Array.isArray(raw) ? raw.filter(good).slice(0, MAX_ALERTS) : [];
}
