// The Communities list tools: facts per community, pins, sort, search. No page, no storage.
import type { Row } from "./folders";
import { count, hasWords, id, isObj, obj, rows, str } from "./parse";

export const PREFS_KEY = "rx.groups.list"; // per account
export const MAX_PINS = 50;

export type Mine = { readonly id: number; readonly name: string; /** null: Roblox did not say. */ readonly members: number | null; readonly rank: number; readonly role: string; /** null: Roblox gave neither a rank nor an owner. */ readonly owned: boolean | null };
/** groups/v1/users/{id}/groups/roles: every community of the viewer. */
export function parseMine(raw: unknown, userId: number): Map<number, Mine> {
  const out = new Map<number, Mine>();
  for (const r of rows(raw)) {
    const g = obj(r["group"]), role = obj(r["role"]), gid = id(g["id"]), owner = obj(g["owner"]), said = count(role["rank"]), rank = said ?? 0, boss = id(owner["userId"] ?? owner["id"]);
    if (!gid || out.has(gid)) continue;
    out.set(gid, { id: gid, name: str(g["name"]) || `Community ${gid}`, members: count(g["memberCount"]), rank, role: str(role["name"]), owned: rank === 255 || (userId > 0 && boss === userId) || (said === null && !boss ? null : false) });
  }
  return out;
}
/** Owned first, then by rank and name. */
export const ownedFirst = (all: Iterable<Mine>): Mine[] => [...all].sort((a, b) => Number(b.owned) - Number(a.owned) || b.rank - a.rank || a.name.localeCompare(b.name));

const SORTS = ["default", "name", "members", "role"] as const;
export type Sort = (typeof SORTS)[number];
export type Prefs = { readonly v: 1; readonly pins: readonly number[]; readonly sort: Sort; readonly ownedFirst: boolean; readonly compact: boolean };
export function cleanPrefs(raw: unknown): Prefs {
  const r = isObj(raw) ? raw : {}, pins = [...new Set((Array.isArray(r["pins"]) ? r["pins"] : []).map(id))].filter(Boolean).slice(0, MAX_PINS);
  return { v: 1, pins, sort: SORTS.find((s) => s === r["sort"]) ?? "default", ownedFirst: r["ownedFirst"] === true, compact: r["compact"] === true };
}
/** A full list stays as it is: no pin is dropped, and none is taken in silence (the caller says so). */
export const togglePin = (p: Prefs, gid: number): Prefs => p.pins.length >= MAX_PINS && !p.pins.includes(gid) ? p : cleanPrefs({ ...p, pins: p.pins.includes(gid) ? p.pins.filter((x) => x !== gid) : [...p.pins, gid] });
/** Nothing changes the order Roblox, or the folders, draw. */
export const keepsOrder = (p: Prefs): boolean => p.sort === "default" && !p.ownedFirst && !p.pins.length;
/** Dragging changes "Your order", so it only works while that is what is shown. */
export const canDrag = (p: Prefs): boolean => p.sort === "default" && !p.ownedFirst;

export type Placed = Row & { readonly pinned?: boolean };
/** Pins first, out of their folder. Then the folder rows where they are, and between them each run of communities sorted on its own. */
export function arrange(list: readonly Row[], info: ReadonlyMap<number, Mine>, p: Prefs): Placed[] {
  const items = new Set(list.flatMap((r) => (r.kind === "item" ? [r.id] : []))), pins = p.pins.filter((x) => items.has(x)), out: Placed[] = pins.map((x) => ({ kind: "item", id: x, folder: null, pinned: true }));
  const name = (g?: Mine) => g?.name ?? "", byName = (a?: Mine, b?: Mine) => name(a).localeCompare(name(b), undefined, { sensitivity: "base" });
  const order = (a?: Mine, b?: Mine): number => (p.ownedFirst ? Number(!!b?.owned) - Number(!!a?.owned) : 0)
    || (p.sort === "name" ? byName(a, b) : p.sort === "members" ? (b?.members ?? -1) - (a?.members ?? -1) : p.sort === "role" ? (b?.rank ?? 0) - (a?.rank ?? 0) || byName(a, b) : 0);
  let run: Extract<Row, { kind: "item" }>[] = [];
  const flush = () => { out.push(...run.sort((a, b) => order(info.get(a.id), info.get(b.id)))); run = []; }; // sort is stable: equals keep their order
  for (const r of list) {
    if (r.kind === "folder") { flush(); out.push(r); }
    else if (!pins.includes(r.id)) { if (run[0] && run[0].folder !== r.folder) flush(); run.push(r); }
  }
  flush();
  return out;
}
export const matches = hasWords;

/** Roblox's Configure sections, for communities you own. */
export const quickLinks = (gid: number) => [
  ["Configure", `/communities/configure?id=${gid}`], ["Revenue", `/communities/configure?id=${gid}#!/revenue/summary`],
  ["Members", `/communities/configure?id=${gid}#!/members`], ["Audit log", `/communities/configure?id=${gid}#!/auditLog`],
] as const;
