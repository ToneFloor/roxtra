// Pure playtime logic (no chrome.* / no DOM): bucketing, aggregation, heatmap levels, pruning.
// Storage shape (written by src/background/playtime.ts, read by the Playtime page and the game-page chip):
//   rx.pt.m.YYYY-MM  DayMap   { "YYYY-MM-DD": { "<universeId>": minutes } }   daily totals, kept 400 days
//   rx.pt.recent     Session[] contiguous runs in one game, kept 7 days (this replaces per-minute rows)
//   rx.pt.games      Record<universeId, GameInfo>   which places belong to a universe (chip lookup, names)
//   rx.pt.meta       Meta     polling bookkeeping (nothing is kept in service-worker memory)         GLOBAL
//   rx.pt.names      game names (public data)                                                       GLOBAL
// The first three are PER ROBLOX ACCOUNT: the real key carries the user id ("rx.pt.recent@42", "rx.pt.m.2026-12@42"), see
// src/shared/userScope.ts. Old unscoped keys are moved to the signed-in user once (migratePlaytime).
import { baseOf, keysOfUser, migrateUnscoped, scopedKey, validUserId, type Area } from "./userScope";
// All day keys are LOCAL calendar dates, and key arithmetic is done on UTC so daylight-saving never shifts a day.

export type DayMap = Record<string, Record<string, number>>;
export type Session = { u: string; rp: number; p: number; s: number; e: number; n: number };
export type GameInfo = { rp: number; p: number[]; t: number };
export type Tick = { u: string; p: number; rp: number };
export type Meta = {
  lastTick?: number; lastOk?: number; backoffUntil?: number; backoffStep?: number;
  lastPrune?: string; status?: string; statusAt?: number;
  /** Month shard keys the worker knows (every account); undefined = not known yet. shardScan = the month their names were last scanned. */
  shards?: string[]; shardScan?: string;
};

export const KEEP_DAYS = 400;
export const RECENT_MS = 7 * 24 * 3600_000;
export const MAX_PER_DAY = 80;       // distinct games per day; extras fold into OTHER
export const MAX_RECENT = 1500;      // hard cap on session rows
export const MAX_GAMES = 300;        // hard cap on the universe index
export const SESSION_GAP_MS = 4 * 60_000; // ticks are 60 s apart; tolerate a missed one
export const OTHER = "-1";           // folded games
export const UNKNOWN = "0";          // in a game but Roblox gave no universe id
export const K_MONTH = "rx.pt.m.";
export const K_RECENT = "rx.pt.recent";
export const K_GAMES = "rx.pt.games";
export const K_META = "rx.pt.meta";
export const K_PREFIX = "rx.pt.";
export const K_NAMES = "rx.pt.names";

// ── Dates ────────────────────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const utcOf = (day: string) => { const m = DAY_RE.exec(day); if (!m) throw new Error("bad day " + day); return Date.UTC(+m[1], +m[2] - 1, +m[3]); };
const keyOfUtc = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

/** Local calendar date of a timestamp. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const monthOf = (day: string) => day.slice(0, 7);
export const addDays = (day: string, n: number) => keyOfUtc(utcOf(day) + n * 86400_000);
export const daysBetween = (a: string, b: string) => Math.round((utcOf(b) - utcOf(a)) / 86400_000);
export const weekday = (day: string) => new Date(utcOf(day)).getUTCDay(); // 0 = Sunday
export const isDayKey = (s: unknown): s is string => typeof s === "string" && DAY_RE.test(s);

export const PT_GROUP = "pt";
/** Base keys that hold ONE account's playtime (the month shards come from monthKeysBack). */
export const PT_USER_BASES = [K_RECENT, K_GAMES];

/** Storage keys of every month that can hold data inside the retention window, newest first. With `userId` the keys are that
 *  account's own (scoped); without it they are the legacy unscoped keys (only the migration and old readers use those). */
export function monthKeysBack(today: string, days = KEEP_DAYS, userId?: unknown): string[] {
  const out: string[] = [];
  const first = monthOf(addDays(today, -(days - 1)));
  let [y, m] = monthOf(today).split("-").map(Number);
  for (;;) {
    const k = `${y}-${pad(m)}`;
    out.push(userId === undefined ? K_MONTH + k : (scopedKey(K_MONTH + k, userId) ?? ""));
    if (k <= first) break;
    if (--m === 0) { m = 12; y--; }
  }
  return userId === undefined ? out : out.filter(Boolean);
}

/** Every storage key one account's playtime view needs: its month shards, sessions and game index. [] for an unknown user. */
export const playtimeKeys = (today: string, userId: unknown): string[] =>
  validUserId(userId) === null ? [] : [...monthKeysBack(today, KEEP_DAYS, userId), ...PT_USER_BASES.map((b) => scopedKey(b, userId)!)];

/** Moves legacy unscoped playtime keys to the signed-in user (once). Safe to call from the worker, the page and the chip. */
export const migratePlaytime = (area: Area, userId: unknown, now: number): Promise<boolean> =>
  migrateUnscoped(area, PT_GROUP, userId, [...PT_USER_BASES, ...monthKeysBack(dayKey(now))], now);

/** Storage keys (of `all`) that hold this account's playtime, shards and sessions alike. Never another account's. */
export const playtimeKeysOfUser = (all: string[], userId: unknown): string[] => keysOfUser(all, userId, [K_PREFIX]).filter((k) => baseOf(k) !== K_NAMES);

// ── Presence parsing ─────────────────────────────────────────────────────────
const posInt = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** null = malformed (never counted); {inGame:false} = online/offline/studio; else the game. */
export function parsePresence(json: unknown, userId: number): null | { inGame: false } | ({ inGame: true } & Tick) {
  const list = (json as { userPresences?: unknown })?.userPresences;
  if (!Array.isArray(list)) return null;
  const me = list.find((x) => x && typeof x === "object" && (x as { userId?: number }).userId === userId) as Record<string, unknown> | undefined;
  if (!me || typeof me.userPresenceType !== "number") return null;
  if (me.userPresenceType !== 2) return { inGame: false }; // 0 offline, 1 website, 3 Studio, 4 invisible: not "playing"
  const u = posInt(me.universeId);
  return { inGame: true, u: u ? String(u) : UNKNOWN, p: posInt(me.placeId), rp: posInt(me.rootPlaceId) || posInt(me.placeId) };
}

// ── Recording one tick (copy-on-write: inputs are never mutated) ─────────────
export type Store = { month: DayMap; recent: Session[]; games: Record<string, GameInfo> };

/** Add `minutes` of play in `tick` at time `now`. `month` must be the DayMap for dayKey(now). */
export function addTick(st: Store, tick: Tick, now: number, minutes = 1): Store {
  const month: DayMap = { ...st.month };
  const day = dayKey(now);
  const row = { ...(month[day] ?? {}) };
  let key = tick.u;
  if (!(key in row) && Object.keys(row).length >= MAX_PER_DAY) key = OTHER;
  row[key] = (row[key] ?? 0) + minutes;
  month[day] = row;

  const recent = st.recent.slice();
  const last = recent[recent.length - 1];
  if (last && last.u === tick.u && last.p === tick.p && now >= last.e && now - last.e <= SESSION_GAP_MS) {
    recent[recent.length - 1] = { ...last, e: now, n: last.n + minutes };
  } else {
    recent.push({ u: tick.u, rp: tick.rp, p: tick.p, s: now, e: now, n: minutes });
  }

  const games = { ...st.games };
  if (tick.u !== UNKNOWN) {
    const g = games[tick.u];
    const p = g ? g.p.slice() : [];
    if (tick.p && !p.includes(tick.p)) { p.push(tick.p); if (p.length > 4) p.shift(); }
    games[tick.u] = { rp: tick.rp || g?.rp || 0, p, t: now };
  }
  return { month, recent: pruneRecent(recent, now), games: pruneGames(games) };
}

// ── Pruning ──────────────────────────────────────────────────────────────────
export function pruneRecent(recent: Session[], now: number): Session[] {
  const keep = recent.filter((s) => s.e >= now - RECENT_MS);
  return keep.length > MAX_RECENT ? keep.slice(keep.length - MAX_RECENT) : keep.length === recent.length ? recent : keep;
}
export function pruneGames(games: Record<string, GameInfo>): Record<string, GameInfo> {
  const ids = Object.keys(games);
  if (ids.length <= MAX_GAMES) return games;
  const keep = ids.sort((a, b) => games[b].t - games[a].t).slice(0, MAX_GAMES);
  return Object.fromEntries(keep.map((k) => [k, games[k]]));
}
/** Drop days older than KEEP_DAYS and malformed rows. Returns the same object when nothing changed. */
export function pruneDays(days: DayMap, today: string, keep = KEEP_DAYS): DayMap {
  const oldest = addDays(today, -(keep - 1));
  let changed = false;
  const out: DayMap = {};
  for (const [d, row] of Object.entries(days)) {
    if (!isDayKey(d) || d < oldest || d > today || !row || typeof row !== "object") { changed = true; continue; }
    out[d] = row;
  }
  return changed ? out : days;
}
/** Which stored month keys are wholly outside the retention window (safe to delete). */
export function expiredMonthKeys(keys: string[], today: string, keep = KEEP_DAYS): string[] {
  const oldestMonth = monthOf(addDays(today, -(keep - 1)));
  return keys.filter((k) => { const b = baseOf(k); return b.startsWith(K_MONTH) && b.slice(K_MONTH.length) < oldestMonth; });
}

// ── Merging the month shards ─────────────────────────────────────────────────
/** With `userId` only that account's shards are merged (another account's, or an unscoped legacy shard, is ignored). */
export function mergeMonths(shards: Record<string, unknown>, userId?: unknown): DayMap {
  const out: DayMap = {};
  const want = userId === undefined ? undefined : validUserId(userId);
  for (const [k, v] of Object.entries(shards)) {
    if (!k.startsWith(K_MONTH) || !v || typeof v !== "object") continue;
    if (want !== undefined && (want === null || keysOfUser([k], want, [K_MONTH]).length === 0)) continue;
    for (const [d, row] of Object.entries(v as DayMap)) if (isDayKey(d) && row && typeof row === "object") out[d] = row;
  }
  return out;
}

// ── Aggregation ──────────────────────────────────────────────────────────────
const rowSum = (row: Record<string, number>) => { let t = 0; for (const v of Object.values(row)) if (v > 0) t += v; return t; };

/** Minutes per day (all games). */
export function dayTotals(days: DayMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [d, row] of Object.entries(days)) { const t = rowSum(row); if (t > 0) out[d] = t; }
  return out;
}
/** First day inside a window of `n` days ending today (inclusive). */
export const windowStart = (today: string, n: number) => addDays(today, -(n - 1));

export function topGames(days: DayMap, today: string, n: number, limit = 10): { u: string; minutes: number }[] {
  const from = windowStart(today, n);
  const sum = new Map<string, number>();
  for (const [d, row] of Object.entries(days)) {
    if (d < from || d > today) continue;
    for (const [u, m] of Object.entries(row)) if (m > 0) sum.set(u, (sum.get(u) ?? 0) + m);
  }
  return [...sum].map(([u, minutes]) => ({ u, minutes })).sort((a, b) => b.minutes - a.minutes || Number(a.u) - Number(b.u)).slice(0, limit);
}
export function totalInWindow(days: DayMap, today: string, n: number, universe?: string): number {
  const from = windowStart(today, n);
  let t = 0;
  for (const [d, row] of Object.entries(days)) {
    if (d < from || d > today) continue;
    t += universe === undefined ? rowSum(row) : Math.max(0, row[universe] ?? 0);
  }
  return t;
}
export const playedDays = (days: DayMap, today: string, n: number) => {
  const from = windowStart(today, n); let c = 0;
  for (const [d, row] of Object.entries(days)) if (d >= from && d <= today && rowSum(row) > 0) c++;
  return c;
};
/** Universe id for a place the user has played, via the index (root place first, then any seen place). */
export function universeForPlace(games: Record<string, GameInfo>, placeId: number): string | null {
  if (!placeId) return null;
  for (const [u, g] of Object.entries(games)) if (g.rp === placeId) return u;
  for (const [u, g] of Object.entries(games)) if (g.p.includes(placeId)) return u;
  return null;
}

// ── Heatmap ──────────────────────────────────────────────────────────────────
/** Quartile thresholds of the non-zero days: levels 1..4 are (<=q1, <=q2, <=q3, above). */
export function heatScale(values: number[]): [number, number, number] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [1, 2, 3];
  const q = (p: number) => v[Math.floor(p * (v.length - 1))];
  return [q(0.25), q(0.5), q(0.75)];
}
export function heatLevel(minutes: number, scale: [number, number, number]): 0 | 1 | 2 | 3 | 4 {
  if (!(minutes > 0)) return 0;
  if (minutes <= scale[0]) return 1;
  if (minutes <= scale[1]) return 2;
  if (minutes <= scale[2]) return 3;
  return 4;
}
export type Cell = { day: string; minutes: number; level: 0 | 1 | 2 | 3 | 4 } | null;
/** Weeks as columns (Sunday first), last column holds today; cells after today are null. */
export function buildGrid(today: string, totals: Record<string, number>, weeks = 53): { cols: Cell[][]; monthLabels: { col: number; month: number }[] } {
  const lastSunday = addDays(today, -weekday(today));
  const start = addDays(lastSunday, -(weeks - 1) * 7);
  const inWindow: number[] = [];
  for (let i = 0; i < weeks * 7; i++) { const d = addDays(start, i); if (d <= today) inWindow.push(totals[d] ?? 0); }
  const scale = heatScale(inWindow);
  const cols: Cell[][] = [];
  const monthLabels: { col: number; month: number }[] = [];
  let prevMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const col: Cell[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, w * 7 + i);
      if (day > today) { col.push(null); continue; }
      const minutes = totals[day] ?? 0;
      col.push({ day, minutes, level: heatLevel(minutes, scale) });
    }
    const first = col[0] ?? col.find(Boolean);
    if (first) {
      const month = Number(first.day.slice(5, 7)) - 1;
      if (month !== prevMonth) { monthLabels.push({ col: w, month }); prevMonth = month; }
    }
    cols.push(col);
  }
  return { cols, monthLabels };
}

// ── Formatting ───────────────────────────────────────────────────────────────
/** "45m", "12h 30m", "3h". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}
/** Chip text: "45 min", "1.5 h", "12 h", "130 h". */
export function formatHours(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = m / 60;
  return h < 100 ? `${Number(h.toFixed(1))} h` : `${Math.round(h)} h`;
}

// ── Roblox's own 7-day screen time per game ──────────────────────────────────
/** `GET apis.roblox.com/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe` (no parameters). Shape as read from
 *  the answer: { universeWeeklyScreentimes: [{ universeId, weeklyMinutes }] }. Roblox lists only the account's top games, so a game that is
 *  not in the list is "unknown", not "zero": this returns null for it, and for any answer that does not look like that. */
export const WEEKLY_SCREENTIME_URL = "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe";
export function weeklyMinutesFor(resp: unknown, universeId: unknown): number | null {
  const list = (resp as { universeWeeklyScreentimes?: unknown } | null)?.universeWeeklyScreentimes;
  const want = Number(universeId);
  if (!Array.isArray(list) || !Number.isInteger(want) || want <= 0) return null;
  for (const r of list as { universeId?: unknown; weeklyMinutes?: unknown }[]) {
    if (Number(r?.universeId) !== want) continue;
    return typeof r.weeklyMinutes === "number" && Number.isFinite(r.weeklyMinutes) && r.weeklyMinutes >= 0 ? r.weeklyMinutes : null;
  }
  return null;
}
