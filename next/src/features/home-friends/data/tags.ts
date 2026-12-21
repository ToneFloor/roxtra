// Tags on people: what Roblox says about someone, turned into small chips. Rules only. "Not known" is never shown as "no".
// Staff and Video Star by group membership follow RoValra:
// Adapted from RoValra (GPL-3.0) content/features/profile/header/RoValraBadges.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/core/xhr/intercept.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { categoriesOf, type CategoryState } from "./cats";
import { id, isObj, list, text } from "./read";

/** "Official Group of Roblox" and "Roblox Video Stars": public groups, seen live 2026-12-15. */
export const STAFF_GROUP_ID = 1200769, VIDEO_STAR_GROUP_ID = 4199740;
export type TagKind = "staff" | "star" | "verified" | "banned" | "new" | "veteran" | "mutual" | "custom";
/** In the order chips are drawn. */
export const TAG_KINDS = [
  { kind: "staff", label: "Roblox Staff", color: "#d13438", setting: "tags.staff" },
  { kind: "star", label: "Video Star", color: "#c98a00", setting: "tags.star" },
  { kind: "verified", label: "Verified", color: "#0f766e", setting: "tags.verified" },
  { kind: "banned", label: "Banned", color: "#7a1f1f", setting: "tags.banned" },
  { kind: "new", label: "New account", color: "#1a9e5c", setting: "tags.new" },
  { kind: "veteran", label: "Veteran", color: "#8a6d1d", setting: "tags.veteran" },
  { kind: "mutual", label: "Mutuals", color: "#59606b", setting: "tags.mutual" },
] as const;

/** A missing field was not looked up. A `null` role was, and they are not a member. */
export type Facts = { id: number; verified?: boolean; banned?: boolean; staffRole?: string | null; starRole?: string | null; /** ms */ created?: number; friend?: boolean; mutual?: number };
export type Tag = { key: string; kind: TagKind; label: string; color: string; tooltip: string };

const DAY = 86_400_000;
export function accountAgeDays(created: number | undefined, now: number): number | null {
  return created !== undefined && created > 0 && created <= now ? (now - created) / DAY : null;
}
const s = (n: number) => (n === 1 ? "" : "s");

export function computeTags(f: Facts, o: { now: number; on?: Partial<Record<TagKind, boolean>>; cats?: CategoryState }): Tag[] {
  const age = accountAgeDays(f.created, o.now), days = Math.floor(age ?? 0);
  const why: Record<Exclude<TagKind, "custom">, string | false> = {
    staff: typeof f.staffRole === "string" && `Member of the Official Group of Roblox (role: ${f.staffRole}). Public group membership; it is not proof of current employment.`,
    star: typeof f.starRole === "string" && `Member of the Roblox Video Stars group (role: ${f.starRole}), Roblox's program for video creators.`,
    verified: f.verified === true && "Has the verified badge Roblox gives to notable accounts.",
    banned: f.banned === true && "Roblox has banned this account.",
    new: age !== null && age < 30 && `Account created ${days ? `${days} day${s(days)} ago` : "today"}.`,
    veteran: age !== null && age >= 3652.5 && `Account is ${Math.floor(age / 365.25)} years old.`,
    mutual: !!f.mutual && f.mutual > 0 && `You share ${f.mutual} friend${s(f.mutual)}.`,
  };
  const out: Tag[] = TAG_KINDS.filter((t) => why[t.kind] && o.on?.[t.kind] !== false)
    .map((t) => ({ key: t.kind, kind: t.kind, label: t.kind === "mutual" ? `${f.mutual} mutual` : t.label, color: t.color, tooltip: why[t.kind] as string }));
  if (o.cats && o.on?.custom !== false) for (const c of categoriesOf(o.cats, f.id)) out.push({ key: `cat:${c.id}`, kind: "custom", label: c.name, color: c.color, tooltip: `Your category: ${c.name}` });
  return out;
}

// ── Roblox's answers. Anything unexpected is "unknown", never a guessed "no" ──
/** People missing from the answer are not in the map: Roblox answers 200 with an empty list when it is asked about too many. */
export const parseProfiles = (a: unknown): Map<number, { verified: boolean }> => new Map(list(isObj(a) ? a["profileDetails"] : null).filter(isObj)
  .flatMap((p) => { const user = id(p["userId"]), verified = p["isVerified"]; return user && typeof verified === "boolean" ? [[user, { verified }] as const] : []; }));
/** Above 200 ids get-profiles silently returns nobody. */
export const PROFILE_BATCH = 100;

const roleName = (role: Record<string, unknown>): string | null => (typeof role["rank"] === "number" && role["rank"] <= 0 ? null : text(role["name"]) || "Member");
export function parseGroupRoles(a: unknown): { staff: string | null; star: string | null } | null {
  if (!isObj(a) || !Array.isArray(a["data"])) return null;
  const in_ = (group: number) => a["data"] instanceof Array ? a["data"].filter(isObj).map((r) => (isObj(r["group"]) && isObj(r["role"]) && r["group"]["id"] === group ? roleName(r["role"]) : null)).find((x) => x !== null) ?? null : null;
  return { staff: in_(STAFF_GROUP_ID), star: in_(VIDEO_STAR_GROUP_ID) };
}
export function parseRosterPage(a: unknown): { rows: [number, string][]; next: string | null } | null {
  if (!isObj(a) || !Array.isArray(a["data"])) return null;
  const rows = a["data"].filter(isObj).flatMap((r): [number, string][] => {
    const user = isObj(r["user"]) ? id(r["user"]["userId"]) : null, role = isObj(r["role"]) ? roleName(r["role"]) : null;
    return user && role !== null ? [[user, role]] : [];
  });
  return { rows, next: text(a["nextPageCursor"]) || null };
}
export function parseUserRow(a: unknown): { created: number | null; banned: boolean } | null {
  if (!isObj(a) || !id(a["id"])) return null;
  const t = Date.parse(text(a["created"]));
  return { created: Number.isFinite(t) ? t : null, banned: a["isBanned"] === true };
}
/** Profile header, signed in only. null: Roblox does not say. */
export function parseHeaderRelation(a: unknown): { friend: boolean | null; mutual: number | null } {
  const o = isObj(a) ? a : {}, rel = isObj(o["viewerRelationship"]) ? text(o["viewerRelationship"]["friendshipStatus"]) : "", c = isObj(o["counts"]) ? o["counts"] : {}, n = c["mutualFriendsCount"];
  return { friend: rel ? /^friends?$/i.test(rel) : null, mutual: c["isMutualFriendsCountEnabled"] === true && typeof n === "number" ? n : null };
}

// ── the day cache, `roxtra.tags.cache` ──
/** Short names, because thousands are kept. a, g, u: when each part was looked up. v verified, s staff role, t star role, c created, b banned. */
export type Entry = { a?: number; v?: 0 | 1; g?: number; s?: string; t?: string; u?: number; c?: number; b?: 0 | 1 };
export type Cache = Record<string, Entry>;
export const TTL_MS = DAY, CACHE_MAX = 4000;
/** A time in the future (a clock that was wrong) does not count. */
export const fresh = (at: number | undefined, now: number, ttl = TTL_MS): boolean => typeof at === "number" && now - at < ttl && at <= now + 60_000;

export function factsFromEntry(user: number, e: Entry | undefined, now: number, ttl = TTL_MS): Facts {
  return {
    id: user,
    ...(fresh(e?.a, now, ttl) ? { verified: e!.v === 1 } : {}),
    ...(fresh(e?.g, now, ttl) ? { staffRole: e!.s ?? null, starRole: e!.t ?? null } : {}),
    ...(fresh(e?.u, now, ttl) ? { ...(typeof e!.c === "number" ? { created: e!.c } : {}), ...(e!.b === undefined ? {} : { banned: e!.b === 1 }) } : {}),
  };
}
const newest = (e: Entry) => Math.max(e.a ?? 0, e.g ?? 0, e.u ?? 0);
export const pruneCache = (cache: Cache, now: number, ttl = TTL_MS, max = CACHE_MAX): Cache =>
  Object.fromEntries(Object.entries(cache).filter(([, e]) => fresh(newest(e), now, ttl)).sort((a, b) => newest(b[1]) - newest(a[1])).slice(0, max));
/** Who still needs a lookup of this part. */
export const stale = (cache: Cache, ids: readonly number[], part: "a" | "g" | "u", now: number, ttl = TTL_MS): number[] => [...new Set(ids)].filter((i) => !fresh(cache[i]?.[part], now, ttl));

/** One lookup per person against ~38 for both whole member lists: past this many people the lists win. */
export const ROSTER_BREAKEVEN = 40;
export type Roster = { t: number; staff: Record<string, string>; star: Record<string, string> };
export const rosterFresh = (r: Roster | null | undefined, now: number): r is Roster => !!r && fresh(r.t, now);
