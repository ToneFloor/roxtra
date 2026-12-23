// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. (new releases of watched creators)
// Watched items and creators: the lists, price changes and new releases. No chrome.*, no network.
import { isObj } from "../lists/clean";
import { DAY, LOG_DAYS, noteId, plain, posInt, price, robux, rowsOf, type Note } from "./model";

export const MAX_ITEMS = 20, MAX_CREATORS = 10, MAX_KNOWN = 100, MAX_ALERTS = 100, TTL_RELEASE = 7 * DAY;
export type ItemType = "Asset" | "Bundle";
export type Watch = { id: number; type: ItemType; name: string; target: number | null; added: number };
export type CreatorType = "User" | "Group";
export type Creator = { id: number; type: CreatorType; name: string; added: number };
export type Refusal = "full" | "dup" | "bad";
export type Changed<T> = { list: T[]; ok: boolean; reason?: Refusal };

export const itemKey = (w: { id: number; type: ItemType }): string => `${w.type}:${w.id}`;
export const creatorKey = (c: { id: number; type: CreatorType }): string => `${c.type}:${c.id}`;
const typeOf = (v: unknown): ItemType => v === "Bundle" || v === 2 ? "Bundle" : "Asset"; // Roblox also says AvatarAsset, or a number

function clean<T>(raw: unknown, max: number, key: (t: T) => string, read: (r: Record<string, unknown>, id: number) => T): T[] {
  const out = new Map<string, T>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const id = isObj(r) ? posInt(r["id"]) : 0;
    if (!id || out.size >= max) continue;
    const made = read(r, id);
    if (!out.has(key(made))) out.set(key(made), made);
  }
  return [...out.values()];
}
const time = (v: unknown) => typeof v === "number" ? v : 0;
export const cleanWatches = (raw: unknown): Watch[] => clean<Watch>(raw, MAX_ITEMS, itemKey, (r, id) => ({ id, type: r["type"] === "Bundle" ? "Bundle" : "Asset", name: plain(r["name"], 120) || `Item ${id}`, target: price(r["target"]), added: time(r["added"]) }));
export const cleanCreators = (raw: unknown): Creator[] => clean<Creator>(raw, MAX_CREATORS, creatorKey, (r, id) => ({ id, type: r["type"] === "Group" ? "Group" : "User", name: plain(r["name"], 80), added: time(r["added"]) }));

function add<T>(list: T[], one: T | null, key: (t: T) => string, max: number): Changed<T> {
  const reason = !one ? "bad" : list.some((x) => key(x) === key(one)) ? "dup" : list.length >= max ? "full" : null;
  return reason || !one ? { list, ok: false, reason: reason ?? "bad" } : { list: [...list, one], ok: true };
}
export const addWatch = (list: Watch[], w: Omit<Watch, "added">, now: number): Changed<Watch> =>
  add(list, posInt(w.id) ? { id: w.id, type: w.type, name: plain(w.name, 120) || `Item ${w.id}`, target: price(w.target), added: now } : null, itemKey, MAX_ITEMS);
export const removeWatch = (list: readonly Watch[], id: number, type: ItemType): Watch[] => list.filter((x) => x.id !== id || x.type !== type);
export const addCreator = (list: Creator[], c: { id: number; type: CreatorType; name?: string }, now: number): Changed<Creator> =>
  add(list, posInt(c.id) && (c.type === "User" || c.type === "Group") ? { id: c.id, type: c.type, name: plain(c.name, 80), added: now } : null, creatorKey, MAX_CREATORS);
export const removeCreator = (list: readonly Creator[], id: number, type: CreatorType): Creator[] => list.filter((x) => x.id !== id || x.type !== type);

/** A profile or community link, or a bare id (then `fallback` says which kind). */
export function parseCreatorInput(input: string, fallback: CreatorType): { id: number; type: CreatorType } | null {
  const t = input.trim(), link = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(users|communities|groups)\/(\d{1,15})(?:[/?#]|$)/i.exec(t);
  const id = Number(link?.[2] ?? (/^\d{1,15}$/.test(t) ? t : 0));
  return id > 0 ? { id, type: !link ? fallback : link[1]!.toLowerCase() === "users" ? "User" : "Group" } : null;
}

// ── prices ──
export type ItemSnap = { price: number | null; resale: number | null; onSale: boolean };
export type ItemEvent = { kind: "drop" | "onsale" | "resale"; id: number; type: ItemType; name: string; price: number; was: number | null; key: string; ttl: number };
/** One request for all watched items. */
export const itemsBody = (list: readonly Watch[]) => ({ items: list.slice(0, MAX_ITEMS).map((w) => ({ itemType: w.type, id: w.id })) });
export const indexDetails = (v: unknown): Map<string, Record<string, unknown>> => new Map((rowsOf(v) ?? []).filter((d) => posInt(d["id"])).map((d) => [itemKey({ id: d["id"] as number, type: typeOf(d["itemType"]) }), d]));
/** A sold-out collectible and an off-sale item are not on sale. Roblox can give them the price 0, and 0 as the lowest resale price when nobody sells one. */
export function snapOf(d: Record<string, unknown> | undefined): ItemSnap | null {
  if (!d || !["price", "lowestPrice", "isOffSale", "priceStatus"].some((k) => k in d)) return null; // nothing about its sale: not known, never "off sale"
  const now = price(d["price"]) ?? price(d["lowestPrice"]), soldOut = !!d["collectibleItemId"] && (price(d["totalQuantity"]) ?? 0) > 0 && price(d["unitsAvailableForConsumption"]) === 0;
  return { price: now, resale: price(d["lowestResalePrice"]) || null, onSale: d["isOffSale"] !== true && d["priceStatus"] !== "Off Sale" && d["priceStatus"] !== "No Resellers" && !soldOut && now !== null };
}
/** No snapshot yet: a silent baseline. The target counts for both kinds of drop, not for "back on sale". */
export function diffItem(w: Watch, prev: ItemSnap | undefined, cur: ItemSnap): ItemEvent[] {
  if (!prev) return [];
  const wanted = (p: number) => w.target === null || p <= w.target;
  const ev = (kind: ItemEvent["kind"], at: number, was: number | null): ItemEvent => ({ kind, id: w.id, type: w.type, name: w.name, price: at, was, key: `i:${kind}:${itemKey(w)}:${at}`, ttl: DAY });
  const out: ItemEvent[] = [];
  if (cur.onSale && cur.price !== null) {
    if (!prev.onSale) out.push(ev("onsale", cur.price, prev.price));
    else if (prev.price !== null && cur.price < prev.price && wanted(cur.price)) out.push(ev("drop", cur.price, prev.price));
  }
  if (cur.resale !== null && (prev.resale === null || cur.resale < prev.resale) && wanted(cur.resale)) out.push(ev("resale", cur.resale, prev.resale));
  return out;
}

// ── new releases ──
export type Release = { id: number; type: ItemType; name: string; price: number | null; creator: string; created?: number };
export type ReleaseEvent = Release & { key: string; ttl: number };
/** Newest change first, so an old item that was edited is on top too. */
export const creatorSearchUrl = (c: { id: number; type: CreatorType }): string =>
  `https://catalog.roblox.com/v1/search/items/details?Category=All&CreatorTargetId=${c.id}&CreatorType=${c.type}&SortType=3&SortAggregation=5&Limit=30`;
export function parseReleases(v: unknown): Release[] | null {
  const rows = rowsOf(v), out = new Map<string, Release>();
  if (!rows) return null;
  for (const d of rows) {
    const id = posInt(d["id"]), type = typeOf(d["itemType"]), created = typeof d["itemCreatedUtc"] === "string" ? Date.parse(d["itemCreatedUtc"]) : NaN;
    if (id && !out.has(`${type}:${id}`)) out.set(`${type}:${id}`, { id, type, name: plain(d["name"], 120) || `Item ${id}`, price: price(d["price"]) ?? price(d["lowestPrice"]), creator: plain(d["creatorName"], 80), ...(created > 0 ? { created } : {}) });
  }
  return [...out.values()];
}
/** `prev` missing: a silent baseline. An id we don't know is only new when it was made after the creator was added (`since`), or, when
 *  Roblox gives no date, when its number is above every one of its kind we know: an old item that was edited moves up in the answer too. */
export function diffReleases(prev: unknown, rows: readonly Release[], since = 0): { known: string[]; events: ReleaseEvent[] } {
  const key = (r: Release) => `${r.type === "Bundle" ? "b" : "a"}${r.id}`, had = Array.isArray(prev) ? prev.filter((v) => typeof v === "string") : null;
  const known = [...new Set([...rows.map(key), ...(had ?? [])])].slice(0, MAX_KNOWN);
  if (!had) return { known, events: [] };
  const top = (r: Release) => Math.max(0, ...had.filter((k) => k[0] === key(r)[0]).map((k) => Number(k.slice(1)) || 0));
  return { known, events: rows.filter((r) => !had.includes(key(r)) && (r.created && since ? r.created > since : r.id > top(r))).map((r) => ({ ...r, key: `r:${r.type}:${r.id}`, ttl: TTL_RELEASE })) };
}

// ── what the Activity page lists ──
export type ItemAlert = { t: number; id: number; type: ItemType; name: string; message: string };
export const itemAlerts = (raw: unknown, now: number): ItemAlert[] => (Array.isArray(raw) ? raw : []).filter((r): r is ItemAlert => isObj(r) && typeof r["t"] === "number" && r["t"] >= now - LOG_DAYS * DAY && r["t"] <= now + 60_000
  && posInt(r["id"]) > 0 && (r["type"] === "Asset" || r["type"] === "Bundle") && typeof r["name"] === "string" && typeof r["message"] === "string").slice(0, MAX_ALERTS);

const from = (e: { type: ItemType; id: number }, now: number) => noteId(e.type === "Bundle" ? "b" : "i", e.id, now);
export function itemNote(e: ItemEvent, now: number): Note {
  const was = e.was === null ? "" : ` (was ${robux(e.was)})`;
  return { id: from(e, now), title: e.name, message: e.kind === "onsale" ? `Back on sale for ${robux(e.price)}` : `${e.kind === "drop" ? "Price dropped to" : "New lowest resale:"} ${robux(e.price)}${was}` };
}
export const releaseNote = (e: ReleaseEvent, now: number): Note => ({ id: from(e, now), title: e.name, message: `New release${e.creator ? ` by ${e.creator}` : ""}: ${e.price === null ? "no price" : robux(e.price)}` });
