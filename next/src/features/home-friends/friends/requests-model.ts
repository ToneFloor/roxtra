// Friend requests: reading, sorting and filtering the ones you got. Rules only.
import { id, isObj, list, text } from "../data/read";

export type FriendRequest = { id: number; name: string; displayName: string; /** ms, 0 when Roblox gave no date */ sentAt: number; mutual: string[]; banned: boolean; verified: boolean };
export const normalizeRequests = (raw: unknown): FriendRequest[] => list(raw).filter(isObj).filter((r) => id(r["id"])).map((r) => {
  const sent = Date.parse(text(isObj(r["friendRequest"]) ? r["friendRequest"]["sentAt"] : "")), name = text(r["name"]);
  return {
    id: r["id"] as number, name, displayName: text(r["displayName"]) || name, sentAt: Number.isFinite(sent) ? sent : 0,
    mutual: list(r["mutualFriendsList"]).filter((x) => typeof x === "string"), banned: r["isBanned"] === true, verified: r["hasVerifiedBadge"] === true,
  };
});

/** "Sent 3 days ago", or "" when unknown or in the future. */
export function requestSentText(sentAt: number, now: number): string {
  if (!(sentAt > 0) || sentAt > now + 60_000) return "";
  const days = Math.floor((now - sentAt) / 86_400_000);
  if (days < 1) return "Sent today";
  if (days === 1) return "Sent yesterday";
  return days < 30 ? `Sent ${days} days ago` : `Sent ${new Date(sentAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export type RequestSort = "newest" | "oldest" | "name" | "mutual" | "priority";
type Named = { name: string; displayName: string };
const low = (a: string, b: string) => a.toLowerCase().localeCompare(b.toLowerCase());
const byName = (a: Named, b: Named) => low(a.displayName || a.name, b.displayName || b.name) || low(a.name, b.name);
/** Ties are newest first, then by id, so the order never jumps. "priority" needs `rank`. */
export function sortRequests(all: readonly FriendRequest[], by: RequestSort, rank?: (user: number) => number): FriendRequest[] {
  const newest = (a: FriendRequest, b: FriendRequest) => b.sentAt - a.sentAt || a.id - b.id;
  const first = { newest, oldest: (a, b) => a.sentAt - b.sentAt || a.id - b.id, name: byName, mutual: (a, b) => b.mutual.length - a.mutual.length, priority: (a, b) => (rank ? rank(a.id) - rank(b.id) : 0) } satisfies Record<RequestSort, (a: FriendRequest, b: FriendRequest) => number>;
  return [...all].sort((a, b) => first[by](a, b) || newest(a, b));
}
export function filterRequests(all: readonly FriendRequest[], f: { query?: string; minMutual?: number; hideBanned?: boolean }): FriendRequest[] {
  const q = (f.query ?? "").trim().toLowerCase();
  return all.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q)) && r.mutual.length >= (f.minMutual ?? 0) && !(f.hideBanned && r.banned));
}

// ── by tag: user id -> the keys of the tags they carry ("staff", "cat:<id>" ...) ──
export type TagIndex = ReadonlyMap<number, readonly string[]>;
const NOTABLE = ["staff", "star", "verified"];
/** 0 is most notable. Banned people come last. */
export function priorityRank(keys: readonly string[] | undefined): number {
  if (!keys) return NOTABLE.length + 1;
  if (keys.includes("banned")) return NOTABLE.length + 2;
  const i = NOTABLE.findIndex((k) => keys.includes(k));
  return i < 0 ? NOTABLE.length : i;
}
export const filterByTag = <T extends { id: number }>(all: T[], idx: TagIndex, key: string): T[] => (key === "all" ? all : all.filter((x) => idx.get(x.id)?.includes(key)));
export function countTags(all: readonly { id: number }[], idx: TagIndex): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of all) for (const k of new Set(idx.get(x.id))) out[k] = (out[k] ?? 0) + 1;
  return out;
}
