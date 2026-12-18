// Communities list tools (option `groups.listTools`): pure logic, unit-tested in test/unit/grouplist.test.mjs.
// Pins, sort, owned-first and search over the rows that shared/groupfolders.ts layoutOf() draws. Saved per account (K_LIST).
import type { Row } from "./groupfolders";

export const K_LIST = "rx.groups.list";
export const MAX_PINS = 50;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export type ListGroup = { id: number; name: string; members: number; rank: number; role: string; owned: boolean };
/** groups.roblox.com/v1/users/{id}/groups/roles -> id -> facts. */
export function parseMyGroups(resp: unknown, userId: number): Map<number, ListGroup> {
  const out = new Map<number, ListGroup>();
  const data = isObj(resp) && Array.isArray(resp.data) ? (resp.data as unknown[]).filter(isObj) : [];
  for (const r of data) {
    const g = isObj(r.group) ? r.group : null, role = isObj(r.role) ? r.role : null;
    const id = posInt(g?.id);
    if (!g || !id || out.has(id)) continue;
    const owner = isObj(g.owner) ? g.owner : null;
    const rank = Number(role?.rank) || 0;
    out.set(id, { id, name: typeof g.name === "string" ? g.name : `Community ${id}`, members: Math.max(0, Number(g.memberCount) || 0), rank,
      role: typeof role?.name === "string" ? role.name : "", owned: rank === 255 || (owner != null && Number(owner.userId ?? owner.id) === userId) });
  }
  return out;
}

export type Sort = "default" | "name" | "members" | "role";
export type Prefs = { v: 1; pins: number[]; sort: Sort; ownedFirst: boolean; compact: boolean };
export const defaultPrefs = (): Prefs => ({ v: 1, pins: [], sort: "default", ownedFirst: false, compact: false });
const SORTS: Sort[] = ["default", "name", "members", "role"];
export function normalizePrefs(raw: unknown): Prefs {
  const r = isObj(raw) ? raw : {};
  const pins: number[] = [];
  for (const p of Array.isArray(r.pins) ? r.pins : []) { const id = posInt(p); if (id && !pins.includes(id) && pins.length < MAX_PINS) pins.push(id); }
  return { v: 1, pins, sort: SORTS.includes(r.sort as Sort) ? (r.sort as Sort) : "default", ownedFirst: r.ownedFirst === true, compact: r.compact === true };
}
export const togglePin = (p: Prefs, id: number): Prefs =>
  normalizePrefs({ ...p, pins: p.pins.includes(id) ? p.pins.filter((x) => x !== id) : [...p.pins, id] });
/** True when nothing changes the order Roblox (or the folders) draw. */
export const keepsOrder = (p: Prefs) => p.sort === "default" && !p.ownedFirst && !p.pins.length;

export type Placed = Row & { pinned?: boolean };
/**
 * Final draw order. Pinned communities come first (in pin order, out of any folder). Then the folder layout, where each run of
 * loose rows and each folder's rows are sorted by `sort` (and owned communities first when asked). Folder rows keep their place.
 * Every community in `rows` appears exactly once.
 */
export function arrange(rows: Row[], info: Map<number, ListGroup>, p: Prefs): Placed[] {
  const here = new Set(rows.flatMap((r) => (r.kind === "item" ? [r.id] : [])));
  const pinned: Placed[] = p.pins.filter((id) => here.has(id)).map((id) => ({ kind: "item", id, folder: null, pinned: true }));
  const pinSet = new Set(pinned.map((r) => (r as { id: number }).id));
  const rest = rows.filter((r) => !(r.kind === "item" && pinSet.has(r.id)));
  const cmp = (a: number, b: number): number => {
    const x = info.get(a), y = info.get(b);
    if (p.ownedFirst) { const o = Number(!!y?.owned) - Number(!!x?.owned); if (o) return o; }
    switch (p.sort) {
      case "name": return (x?.name ?? "").localeCompare(y?.name ?? "", undefined, { sensitivity: "base" });
      case "members": return (y?.members ?? 0) - (x?.members ?? 0);
      case "role": return (y?.rank ?? 0) - (x?.rank ?? 0) || (x?.name ?? "").localeCompare(y?.name ?? "", undefined, { sensitivity: "base" });
      default: return 0;
    }
  };
  const out: Placed[] = [...pinned];
  let run: Extract<Row, { kind: "item" }>[] = [];
  const flush = () => {
    if (!run.length) return;
    const idx = new Map(run.map((r, i) => [r.id, i]));
    out.push(...[...run].sort((a, b) => cmp(a.id, b.id) || idx.get(a.id)! - idx.get(b.id)!));   // stable: ties keep the layout order
    run = [];
  };
  let folder: string | null | undefined;
  for (const r of rest) {
    if (r.kind === "folder") { flush(); folder = r.folder.id; out.push(r); continue; }
    if (r.folder !== folder) { flush(); folder = r.folder; }
    run.push(r);
  }
  flush();
  return out;
}

/** Search: every word of `q` is part of the name (case-insensitive). */
export function matches(name: string, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const n = name.toLowerCase();
  return words.every((w) => n.includes(w));
}

/** 1234 -> "1.2K" members, 2_500_000 -> "2.5M". */
export function shortCount(n: number): string {
  if (!(n >= 1000)) return String(Math.max(0, Math.round(n || 0)));
  const [d, s] = n >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const v = Math.round((n / d) * 10) / 10;
  return v >= 1000 && s === "K" ? "1M" : `${Number.isInteger(v) ? v : v.toFixed(1)}${s}`;
}

/** Quick links of a community the viewer owns (Roblox's Configure page sections). */
export const quickLinks = (id: number) => [
  ["Configure", `/communities/configure?id=${id}`], ["Revenue", `/communities/configure?id=${id}#!/revenue/summary`],
  ["Members", `/communities/configure?id=${id}#!/members`], ["Audit log", `/communities/configure?id=${id}#!/auditLog`],
] as const;
