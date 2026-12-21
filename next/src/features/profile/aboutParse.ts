// Readers for what the About dialog and the community tiles show. Same rules as parse.shared.ts.
// ID check, roles and creator stats are adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { flag, id, obj, rows, text } from "./parse.shared";

export function parseVerified(v: unknown, uid: number): boolean | null {
  const list = rows(v), only = list.length === 1 && list[0]!["userId"] === undefined ? list[0]!["isVerified"] : null; // Roblox leaves the id out when one was asked
  return typeof only === "boolean" ? only : flag(list, uid, "isVerified");
}

// ── communities ──
/** Community id to this person's role there. */
export function parseRoles(v: unknown): Map<number, string> {
  const out = new Map<number, string>();
  for (const r of rows(v)) { const gid = id(obj(r["group"])?.["id"]), name = text(obj(r["role"])?.["name"], 80); if (gid && name && !out.has(gid)) out.set(gid, name); }
  return out;
}
export const communityId = (href: string | null): number | null => id(/^(?:https:\/\/www\.roblox\.com)?(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:communities|groups)\/(\d+)(?:[/?#]|$)/i.exec(href ?? "")?.[1]);
const count = (v: unknown): number => { const n = Number(v); return n > 0 && Number.isFinite(n) ? n : 0; };
/** Communities they own: owner rank, or named as the owner. */
export function parseOwned(v: unknown, uid: number): { count: number; members: number } {
  const own = new Map<number, number>();
  for (const r of rows(v)) {
    const g = obj(r["group"]), gid = id(g?.["id"]), owner = obj(g?.["owner"]);
    if (gid && !own.has(gid) && (obj(r["role"])?.["rank"] === 255 || Number(owner?.["userId"] ?? owner?.["id"]) === uid)) own.set(gid, count(g?.["memberCount"]));
  }
  return { count: own.size, members: [...own.values()].reduce((a, b) => a + b, 0) };
}
export const parseGameIds = (v: unknown): { ids: number[]; next: string } => ({ ids: rows(v).flatMap((g) => id(g["id"]) ?? []), next: text(obj(v)?.["nextPageCursor"], 500) });
export function parseGameStats(v: unknown): { playing: number; visits: number } {
  const list = rows(v), sum = (k: string) => list.reduce((n, g) => n + count(g[k]), 0);
  return { playing: sum("playing"), visits: sum("visits") };
}

// ── words ──
/** 1234 to "1.2K". Rounds up into the next unit: 999,999 is "1M", never "1000K". */
export function compact(n: number): string {
  if (!(n > 0) || !Number.isFinite(n)) return "0";
  let unit = 0, v = n;
  while (unit < 3 && Math.round(v * (unit ? 10 : 1)) / (unit ? 10 : 1) >= 1000) { v /= 1000; unit++; }
  return unit ? `${Math.round(v * 10) / 10}${"KMB"[unit - 1]}` : String(Math.round(v));
}
/** "5m ago"; "" when Roblox does not say (it sends the year 1). */
export function ago(iso: unknown, now: number): string {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  if (!(t > Date.UTC(2006, 0))) return "";
  const s = Math.max(0, Math.floor((now - t) / 1000)), m = Math.floor(s / 60), hr = Math.floor(m / 60), d = Math.floor(hr / 24);
  return s < 60 ? "just now" : m < 60 ? `${m}m ago` : hr < 24 ? `${hr}h ago` : d < 14 ? `${d}d ago` : d < 60 ? `${Math.floor(d / 7)}w ago` : d < 365 ? `${Math.floor(d / 30)}mo ago` : `${Math.floor(d / 365)}y ago`;
}
/** "Last online" as Roblox tells it, "" when it does not. */
export function parseOnline(v: unknown, uid: number, now: number): string {
  const p = rows(v, "userPresences").find((r) => Number(r["userId"]) === uid), kind = p?.["userPresenceType"], where = text(p?.["lastLocation"], 80);
  if (kind === 0) return ago(p?.["lastOnline"], now);
  return kind === 1 ? "Online now" : kind === 2 ? `Online now · ${where ? `Playing ${where}` : "In a game"}` : kind === 3 ? `Online now · ${where ? `In Studio: ${where}` : "In Studio"}` : "";
}

// ── notes ──
export type Notes = Record<string, string>;
export const cleanNote = (v: unknown): string => typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, 256) : "";
export const parseNotes = (v: unknown): Notes => Object.fromEntries(Object.entries(obj(v) ?? {}).map(([k, n]) => [k, cleanNote(n)]).filter(([k, n]) => n && /^\d+$/.test(k!)));
/** A new map with this note; an empty one takes it out. Everybody else's stays. */
export function withNote(map: Notes, uid: number, note: string): Notes {
  const { [uid]: _, ...rest } = map, n = cleanNote(note);
  return n ? { ...rest, [uid]: n } : rest;
}
