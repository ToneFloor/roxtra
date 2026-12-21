// Queue to join as a state machine: no page, no requests, no clock of its own.
// Presence says which server the friend is in. Only that server's own row in the friends list can confirm a free seat; nothing tries to join.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (c276:9296-9440 state machine, one-hour limit; words c276:13429-14755)
export const GIVE_UP_MS = 3_600_000, DEFAULT_POLL_S = 15, MIN_POLL_S = 5, MAX_POLL_S = 60, MAX_BACKOFF_MS = 300_000;
/** Failed checks in a row before the queue stops by itself. */
export const MAX_ERRORS = 5;

/** type: 0 offline, 1 website, 2 in a game, 3 in Studio. */
export type Presence = { type: number; placeId: number | null; gameId: string | null; location: string };
export type Capacity = "open" | "full" | "unknown";
export type PresenceRes = { ok: true; presence: Presence | null; capacity?: Capacity } | { ok: false; status: number };
export type Phase = "idle" | "queued" | "launched" | "gaveup" | "cancelled" | "failed";
export type Seen = "unknown" | "offline" | "online" | "full" | "unverified" | "ingame" | "studio" | "nojoin" | "ratelimited" | "error";
export type QState = { phase: Phase; startedAt: number; checks: number; seen: Seen; where: string; errors: number; launchedAt: number | null; launchKey: string | null; failStatus: number };
export type QEvent = { t: "start"; now: number } | { t: "cancel" } | { t: "tick"; now: number } | { t: "presence"; now: number; res: PresenceRes };
export type Effect = { kind: "launch"; url: string; placeId: number; gameId: string } | { kind: "giveup" } | null;

export const initial = (): QState => ({ phase: "idle", startedAt: 0, checks: 0, seen: "unknown", where: "", errors: 0, launchedAt: null, launchKey: null, failStatus: 0 });

const whole = (v: unknown): number | null => { const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v; return Number.isSafeInteger(n) && (n as number) > 0 ? n as number : null; };
export function parsePresence(raw: unknown, userId: number): Presence | null {
  const list = (raw as { userPresences?: unknown } | null)?.userPresences, o = Array.isArray(list) ? list.find((r) => Number(r?.userId) === userId) as Record<string, unknown> | undefined : undefined;
  const type = Number(o?.["userPresenceType"]), job = o?.["gameId"], place = o?.["lastLocation"];
  if (!o || !Number.isInteger(type)) return null;
  return { type, placeId: whole(o["placeId"]), gameId: typeof job === "string" && /^[0-9a-f-]{8,64}$/i.test(job) ? job : null, location: typeof place === "string" ? place.slice(0, 80) : "" };
}
/** Roblox leaves the server out for people who may not follow. */
export const isJoinable = (p: Presence | null): p is Presence & { placeId: number; gameId: string } => p?.type === 2 && p.placeId !== null && p.gameId !== null;

/** Unknown unless the row is that server and lists this friend. */
export function capacityOf(servers: unknown, job: string, uid: number): Capacity {
  const s = Array.isArray(servers) ? servers.find((x) => x?.id === job) as { players?: unknown; playing?: unknown; maxPlayers?: unknown } | undefined : undefined;
  if (!Array.isArray(s?.players) || !s.players.some((p) => p?.id === uid)) return "unknown";
  const { playing, maxPlayers } = s, real = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
  return !real(playing) || !real(maxPlayers) ? "unknown" : playing >= maxPlayers ? "full" : "open";
}
export const launchUrl = (placeId: number, gameId: string): string => `roblox://experiences/start?placeId=${placeId}&gameInstanceId=${encodeURIComponent(gameId)}`;

/** The next state and at most one thing to do. Only the step from "queued" to "launched" gives a launch, so one queue launches once, and an
 *  answer that comes after leaving, giving up or launching does nothing. */
export function reduce(s: QState, e: QEvent): [QState, Effect] {
  if (e.t === "start") return s.phase === "queued" ? [s, null] : [{ ...initial(), phase: "queued", startedAt: e.now }, null];
  if (s.phase !== "queued") return [s, null];
  if (e.t === "cancel") return [{ ...s, phase: "cancelled" }, null];
  if (e.now - s.startedAt >= GIVE_UP_MS) return [{ ...s, phase: "gaveup" }, { kind: "giveup" }];
  if (e.t === "tick") return [s, null];
  const next = { ...s, checks: s.checks + 1 }, { res } = e;
  const failed = (seen: Seen, status = s.failStatus): QState => ({ ...next, seen, failStatus: status, errors: s.errors + 1, phase: s.errors + 1 >= MAX_ERRORS ? "failed" : "queued" });
  if (!res.ok) return [res.status === 401 || res.status === 403 ? { ...next, phase: "failed", seen: "error", failStatus: res.status } : failed(res.status === 429 ? "ratelimited" : "error", res.status), null];
  const p = res.presence;
  if (!isJoinable(p)) return [{ ...next, errors: 0, seen: !p ? "unknown" : p.type === 0 ? "offline" : p.type === 2 ? "nojoin" : p.type === 3 ? "studio" : "online", where: p?.location ?? "" }, null];
  if (res.capacity === "full") return [{ ...next, errors: 0, seen: "full" }, null];
  if (res.capacity !== "open") return [failed("unverified"), null];
  return [{ ...next, phase: "launched", errors: 0, seen: "ingame", where: p.location, launchedAt: e.now, launchKey: p.gameId }, { kind: "launch", url: launchUrl(p.placeId, p.gameId), placeId: p.placeId, gameId: p.gameId }];
}

export const clampPoll = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.min(MAX_POLL_S, Math.max(MIN_POLL_S, Math.round(n))) : DEFAULT_POLL_S; };
/** Twice as long after every failure. */
export const nextDelayMs = (s: QState, pollS: number): number => Math.min(MAX_BACKOFF_MS, clampPoll(Math.round(pollS) || DEFAULT_POLL_S) * 1000 * 2 ** Math.min(s.errors, 6));

/** `anon`: streamer mode hides friends' names. */
export function statusLine(s: QState, name: string, anon = false): string {
  const who = anon ? "your friend" : name, Who = anon ? "Your friend" : name, wait = `Waiting for a seat on ${who}'s server.`, self = "Queue stopped. Try Join on their profile if available.";
  if (s.phase === "cancelled") return "Left the queue";
  if (s.phase === "gaveup") return "Left the queue after an hour without a joinable server.";
  if (s.phase === "failed") return `${s.failStatus === 401 || s.failStatus === 403 ? "Roblox refused the lookup (are you logged in?)." : "Could not verify a seat."} ${self}`;
  if (s.phase !== "queued") return ""; // after a launch the notice says it
  switch (s.seen) {
    case "full": return "Server full. Waiting for a seat.";
    case "unverified": return "Cannot verify a seat yet. Retrying. You can also use Join on their profile if available.";
    case "ratelimited": return `Roblox is rate limiting the lookup. Waiting longer before the next check. ${wait}`;
    case "error": return `Status lookup failed, trying again. ${wait}`;
  }
  const state = !s.checks ? "Checking..." : { offline: `${Who} is offline.`, online: `${Who} is online but not in an experience.`, studio: `${Who} is in Roblox Studio.`, nojoin: `${Who} is in an experience you can't join (private or hidden).`, unknown: "Checking...", ingame: "Checking..." }[s.seen];
  return `${state} ${wait}`;
}
