// Tags on people: what Roblox says about someone, turned into small chips. Rules only. "Not known" is never shown as "no".
import { ago } from "../../../core/format";
import { categoriesOf, type CategoryState } from "./cats";
import { id, isObj, list, text } from "./read";

/** Roblox has no usable public flag for its staff or for Video Stars: membership of these two public communities decides. */
export const STAFF_GROUP_ID = 1200769, VIDEO_STAR_GROUP_ID = 4199740;
export type TagKind = "staff" | "star" | "verified" | "banned" | "new" | "veteran" | "mutual" | "custom";
/** In the order chips are drawn. */
export const TAG_KINDS = [
  { kind: "staff", label: "Roblox Staff", color: "#b3261e", setting: "tags.staff" }, // dark enough for the white words on it, in both themes
  { kind: "star", label: "Video Star", color: "#946200", setting: "tags.star" },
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
  const age = accountAgeDays(f.created, o.now);
  const why: Record<Exclude<TagKind, "custom">, string | false> = {
    // an empty role name is still a member
    staff: f.staffRole != null && `Member of the Official Group of Roblox (role: ${f.staffRole}). Community membership is public; it is not proof of current employment.`,
    star: f.starRole != null && `Member of the Roblox Video Stars community (role: ${f.starRole}), Roblox's program for video creators.`,
    verified: f.verified === true && "Has the verified badge Roblox gives to notable accounts.",
    banned: f.banned === true && "Roblox has banned this account.",
    new: age !== null && age < 30 && `Account created ${ago(f.created, o.now)}.`,
    veteran: age !== null && age >= 3652.5 && `Account is ${Math.floor(age / 365.25)} years old.`,
    mutual: !!f.mutual && f.mutual > 0 && `You share ${f.mutual} friend${s(f.mutual)}.`,
  };
  const out: Tag[] = TAG_KINDS.filter((t) => why[t.kind] && o.on?.[t.kind] !== false)
    .map((t) => ({ key: t.kind, kind: t.kind, label: t.kind === "mutual" ? `${f.mutual} mutual` : t.label, color: t.color, tooltip: why[t.kind] as string }));
  if (o.cats && o.on?.custom !== false) for (const c of categoriesOf(o.cats, f.id)) out.push({ key: `cat:${c.id}`, kind: "custom", label: c.name, color: c.color, tooltip: `Your category: ${c.name}` });
  return out;
}

// ── Roblox's answers. Anything unexpected is "unknown", never a guessed "no" ──
/** The role's name, or null for no member: rank 0 is Roblox's "Guest". */
const memberRole = (role: unknown): string | null => (isObj(role) && typeof role["rank"] === "number" && role["rank"] > 0 ? text(role["name"]) || "Member" : null);
/** One person's communities. null role: looked up, not a member. */
export function parseGroupRoles(a: unknown): { staff: string | null; star: string | null } | null {
  if (!isObj(a) || !Array.isArray(a["data"])) return null;
  const rows = list(a["data"]).filter(isObj), role = (group: number) => memberRole(rows.find((r) => isObj(r["group"]) && r["group"]["id"] === group)?.["role"]);
  return { staff: role(STAFF_GROUP_ID), star: role(VIDEO_STAR_GROUP_ID) };
}
/** One page of a member list. null: not a page, so nobody stores half a list. */
export function parseRosterPage(a: unknown): { rows: [number, string][]; next: string | null } | null {
  if (!isObj(a) || !Array.isArray(a["data"])) return null;
  const rows = list(a["data"]).filter(isObj).flatMap((r): [number, string][] => {
    const user = isObj(r["user"]) ? id(r["user"]["userId"]) : null, role = memberRole(r["role"]);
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
