// Pure friend-tool logic (no DOM, no network): request sort/filter, pin ordering,
// "no longer friends" diffing and the bulk-unfriend sequencer. Unit tested in test/unit/friends.test.mjs.

// ── Friend requests ──────────────────────────────────────────────────────────
export type RawRequest = {
  id: number; name: string; displayName?: string; hasVerifiedBadge?: boolean; isBanned?: boolean;
  mutualFriendsList?: unknown; friendRequest?: { sentAt?: string; senderId?: number };
};
export type FriendRequest = {
  id: number; name: string; displayName: string; sentAt: number; mutual: string[]; banned: boolean; verified: boolean;
};

export function normalizeRequests(raw: RawRequest[]): FriendRequest[] {
  return raw.filter((r) => r && typeof r.id === "number").map((r) => {
    const t = Date.parse(r.friendRequest?.sentAt ?? "");
    return {
      id: r.id, name: r.name ?? "", displayName: r.displayName || r.name || "",
      sentAt: Number.isFinite(t) ? t : 0,
      mutual: Array.isArray(r.mutualFriendsList) ? r.mutualFriendsList.filter((x): x is string => typeof x === "string") : [],
      banned: !!r.isBanned, verified: !!r.hasVerifiedBadge,
    };
  });
}

/** "Sent today" / "Sent 3 days ago" / "Sent 14 Mar 2026" for a request; empty when Roblox gave no date. */
export function requestSentText(sentAt: number, now: number): string {
  if (!sentAt || !Number.isFinite(sentAt) || sentAt > now + 60_000) return "";
  const days = Math.floor((now - sentAt) / 86_400_000);
  if (days < 1) return "Sent today";
  if (days === 1) return "Sent yesterday";
  if (days < 30) return `Sent ${days} days ago`;
  return `Sent ${new Date(sentAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export type RequestSort = "newest" | "oldest" | "name" | "mutual" | "priority";
const byName = (a: { displayName: string; name: string }, b: { displayName: string; name: string }) =>
  (a.displayName || a.name).toLowerCase().localeCompare((b.displayName || b.name).toLowerCase()) || a.name.toLowerCase().localeCompare(b.name.toLowerCase());

/** Returns a new array; never mutates the input. Ties fall back to newest-first, then id, so order is deterministic.
 *  "priority" needs `rank` (lower = earlier, see priorityRank); without it, it behaves like "newest". */
export function sortRequests(list: FriendRequest[], by: RequestSort, rank?: (id: number) => number): FriendRequest[] {
  const tie = (a: FriendRequest, b: FriendRequest) => b.sentAt - a.sentAt || a.id - b.id;
  const cmp: Record<RequestSort, (a: FriendRequest, b: FriendRequest) => number> = {
    newest: tie,
    oldest: (a, b) => a.sentAt - b.sentAt || a.id - b.id,
    name: (a, b) => byName(a, b) || tie(a, b),
    mutual: (a, b) => b.mutual.length - a.mutual.length || tie(a, b),
    priority: rank ? (a, b) => rank(a.id) - rank(b.id) || tie(a, b) : tie,
  };
  return [...list].sort(cmp[by]);
}

export type RequestFilter = { query?: string; minMutual?: number; hideBanned?: boolean };
export function filterRequests(list: FriendRequest[], f: RequestFilter): FriendRequest[] {
  const q = (f.query ?? "").trim().toLowerCase();
  const min = f.minMutual ?? 0;
  return list.filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q)) &&
    r.mutual.length >= min && !(f.hideBanned && r.banned));
}

// ── Categories by tag (Verified, Staff, Video Star, ... and the user's own categories) ───────────────────────────
// A TagIndex maps user id -> tag keys ("staff", "star", "verified", "plus", "new", "cat:<id>", ...); see shared/usertags.ts.
export type TagIndex = Map<number, string[]>;
/** Order people are surfaced in: staff, then Video Stars, then verified, then Plus; everyone else after. */
export const PRIORITY_KEYS = ["staff", "star", "verified", "plus"];

/** 0 = most notable. Banned accounts are pushed after everyone else so they never lead the list. */
export function priorityRank(keys: readonly string[] | undefined): number {
  if (!keys) return PRIORITY_KEYS.length + 1;
  if (keys.includes("banned")) return PRIORITY_KEYS.length + 2;
  const i = PRIORITY_KEYS.findIndex((k) => keys.includes(k));
  return i < 0 ? PRIORITY_KEYS.length : i;
}

/** "all" returns the list unchanged; otherwise only people who carry the tag. People not in the index have no tags. */
export function filterByTag<T extends { id: number }>(list: T[], idx: TagIndex, key: string): T[] {
  return key === "all" ? list : list.filter((x) => idx.get(x.id)?.includes(key));
}

/** How many people carry each tag. A person with several tags counts once under each. */
export function countTags(list: { id: number }[], idx: TagIndex): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of list) for (const k of new Set(idx.get(x.id) ?? [])) out[k] = (out[k] ?? 0) + 1;
  return out;
}

/** Sections for "group by category": each person appears once, under the first key of `order` they carry, else under "other". Empty sections are omitted. */
export function groupByTag<T extends { id: number }>(list: T[], idx: TagIndex, order: string[]): { key: string; items: T[] }[] {
  const buckets = new Map<string, T[]>(order.map((k) => [k, []]));
  const other: T[] = [];
  for (const x of list) {
    const have = idx.get(x.id) ?? [];
    const k = order.find((o) => have.includes(o));
    (k ? buckets.get(k)! : other).push(x);
  }
  const out = order.map((key) => ({ key, items: buckets.get(key)! })).filter((s) => s.items.length);
  if (other.length) out.push({ key: "other", items: other });
  return out;
}

// ── Friends list, pins ───────────────────────────────────────────────────────
/** `flagged`: the row itself says the account is banned or deleted (Roblox's older rows had isBanned / isDeleted; the current ones may not: UNVERIFIED). */
export type Friend = { id: number; name: string; displayName: string; flagged?: boolean };

export function normalizeFriends(raw: { id: number; name: string; displayName?: string; isBanned?: boolean; isDeleted?: boolean }[]): Friend[] {
  const seen = new Set<number>();
  const out: Friend[] = [];
  for (const f of raw) {
    if (!f || typeof f.id !== "number" || seen.has(f.id)) continue;
    seen.add(f.id);
    out.push({ id: f.id, name: f.name ?? "", displayName: f.displayName || f.name || "", ...(f.isBanned === true || f.isDeleted === true ? { flagged: true } : {}) });
  }
  return out;
}

/** Pinned friends first, in the order they were pinned; everyone else A-Z. Pins that are no longer friends are skipped. */
export function orderFriends(friends: Friend[], pins: number[]): { pinned: Friend[]; rest: Friend[] } {
  const byId = new Map(friends.map((f) => [f.id, f]));
  const pinned: Friend[] = [];
  const pinSet = new Set<number>();
  for (const id of pins) {
    const f = byId.get(id);
    if (f && !pinSet.has(id)) { pinned.push(f); pinSet.add(id); }
  }
  const rest = friends.filter((f) => !pinSet.has(f.id)).sort(byName);
  return { pinned, rest };
}

export function togglePin(pins: number[], id: number): number[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
}

export function filterFriends(list: Friend[], query: string): Friend[] {
  const q = query.trim().toLowerCase();
  return q ? list.filter((f) => f.name.toLowerCase().includes(q) || f.displayName.toLowerCase().includes(q)) : list;
}

// ── "No longer friends" tracking ─────────────────────────────────────────────
export type FriendRef = { id: number; name: string };
export type GoneEntry = { id: number; name: string; at: number };
export type Tracking = { snapshot: FriendRef[]; gone: GoneEntry[] };
export const EMPTY_TRACKING: Tracking = { snapshot: [], gone: [] };

/** Who was in `prev` but is not in `current`, in `prev` order. */
export function diffFriends(prev: FriendRef[], current: { id: number }[]): FriendRef[] {
  const now = new Set(current.map((f) => f.id));
  return prev.filter((f) => !now.has(f.id));
}

/**
 * Fold a freshly loaded friends list into the stored state.
 * - first run (no snapshot): just record the snapshot, report nobody
 * - empty `current` while a snapshot exists is treated as a failed/partial load and ignored
 * - people who came back are removed from `gone`; `gone` is capped
 */
export function updateTracking(state: Tracking, current: Friend[], now: number, cap = 200): Tracking {
  if (!current.length && state.snapshot.length) return state;
  const removed = diffFriends(state.snapshot, current);
  const back = new Set(current.map((f) => f.id));
  const known = new Set<number>();
  const gone: GoneEntry[] = [];
  for (const g of [...removed.map((r) => ({ id: r.id, name: r.name, at: now })), ...state.gone]) {
    if (back.has(g.id) || known.has(g.id)) continue;
    known.add(g.id); gone.push(g);
  }
  return { snapshot: current.map((f) => ({ id: f.id, name: f.name })), gone: gone.slice(0, cap) };
}

/** Drop people the user removed on purpose (bulk unfriend) so they are not reported as "no longer friends". */
export function forgetFriends(state: Tracking, ids: number[]): Tracking {
  const drop = new Set(ids);
  return { snapshot: state.snapshot.filter((f) => !drop.has(f.id)), gone: state.gone.filter((g) => !drop.has(g.id)) };
}

export const dismissGone = (state: Tracking, id: number): Tracking => ({ ...state, gone: state.gone.filter((g) => g.id !== id) });

// ── Bulk unfriend ────────────────────────────────────────────────────────────
/** The exact people a confirmation lists / a run acts on: selected ids that are really in the friends list, in list order. */
export function resolveSelection(friends: Friend[], selected: Iterable<number>): Friend[] {
  const sel = new Set(selected);
  return friends.filter((f) => sel.has(f.id));
}

export type BulkResult = { done: number[]; failed: { id: number; status: number }[]; skipped: number[] };
type StatusError = { status?: number; retryAfter?: number };

/**
 * Unfriends one at a time. Waits `delayMs` between calls, backs off on 429 (honouring retryAfter seconds when given,
 * else exponential) up to `maxRetries` times per id, and aborts the remainder on 401 (logged out) or once `stopped` says so.
 * `act` and `sleep` are injected so this is testable without a network.
 */
export async function runBulkUnfriend(
  ids: number[],
  act: (id: number) => Promise<unknown>,
  o: { delayMs?: number; maxRetries?: number; sleep?: (ms: number) => Promise<void>; onProgress?: (done: number, total: number) => void; stopped?: () => boolean } = {},
): Promise<BulkResult> {
  const delayMs = o.delayMs ?? 600, maxRetries = o.maxRetries ?? 4;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const res: BulkResult = { done: [], failed: [], skipped: [] };
  let aborted = false, first = true, n = 0;
  for (const id of [...new Set(ids)]) {
    if (!aborted && !first) await sleep(delayMs);
    first = false;
    for (let attempt = 0; ; attempt++) {
      if (aborted || o.stopped?.()) { aborted = true; res.skipped.push(id); break; } // also after a 429 wait
      try { await act(id); res.done.push(id); break; }
      catch (e) {
        const st = (e as StatusError)?.status ?? 0;
        if (st === 429 && attempt < maxRetries) {
          const ra = (e as StatusError).retryAfter ?? 0;
          await sleep(ra > 0 ? ra * 1000 : 2000 * 2 ** attempt);
          continue;
        }
        res.failed.push({ id, status: st });
        if (st === 401) aborted = true;
        break;
      }
    }
    if (!aborted) o.onProgress?.(++n, new Set(ids).size);
  }
  return res;
}
