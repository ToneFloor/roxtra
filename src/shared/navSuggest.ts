// Pure logic for the top-bar search suggestions (content/navSuggest.ts) and for banned users in People search
// (content/searchBanned.ts). No DOM, no network: verified by test/unit/navsuggest.test.mjs.
// The sources, their responses and their limits are Power Search's (shared/powersearch.ts); this file only adds the
// friends match, the banned-user lookup parsing and the order of the dropdown.
import { fold, isValidUsername, matchScore, type Result } from "./powersearch";

export type Friend = { id: number; name: string; displayName: string };
/** A suggestion row: a Power Search result, plus where it came from. */
export type Sug = Result & { friend?: boolean; banned?: boolean };
export type Section = { id: "friends" | "users" | "games" | "groups" | "items"; label: string; items: Sug[] };

export const NAV_MIN_LEN = 2;
export const NAV_CAPS: Record<Section["id"], number> = { friends: 4, users: 3, games: 3, groups: 2, items: 2 };
const LABEL: Record<Section["id"], string> = { friends: "Friends", users: "People", games: "Experiences", groups: "Communities", items: "Marketplace" };

const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
const str = (v: unknown, max = 60): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/** `friends/v1/users/<me>/friends` rows -> friends. Rows without an id are dropped; since 2026-12 Roblox returns EMPTY `name` and
 *  `displayName` here, so a nameless row is kept (name "") and named later with `withNames` (users.roblox.com/v1/users). */
export function parseFriends(raw: unknown): Friend[] {
  const rows = (raw as { data?: unknown } | null)?.data;
  const out: Friend[] = [], seen = new Set<number>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = posInt((r as { id?: unknown })?.id), name = str((r as { name?: unknown })?.name, 40);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, displayName: str((r as { displayName?: unknown })?.displayName) || name });
  }
  return out;
}
/** Ids of friends still without a username (to look up, 100 per request). */
export const namelessFriends = (friends: Friend[]): number[] => friends.filter((f) => !f.name).map((f) => f.id);
/** Fill names from `users.roblox.com/v1/users` rows; friends still nameless afterwards are left out (nothing to match on). */
export function withNames(friends: Friend[], raw: unknown[]): Friend[] {
  const names = new Map<number, { name: string; displayName: string }>();
  for (const res of raw) for (const r of Array.isArray((res as { data?: unknown } | null)?.data) ? (res as { data: unknown[] }).data : []) {
    const id = posInt((r as { id?: unknown })?.id), name = str((r as { name?: unknown })?.name, 40);
    if (id && name) names.set(id, { name, displayName: str((r as { displayName?: unknown })?.displayName) || name });
  }
  return friends.map((f) => (f.name ? f : { ...f, ...names.get(f.id) })).filter((f) => !!f.name).map((f) => ({ ...f, displayName: f.displayName || f.name }));
}
/** Batches of at most `size` ids. */
export const chunks = (ids: number[], size = 100): number[][] => Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, i * size + size));

/** Friends whose username or display name matches the query (prefix or word start; a plain substring counts from 3 letters). Best first. */
export function friendMatches(friends: Friend[], query: string, max = NAV_CAPS.friends): Sug[] {
  const q = fold(query).trim().replace(/^@/, "");
  if (q.length < NAV_MIN_LEN) return [];
  const hits: Sug[] = [];
  for (const f of friends) {
    const un = matchScore(q, f.name), score = Math.max(un && un + 2, matchScore(q, f.displayName)); // a username match beats an equal display-name match
    if (score < (q.length >= 3 ? 40 : 65)) continue;
    hits.push({
      key: `user:${f.id}`, kind: "user", group: "users", id: f.id, title: f.displayName || f.name, sub: `@${f.name} · Friend`,
      score: score + 500, href: `/users/${f.id}/profile`, thumb: { type: "headshot", id: f.id }, friend: true,
    });
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, max);
}

// ── Banned users ─────────────────────────────────────────────────────────────
/** What to ask Roblox for a search text: an exact username, a user id, or both (an all-digit text can be either). */
export function lookupPlan(text: string): { username: string | null; id: number | null } {
  const t = text.trim().replace(/^@/, "");
  const id = /^\d{1,15}$/.test(t) ? Number(t) : null;
  return { username: isValidUsername(t) ? t : null, id: id && Number.isSafeInteger(id) && id > 0 ? id : null };
}

/** The search text of a People search URL (`/search/users?keyword=X`), or "" when there is none. */
export function keywordOf(search: string): string {
  try { return (new URLSearchParams(search).get("keyword") ?? "").trim().slice(0, 60); } catch { return ""; }
}

export type Account = { id: number; name: string; displayName: string; verified: boolean };
/** `POST users.roblox.com/v1/usernames/users` (excludeBannedUsers:false) -> the account whose username is exactly `username` (any case), or null. */
export function parseUsernameLookup(raw: unknown, username: string): Account | null {
  const rows = (raw as { data?: unknown } | null)?.data;
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = posInt((r as { id?: unknown })?.id), name = str((r as { name?: unknown })?.name, 40);
    if (!id || !name || fold(name) !== fold(username)) continue;
    return { id, name, displayName: str((r as { displayName?: unknown })?.displayName) || name, verified: (r as { hasVerifiedBadge?: unknown }).hasVerifiedBadge === true };
  }
  return null;
}

/** `GET users.roblox.com/v1/users/<id>` -> the account and whether Roblox says it is banned. Only an explicit boolean counts; a reply for another id is ignored. */
export function parseUserReply(raw: unknown, id: number): (Account & { banned: boolean }) | null {
  const u = raw as { id?: unknown; name?: unknown; displayName?: unknown; isBanned?: unknown; hasVerifiedBadge?: unknown } | null;
  const name = str(u?.name, 40);
  if (!u || posInt(u.id) !== id || !name || typeof u.isBanned !== "boolean") return null;
  return { id, name, displayName: str(u.displayName) || name, verified: u.hasVerifiedBadge === true, banned: u.isBanned };
}

/** The exact-match row for the dropdown (scored above everything but friends; banned accounts link to ROXTRA's banned profile page). */
export function exactSug(a: Account, banned: boolean): Sug {
  return {
    key: `user:${a.id}`, kind: "user", group: "users", id: a.id, title: a.displayName, exact: true, banned,
    sub: `@${a.name} · exact match`, score: 1000, href: banned ? `/banned-users/${a.id}/profile` : `/users/${a.id}/profile`,
    thumb: { type: "headshot", id: a.id }, badge: a.verified ? "Verified" : undefined,
  };
}

// ── Order of the dropdown ────────────────────────────────────────────────────
export type Pools = { friends: Sug[]; exact: Sug | null; users: Sug[]; games: Sug[]; groups: Sug[]; items: Sug[] };
/**
 * Sections in a fixed order: Friends (matching friends, best first), People (the exact username first, then other matches,
 * with friends and the exact match not repeated), Experiences, Communities, Marketplace. Empty sections are left out.
 * A friend who is also the exact match stays in Friends (marked exact) so the first row is always that person.
 */
export function buildSections(p: Pools): Section[] {
  const friendIds = new Set(p.friends.map((f) => f.id));
  const friends = p.friends.map((f) => (p.exact && f.id === p.exact.id ? { ...f, exact: true, sub: `${f.sub} · exact match` } : f));
  const exactIsFriend = !!p.exact && friendIds.has(p.exact.id!);
  const seen = new Set<string>([...friends.map((f) => f.key), ...(p.exact ? [p.exact.key] : [])]);
  const others = p.users.filter((u) => !seen.has(u.key) && !friendIds.has(u.id!)).sort((a, b) => b.score - a.score);
  const users = [...(p.exact && !exactIsFriend ? [p.exact] : []), ...others].slice(0, NAV_CAPS.users);
  const best = (list: Sug[], cap: number) => [...list].sort((a, b) => b.score - a.score).slice(0, cap);
  const all: Section[] = [
    { id: "friends", label: LABEL.friends, items: friends.slice(0, NAV_CAPS.friends) },
    { id: "users", label: LABEL.users, items: users },
    { id: "games", label: LABEL.games, items: best(p.games, NAV_CAPS.games) },
    { id: "groups", label: LABEL.groups, items: best(p.groups, NAV_CAPS.groups) },
    { id: "items", label: LABEL.items, items: best(p.items, NAV_CAPS.items) },
  ];
  return all.filter((s) => s.items.length);
}

/** Next selected row for ArrowDown (+1) / ArrowUp (-1). -1 means "none" (Roblox's own rows keep the keyboard). */
export function stepSelection(len: number, idx: number, dir: 1 | -1): number {
  if (len <= 0) return -1;
  if (dir === 1) return idx >= len - 1 ? -1 : idx + 1;
  return idx <= -1 ? len - 1 : idx - 1;
}
