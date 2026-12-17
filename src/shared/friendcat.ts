// Pure logic of friend categorizing (setting friends.categorize): the filter and sort of the native Friends grid, and the per-account
// friend data in the settings export (pins + categories store). No DOM, no network, no chrome.*: unit tested in test/unit/friendcat.test.mjs.
// The data itself lives in the existing per-account stores: pins `roxtra.friends.pins@<id>` (number[]), categories `roxtra.tags.cats@<id>`
// (CategoryState from usertags.ts, which also holds the built-in Best friend and the Titles).
import { storageKeys } from "./accounts";
import { BEST_ID, MAX_CATS, isBest, normalizeCats, type Category, type CategoryState } from "./usertags";
import { parseScoped, validUserId, type Area } from "./userScope";

// ── Filter + sort of the Friends grid ────────────────────────────────────────
export type PresenceKind = "ingame" | "studio" | "online" | "offline";
/** One card of Roblox's grid as the logic sees it. `idx` = its position in Roblox's own order. */
export type Card = { id: number; name: string; idx: number; banned: boolean };
export type FilterKey = "all" | "pinned" | "best" | "online" | "ingame" | "trusted" | "banned" | `cat:${string}`;
export type SortKey = "pinned" | "name" | "recent";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "pinned", label: "Pinned first" }, { key: "name", label: "Name" }, { key: "recent", label: "Recently online" },
];
/** `trusted`: ids of your Trusted friends once loaded (null = not asked yet, never a guess). */
export type Data = { pins: number[]; cats: CategoryState; presence: Map<number, PresenceKind> | null; trusted?: Set<number> | null };

/** Filters and sorts that need presence (one batched presence call the first time one of them is used). */
export const needsPresence = (key: FilterKey, sort: SortKey): boolean => key === "online" || key === "ingame" || sort === "recent";

/** A stored or clicked key that still makes sense: a category that was deleted falls back to "all". */
export function validKey(key: string, cats: CategoryState): FilterKey {
  if (["all", "pinned", "best", "online", "ingame", "trusted", "banned"].includes(key)) return key as FilterKey;
  if (key.startsWith("cat:") && cats.defs.some((d) => `cat:${d.id}` === key)) return key as FilterKey;
  return "all";
}

const online = (p: PresenceKind | undefined) => p === "online" || p === "ingame" || p === "studio";
export const isOnline = online;
/** Does this card pass the filter? Presence filters pass nobody until presence is known (never a guess). */
export function matches(c: Card, key: FilterKey, d: Data): boolean {
  switch (key) {
    case "all": return true;
    case "pinned": return d.pins.includes(c.id);
    case "best": return isBest(d.cats, c.id);
    case "banned": return c.banned;
    case "online": return online(d.presence?.get(c.id));
    case "ingame": return d.presence?.get(c.id) === "ingame";
    case "trusted": return !!d.trusted?.has(c.id);
    default: return (d.cats.assign[c.id] ?? []).includes(key.slice(4));
  }
}

/** How many cards pass each filter. Presence counts are absent until presence is known. */
export function countAll(cards: Card[], d: Data): Partial<Record<FilterKey, number>> {
  const keys: FilterKey[] = ["all", "pinned", "best", "banned", ...d.cats.defs.map((c) => `cat:${c.id}` as FilterKey)];
  if (d.presence) keys.push("online", "ingame");
  if (d.trusted) keys.push("trusted");
  const out: Partial<Record<FilterKey, number>> = {};
  for (const k of keys) out[k] = cards.filter((c) => matches(c, k, d)).length;
  return out;
}

const PRES_RANK: Record<PresenceKind, number> = { ingame: 0, studio: 1, online: 2, offline: 3 };
const byName = (a: Card, b: Card) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) || a.idx - b.idx;

/** Visual order and visibility for every card: `order` = CSS order value (0..n-1, every card gets one), `hidden` = cards the filter hides.
 *  pinned: pinned friends first in the order they were pinned, everyone else in Roblox's order. name: A-Z (ties: Roblox's order).
 *  recent: in a game, in Studio, online, then offline; unknown presence last; ties in Roblox's order. Never mutates its input. */
export function plan(cards: Card[], d: Data, key: FilterKey, sort: SortKey): { order: Map<number, number>; hidden: Set<number> } {
  const list = [...cards];
  if (sort === "name") list.sort(byName);
  else if (sort === "recent") list.sort((a, b) => (PRES_RANK[d.presence?.get(a.id) ?? "offline"] + (d.presence?.has(a.id) ? 0 : 1)) - (PRES_RANK[d.presence?.get(b.id) ?? "offline"] + (d.presence?.has(b.id) ? 0 : 1)) || a.idx - b.idx);
  else {
    const pin = (c: Card) => { const i = d.pins.indexOf(c.id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
    list.sort((a, b) => pin(a) - pin(b) || a.idx - b.idx);
  }
  const order = new Map<number, number>();
  list.forEach((c, i) => order.set(c.id, i));
  const hidden = new Set(cards.filter((c) => !matches(c, key, d)).map((c) => c.id));
  return { order, hidden };
}

// ── Trusted friends ──────────────────────────────────────────────────────────
/** Ids out of a Trusted-friends answer. Read tolerantly: `{data:[{id|userId|targetId}]}` or a bare array of ids/rows. Null = the answer
 *  is not a list at all (so the filter says "could not load" instead of showing an empty, wrong result). */
export function parseTrusted(json: unknown): Set<number> | null {
  const list = Array.isArray(json) ? json : (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(list)) return null;
  const out = new Set<number>();
  for (const r of list) {
    const v = typeof r === "number" ? r : (r as { id?: unknown; userId?: unknown; targetId?: unknown } | null)?.id ?? (r as { userId?: unknown } | null)?.userId ?? (r as { targetId?: unknown } | null)?.targetId;
    const id = validUserId(typeof v === "number" ? v : NaN);
    if (id) out.add(id);
  }
  return out;
}

// ── Pins (same rules as the Home row and the friend tools) ───────────────────
export function cleanPins(v: unknown): number[] {
  const out: number[] = [];
  for (const x of Array.isArray(v) ? v : []) { const n = validUserId(typeof x === "number" ? x : NaN); if (n && !out.includes(n)) out.push(n); }
  return out;
}

// ── Settings export: every account's friend data on this device ─────────────
export const FRIEND_DATA_KEY = "roxtra.friendData";
const PINS = "roxtra.friends.pins", CATS = "roxtra.tags.cats";
export const FRIEND_BASES = [PINS, CATS] as const;

export async function readFriendData(area: Area) {
  const keys = (await storageKeys(area)).filter((k) => {
    const p = parseScoped(k);
    return p && (FRIEND_BASES as readonly string[]).includes(p.base);
  });
  return area.get(keys);
}

export const MAX_EXPORT_ACCOUNTS = 50;
export type FriendExport = { v: 1; accounts: Record<string, { pins?: number[]; cats?: CategoryState }> };

/** The per-account pins and categories of every account (scoped keys only; unscoped legacy keys are not
 *  exported, they migrate to their owner on first use). Null when there is nothing worth exporting. */
export function collectFriendData(all: Record<string, unknown>): FriendExport | null {
  const accounts: FriendExport["accounts"] = {};
  for (const [k, v] of Object.entries(all)) {
    const p = parseScoped(k);
    if (!p || !(FRIEND_BASES as readonly string[]).includes(p.base)) continue;
    const a = (accounts[p.userId] ??= {});
    if (p.base === PINS) { const pins = cleanPins(v); if (pins.length) a.pins = pins; }
    else { const c = normalizeCats(v); if (c.defs.length || Object.keys(c.assign).length || c.titles) a.cats = c; }
  }
  for (const id of Object.keys(accounts)) if (!accounts[id].pins && !accounts[id].cats) delete accounts[id];
  const ids = Object.keys(accounts).slice(0, MAX_EXPORT_ACCOUNTS);
  return ids.length ? { v: 1, accounts: Object.fromEntries(ids.map((i) => [i, accounts[i]])) } : null;
}

/** Pins already here keep their order; pins from the file that are new are added after them. */
export const mergePins = (cur: number[], inc: number[]): number[] => [...cur, ...inc.filter((p) => !cur.includes(p))];

/** Merges an imported categories store into the current one. Nothing here is lost: categories match by name (any case; the file's colour
 *  does not override), new ones are added up to the cap (an id already taken by another category gets a new suffix), assignments are a union
 *  (Best friend included), and a Title already set here wins over the file's. */
export function mergeCats(curRaw: CategoryState, incRaw: CategoryState): CategoryState {
  const cur = normalizeCats(curRaw), inc = normalizeCats(incRaw);
  const defs: Category[] = [...cur.defs];
  const map = new Map<string, string>([[BEST_ID, BEST_ID]]);
  for (const d of inc.defs) {
    const same = defs.find((x) => x.name.toLowerCase() === d.name.toLowerCase());
    if (same) { map.set(d.id, same.id); continue; }
    if (defs.length >= MAX_CATS) continue;
    let id = d.id;
    for (let i = 2; defs.some((x) => x.id === id); i++) id = `${d.id}-${i}`;
    defs.push({ ...d, id }); map.set(d.id, id);
  }
  const assign: Record<string, string[]> = {};
  for (const [u, l] of Object.entries(cur.assign)) assign[u] = [...l];
  for (const [u, l] of Object.entries(inc.assign)) {
    const add = l.map((c) => map.get(c)).filter((c): c is string => !!c);
    const have = assign[u] ?? [];
    const next = [...have, ...add.filter((c) => !have.includes(c))];
    if (next.length) assign[u] = next;
  }
  return normalizeCats({ defs, assign, titles: { ...(inc.titles ?? {}), ...(cur.titles ?? {}) } });
}

/** What to write so the file's friend data is merged into this device. `have` = the current values of the keys involved (or a full dump).
 *  Accounts are matched by id; nothing is ever written for another account than the one the file names, and invalid ids are skipped. */
export function mergeFriendData(have: Record<string, unknown>, file: unknown): { set: Record<string, unknown>; accounts: number } {
  const set: Record<string, unknown> = {};
  const f = file as Partial<FriendExport> | null;
  if (!f || typeof f !== "object" || f.v !== 1 || !f.accounts || typeof f.accounts !== "object" || Array.isArray(f.accounts)) return { set, accounts: 0 };
  let accounts = 0;
  for (const [raw, entry] of Object.entries(f.accounts).slice(0, MAX_EXPORT_ACCOUNTS)) {
    const id = /^[1-9]\d{0,14}$/.test(raw) ? validUserId(raw) : null;
    if (id === null || !entry || typeof entry !== "object") continue;
    const e = entry as { pins?: unknown; cats?: unknown };
    let touched = false;
    const inPins = cleanPins(e.pins);
    if (inPins.length) {
      const cur = cleanPins(have[`${PINS}@${id}`]);
      const next = mergePins(cur, inPins);
      if (next.length !== cur.length) { set[`${PINS}@${id}`] = next; touched = true; }
    }
    if (e.cats && typeof e.cats === "object") {
      const cur = normalizeCats(have[`${CATS}@${id}`]);
      const next = mergeCats(cur, e.cats as CategoryState);
      if (JSON.stringify(next) !== JSON.stringify(cur)) { set[`${CATS}@${id}`] = next; touched = true; }
    }
    if (touched) accounts++;
  }
  return { set, accounts };
}
