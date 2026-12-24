// People in the suggestions: friends, the exact username, banned accounts. No DOM, no network.
import { byName } from "../../../core/format";
import { isObj } from "../lists/clean";
import { rowsOf } from "../notify/model";
import { fold, isUsername, matchScore } from "./text";

export type Friend = { id: number; name: string; displayName: string };
export type Account = { id: number; name: string; displayName: string; verified: boolean };
export type Sug = {
  key: string; kind: "user" | "game" | "item" | "bundle" | "group" | "power"; id: number; title: string; sub: string; score: number; href: string;
  thumb?: { type: "headshot" | "game" | "asset" | "bundle" | "group"; id: number }; badge?: string; friend?: boolean; banned?: boolean; exact?: boolean;
};

export const posInt = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
export const str = (v: unknown, max = 60): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";

/** Roblox answers friends with EMPTY names since 2026-12: a row without one is kept and named later with `withNames`. */
export function parseFriends(v: unknown): Friend[] {
  const out = new Map<number, Friend>();
  for (const r of rowsOf(v) ?? []) {
    const id = posInt(r["id"]), name = str(r["name"], 40);
    if (id && !out.has(id)) out.set(id, { id, name, displayName: str(r["displayName"]) || name });
  }
  return [...out.values()];
}
export const namelessFriends = (friends: readonly Friend[]): number[] => friends.filter((f) => !f.name).map((f) => f.id);
/** Names from `users/v1/users` answers. Who still has none is left out: there is nothing to match. */
export function withNames(friends: readonly Friend[], answers: readonly unknown[]): Friend[] {
  const named = new Map(answers.flatMap((a) => parseFriends(a)).filter((f) => f.name).map((f) => [f.id, f]));
  return friends.flatMap((f) => { const n = f.name ? f : named.get(f.id); return n ? [{ ...n, displayName: n.displayName || n.name }] : []; });
}
export const chunks = (ids: readonly number[], size = 100): number[][] => Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, (i + 1) * size));

/** The start of a word, or from 3 letters anywhere. A username beats an equally good display name. */
export function friendMatches(friends: readonly Friend[], query: string, max = 4): Sug[] {
  const q = fold(query).trim().replace(/^@/, "");
  if (q.length < 2) return [];
  return friends.flatMap((f): Sug[] => {
    const user = matchScore(q, f.name), score = Math.max(user && user + 2, matchScore(q, f.displayName));
    return score < (q.length >= 3 ? 40 : 65) ? [] : [{ key: `user:${f.id}`, kind: "user", id: f.id, title: f.displayName || f.name, sub: `@${f.name} · Friend`, score: score + 500, href: `/users/${f.id}/profile`, thumb: { type: "headshot", id: f.id }, friend: true }];
  }).sort((a, b) => b.score - a.score || byName(a.title, b.title)).slice(0, max);
}

/** A text can be a username, a user id, or (only digits) both. */
export function lookupPlan(text: string): { username: string | null; id: number | null } {
  const t = text.trim().replace(/^@/, "");
  return { username: isUsername(t) ? t : null, id: /^\d{1,15}$/.test(t) ? posInt(Number(t)) : null };
}
export const keywordOf = (search: string): string => (new URLSearchParams(search).get("keyword") ?? "").trim().slice(0, 60);
/** The account with exactly this username, in any case. */
export function parseUsernameLookup(v: unknown, username: string): Account | null {
  for (const r of rowsOf(v) ?? []) {
    const id = posInt(r["id"]), name = str(r["name"], 40);
    if (id && name && fold(name) === fold(username)) return { id, name, displayName: str(r["displayName"]) || name, verified: r["hasVerifiedBadge"] === true };
  }
  return null;
}
/** Only a clear yes or no about this very id counts. */
export function parseUserReply(v: unknown, id: number): (Account & { banned: boolean }) | null {
  const name = isObj(v) ? str(v["name"], 40) : "";
  return isObj(v) && posInt(v["id"]) === id && name && typeof v["isBanned"] === "boolean" ? { id, name, displayName: str(v["displayName"]) || name, verified: v["hasVerifiedBadge"] === true, banned: v["isBanned"] } : null;
}
export const exactSug = (a: Account, banned: boolean): Sug => ({ key: `user:${a.id}`, kind: "user", id: a.id, title: a.displayName, exact: true, banned, sub: `@${a.name} · exact match`, score: 1000,
  href: banned ? `/banned-users/${a.id}/profile` : `/users/${a.id}/profile`, thumb: { type: "headshot", id: a.id }, ...(a.verified ? { badge: "Verified" } : {}) });
