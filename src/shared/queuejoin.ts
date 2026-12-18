// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (c276:9296-9440 state machine `Hl`, constants `Xi`/`Zi`; UI copy c276:13429-14755)
// Presence locates the session. Only a current Friend server row can confirm a seat. No join probes.

/** RoGold gave up after one hour (c276 `Zi` = 3,600,000 ms). */
export const GIVE_UP_MS = 3_600_000;
/** RoGold ticked every 6 s while sending a join test per tick; Roxtra only reads presence, at a calmer default (user range 5..60 s). */
export const DEFAULT_POLL_S = 15;
export const MIN_POLL_S = 5;
export const MAX_POLL_S = 60;
export const MAX_BACKOFF_MS = 300_000;
export const MAX_ERRORS = 5;               // consecutive failed lookups before the queue stops by itself

export type Presence = { type: number; placeId: number | null; gameId: string | null; location: string };
type Capacity = "open" | "full" | "unknown";
export type PresenceRes = { ok: true; presence: Presence | null; capacity?: Capacity } | { ok: false; status: number };

export type Phase = "idle" | "queued" | "launched" | "gaveup" | "cancelled" | "failed";
export type Seen = "unknown" | "offline" | "online" | "full" | "unverified" | "ingame" | "studio" | "nojoin" | "ratelimited" | "error";
export type QState = {
  phase: Phase; startedAt: number; checks: number; seen: Seen; where: string; errors: number;
  launchedAt: number | null; launchKey: string | null; failStatus: number;
};
export type QEvent =
  | { t: "start"; now: number }
  | { t: "cancel" }
  | { t: "tick"; now: number }
  | { t: "presence"; now: number; res: PresenceRes };
export type Effect = { kind: "launch"; url: string; placeId: number; gameId: string } | { kind: "giveup" } | null;

export const initial = (): QState => ({ phase: "idle", startedAt: 0, checks: 0, seen: "unknown", where: "", errors: 0, launchedAt: null, launchKey: null, failStatus: 0 });

const ID = /^[0-9A-Fa-f-]{8,64}$/;
const posInt = (v: unknown): number | null => { const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v; return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null; };

/** The user's entry from a presence/users answer. null when absent. Types: 0 offline, 1 online, 2 in game, 3 in Studio. */
export function parsePresence(raw: unknown, userId: number): Presence | null {
  const rows = (raw as { userPresences?: unknown })?.userPresences;
  if (!Array.isArray(rows)) return null;
  for (const r of rows) {
    const o = r as Record<string, unknown>;
    if (!o || typeof o !== "object" || Number(o.userId) !== userId) continue;
    const type = Number(o.userPresenceType);
    if (!Number.isInteger(type)) return null;
    const gid = typeof o.gameId === "string" && ID.test(o.gameId) ? o.gameId : null;
    return { type, placeId: posInt(o.placeId), gameId: gid, location: typeof o.lastLocation === "string" ? o.lastLocation.slice(0, 80) : "" };
  }
  return null;
}

/** Joinable = in an experience (type 2) with BOTH a place id and a server (game) id. Roblox hides those from people who may not follow. */
export const isJoinable = (p: Presence | null): p is Presence & { placeId: number; gameId: string } => !!p && p.type === 2 && p.placeId !== null && p.gameId !== null;

export function capacityOf(rows: unknown, job: string, uid: number): Capacity {
  const server = Array.isArray(rows) && rows.find((row) => row?.id === job);
  if (!Array.isArray(server?.players) || !server.players.some((p: { id?: unknown }) => p?.id === uid)) return "unknown";
  const { playing, maxPlayers } = server;
  if (!Number.isSafeInteger(playing) || !Number.isSafeInteger(maxPlayers) || playing < 1 || maxPlayers < 1) return "unknown";
  return playing >= maxPlayers ? "full" : "open";
}

export const launchUrl = (placeId: number, gameId: string) => `roblox://experiences/start?placeId=${placeId}&gameInstanceId=${encodeURIComponent(gameId)}`;

const seenOf = (p: Presence | null): Seen => (!p ? "unknown" : p.type === 0 ? "offline" : p.type === 3 ? "studio" : p.type === 2 ? "nojoin" : "online");

/** The whole state machine. Pure: returns the next state and at most one effect.
 *  - `start` is ignored while queued, otherwise it begins a fresh queue (the only way to launch again).
 *  - presence/tick events are ignored unless phase is "queued", so a late answer after cancel, give-up or launch does nothing.
 *  - the first verified opening moves to "launched" and returns exactly one launch effect; nothing after that can return another. */
export function reduce(s: QState, e: QEvent): [QState, Effect] {
  if (e.t === "start") {
    if (s.phase === "queued") return [s, null];
    return [{ ...initial(), phase: "queued", startedAt: e.now }, null];
  }
  if (e.t === "cancel") return s.phase === "queued" ? [{ ...s, phase: "cancelled" }, null] : [s, null];
  if (s.phase !== "queued") return [s, null];
  if (e.now - s.startedAt >= GIVE_UP_MS) return [{ ...s, phase: "gaveup" }, { kind: "giveup" }];
  if (e.t === "tick") return [s, null];
  const res = e.res;
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) return [{ ...s, phase: "failed", seen: "error", failStatus: res.status, checks: s.checks + 1 }, null];
    const errors = s.errors + 1;
    if (errors >= MAX_ERRORS) return [{ ...s, phase: "failed", seen: res.status === 429 ? "ratelimited" : "error", failStatus: res.status, errors, checks: s.checks + 1 }, null];
    return [{ ...s, errors, seen: res.status === 429 ? "ratelimited" : "error", failStatus: res.status, checks: s.checks + 1 }, null];
  }
  const p = res.presence;
  if (isJoinable(p)) {
    if (res.capacity !== "open") {
      const full = res.capacity === "full";
      const errors = full ? 0 : s.errors + 1;
      return [{ ...s, phase: errors >= MAX_ERRORS ? "failed" : "queued", seen: full ? "full" : "unverified", checks: s.checks + 1, errors }, null];
    }
    const key = p.gameId;
    return [{ ...s, phase: "launched", checks: s.checks + 1, errors: 0, seen: "ingame", where: p.location, launchedAt: e.now, launchKey: key },
      { kind: "launch", url: launchUrl(p.placeId, p.gameId), placeId: p.placeId, gameId: p.gameId }];
  }
  return [{ ...s, checks: s.checks + 1, errors: 0, seen: seenOf(p), where: p?.location ?? "" }, null];
}

/** Delay before the next lookup: the user's interval, doubled per consecutive failure (rate limits back off), capped. */
export function nextDelayMs(s: QState, pollS: number): number {
  const base = Math.min(MAX_POLL_S, Math.max(MIN_POLL_S, Math.round(pollS) || DEFAULT_POLL_S)) * 1000;
  return Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(s.errors, 6));
}

export const clampPoll = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.min(MAX_POLL_S, Math.max(MIN_POLL_S, Math.round(n))) : DEFAULT_POLL_S; };

/** One line for the card. `name` is the player's display name; `anon` (Streamer Mode hides friends) says "your friend" instead. */
export function statusLine(s: QState, name: string, anon = false): string {
  const Name = anon ? "Your friend" : name;
  if (anon) name = "your friend";
  switch (s.phase) {
    case "idle": return "";
    case "cancelled": return "Left the queue";
    case "gaveup": return "Left the queue after an hour without a joinable server.";
    case "launched": return ""; // the launch notice and the card's manual link say it once
    case "failed": return s.failStatus === 401 || s.failStatus === 403
      ? "Roblox refused the lookup (are you logged in?). Queue stopped. Try Join on their profile if available."
      : "Could not verify a seat. Queue stopped. Try Join on their profile if available.";
    case "queued": {
      if (s.seen === "full") return "Server full. Waiting for a seat.";
      if (s.seen === "unverified") return "Cannot verify a seat yet. Retrying. You can also use Join on their profile if available.";
      if (s.seen === "ratelimited") return `Roblox is rate limiting the lookup. Waiting longer before the next check. Waiting for a seat on ${name}'s server.`;
      if (s.seen === "error") return `Status lookup failed, trying again. Waiting for a seat on ${name}'s server.`;
      const state = s.checks === 0 ? "Checking..." : s.seen === "offline" ? `${Name} is offline.` : s.seen === "online" ? `${Name} is online but not in an experience.`
        : s.seen === "studio" ? `${Name} is in Roblox Studio.` : s.seen === "nojoin" ? `${Name} is in an experience you can't join (private or hidden).` : "Checking...";
      return `${state} Waiting for a seat on ${name}'s server.`;
    }
  }
}
