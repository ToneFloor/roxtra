// Readers for what the About dialog and the community tiles show. Same rules as parse.shared.ts.
import { ago } from "../../core/format";
import { flag } from "./flag";
import { id, obj, rows, text } from "./parse.shared";

/** Is this person's ID verified? Asked about one person, Roblox may leave the id out of the only row. */
export function parseVerified(v: unknown, uid: number): boolean | null {
  const list = rows(v), only = list.length === 1 ? list[0] : undefined;
  return flag(only && only["userId"] == null ? [{ ...only, userId: uid }] : list, uid, "isVerified");
}

/** Community id to this person's role there. */
export function parseRoles(v: unknown): Map<number, string> {
  const roles = new Map<number, string>();
  for (const r of rows(v)) {
    const group = id(obj(r["group"])?.["id"]), name = text(obj(r["role"])?.["name"], 80).trim(); // again: the cut can end on a space
    if (group && name && !roles.has(group)) roles.set(group, name);
  }
  return roles;
}
/** The community a link points at, with or without a language in front. */
export function communityId(href: string | null): number | null {
  const u = href === null ? null : URL.parse(href, "https://www.roblox.com");
  return u && /^https?:$/.test(u.protocol) && /^(www\.)?roblox\.com$/.test(u.hostname) ? id(/^\/(?:[a-z]{2,3}(?:-[a-z0-9]{2,4})?\/)?(?:communities|groups)\/(\d+)(?:\/|$)/i.exec(u.pathname)?.[1]) : null;
}

/** A count from Roblox, also as text. Anything else adds nothing. */
const amount = (v: unknown): number => { const n = typeof v === "number" || typeof v === "string" ? Number(v) : 0; return n > 0 && Number.isFinite(n) ? n : 0; };
const OWNER_RANK = 255; // Roblox's own number for the owner's role
export function parseOwned(v: unknown, uid: number): { count: number; members: number } {
  const owned = new Map<number, number>();
  for (const r of rows(v)) {
    const group = obj(r["group"]), n = id(group?.["id"]), owner = obj(group?.["owner"]);
    if (n && !owned.has(n) && (obj(r["role"])?.["rank"] === OWNER_RANK || id(owner?.["userId"] ?? owner?.["id"]) === uid)) owned.set(n, amount(group?.["memberCount"]));
  }
  return { count: owned.size, members: [...owned.values()].reduce((a, b) => a + b, 0) };
}
export const parseGameIds = (v: unknown): { ids: number[]; next: string } => ({ ids: rows(v).flatMap((r) => id(r["id"]) ?? []), next: text(obj(v)?.["nextPageCursor"], 1000) });
export function parseGameStats(v: unknown): { playing: number; visits: number } {
  let playing = 0, visits = 0;
  for (const r of rows(v)) { playing += amount(r["playing"]); visits += amount(r["visits"]); }
  return { playing, visits };
}

// ── words ──
/** 1234 is "1.2K". Rounds, unlike the core's `short`, and goes to the next unit before it would say "1000K". */
export function compact(n: number): string {
  if (!(n > 0)) return "0";
  const at = (u: number) => u ? Math.round(n / 1000 ** u * 10) / 10 : Math.round(n);
  let unit = 0;
  while (at(unit) >= 1000 && unit < 3) unit++;
  return `${at(unit)}${["", "K", "M", "B"][unit]}`;
}
/** "Last online" as Roblox tells it, "" when it does not. */
export function parseOnline(v: unknown, uid: number, now: number): string {
  const p = rows(v, "userPresences").find((r) => Number(r["userId"]) === uid), kind = p?.["userPresenceType"], where = text(p?.["lastLocation"], 80);
  if (kind === 0) { const at = Date.parse(String(p?.["lastOnline"])); return at > Date.UTC(2006, 0) ? ago(at, now) : ""; } // it sends the year 1 for "unknown"
  return kind === 1 ? "Online now" : kind === 2 ? `Online now · ${where ? `Playing ${where}` : "In a game"}` : kind === 3 ? `Online now · ${where && !/^studio$/i.test(where) ? `In Studio: ${where}` : "In Studio"}` : "";
}

// ── private notes ──
/** User id to note. This is how they are stored. */
export type Notes = Record<string, string>;
export const MAX_NOTE = 500; // a short paragraph. It may grow, never shrink: saved notes would be cut
/** A note as it is stored. The cut never goes through a letter or an emoji made of several parts. */
export function cleanNote(v: unknown): string {
  const all = typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "";
  if (all.length <= MAX_NOTE) return all;
  let end = 0;
  for (const { index, segment } of new Intl.Segmenter().segment(all)) { if (index + segment.length > MAX_NOTE) break; end = index + segment.length; }
  return all.slice(0, end).trim();
}
export const parseNotes = (v: unknown): Notes => Object.fromEntries(Object.entries(obj(v) ?? {}).map(([uid, note]) => [uid, cleanNote(note)] as const).filter(([uid, note]) => id(uid) && note));
export function withNote(map: Notes, uid: number, note: string): Notes {
  const { [uid]: _, ...others } = map, text = cleanNote(note);
  return text ? { ...others, [uid]: text } : others;
}
