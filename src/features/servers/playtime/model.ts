// Playtime without storage or page: dates, one minute of play, totals, the year grid, words.
// Shapes are 0.8.0's: rx.pt.m.YYYY-MM DayMap, rx.pt.recent Session[], rx.pt.games GameInfo by game, rx.pt.meta Meta. The first three belong
// to one account ("...@42"). Days are the user's own calendar days; counting days is done in UTC, so a clock change never moves one.
export type DayMap = Record<string, Record<string, number>>;
/** u game, rp its first place, p place, s start, e end, n minutes. */
export type Session = { u: string; rp: number; p: number; s: number; e: number; n: number };
export type GameInfo = { rp: number; p: number[]; t: number };
export type Tick = { u: string; p: number; rp: number };
export type Meta = {
  lastTick?: number; lastOk?: number; backoffUntil?: number; backoffStep?: number; lastPrune?: string; status?: string; statusAt?: number;
  /** Month keys known to be stored, all accounts. shardScan: the month in which their names were last looked up. */
  shards?: string[]; shardScan?: string;
};

export const KEEP_DAYS = 400, RECENT_MS = 7 * 86_400_000, MAX_PER_DAY = 80, MAX_RECENT = 1500, MAX_GAMES = 300;
/** One missed minute does not end a session. */
export const SESSION_GAP_MS = 4 * 60_000;
/** Games past the 80 a day, and play Roblox gave no game for. */
export const OTHER = "-1", UNKNOWN = "0";
export const K_PREFIX = "rx.pt.", K_MONTH = "rx.pt.m.", K_RECENT = "rx.pt.recent", K_GAMES = "rx.pt.games", K_META = "rx.pt.meta", K_NAMES = "rx.pt.names";

// ── days ──
const two = (n: number) => String(n).padStart(2, "0"), DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const utc = (day: string): number => { const m = DAY.exec(day); if (!m) throw new Error(`Not a day: ${day}`); return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])); };
export const isDayKey = (s: unknown): s is string => typeof s === "string" && DAY.test(s);
export function dayKey(ms: number): string { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }
export const monthOf = (day: string): string => day.slice(0, 7);
export const addDays = (day: string, n: number): string => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / 86_400_000);
/** 0 is Sunday. */
export const weekday = (day: string): number => new Date(utc(day)).getUTCDay();
export const windowStart = (today: string, n: number): string => addDays(today, 1 - n);

// ── keys: "base@account" ──
const user = (v: unknown): number | null => { const n = typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v; return Number.isSafeInteger(n) && (n as number) > 0 ? n as number : null; };
const split = (key: string): [base: string, user: number | null] => { const m = /^(.+)@(\d{1,15})$/.exec(key); return m ? [m[1]!, user(m[2])] : [key, null]; };

/** The months that can hold kept days, newest first. With an account: its own keys, or none when the account is unknown. */
export function monthKeysBack(today: string, days = KEEP_DAYS, userId?: unknown): string[] {
  const out: string[] = [], id = user(userId), oldest = monthOf(windowStart(today, days));
  if (userId !== undefined && id === null) return out;
  for (let m = monthOf(today); m >= oldest; m = monthOf(addDays(`${m}-01`, -1))) out.push(K_MONTH + m + (id === null ? "" : `@${id}`));
  return out;
}
/** Everything one account's view needs. */
export const playtimeKeys = (today: string, userId: unknown): string[] => user(userId) === null ? [] : [...monthKeysBack(today, KEEP_DAYS, userId), `${K_RECENT}@${user(userId)}`, `${K_GAMES}@${user(userId)}`];
export const playtimeKeysOfUser = (all: readonly string[], userId: unknown): string[] => {
  const id = user(userId);
  return id === null ? [] : all.filter((k) => { const [base, who] = split(k); return who === id && base.startsWith(K_PREFIX) && base !== K_NAMES; });
};
export const expiredMonthKeys = (keys: readonly string[], today: string, keep = KEEP_DAYS): string[] => {
  const oldest = monthOf(windowStart(today, keep));
  return keys.filter((k) => { const [base] = split(k); return base.startsWith(K_MONTH) && base.slice(K_MONTH.length) < oldest; });
};

// ── one minute ──
const whole = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
/** null: an answer that can't be read, which counts nothing. Only "in a game" is play: not the website, not Studio. */
export function parsePresence(json: unknown, userId: number): null | { inGame: false } | ({ inGame: true } & Tick) {
  const list = (json as { userPresences?: unknown } | null)?.userPresences;
  const me = Array.isArray(list) ? list.find((x) => x?.userId === userId) as Record<string, unknown> | undefined : undefined;
  if (typeof me?.["userPresenceType"] !== "number") return null;
  if (me["userPresenceType"] !== 2) return { inGame: false };
  const u = whole(me["universeId"]), p = whole(me["placeId"]);
  return { inGame: true, u: u ? String(u) : UNKNOWN, p, rp: whole(me["rootPlaceId"]) || p };
}

export type Store = { month: DayMap; recent: Session[]; games: Record<string, GameInfo> };
/** The store after `minutes` more of play. Nothing given is changed. `month` is the one `now` falls in. */
export function addTick(st: Store, tick: Tick, now: number, minutes = 1): Store {
  const day = dayKey(now), row = { ...st.month[day] }, key = tick.u in row || Object.keys(row).length < MAX_PER_DAY ? tick.u : OTHER;
  row[key] = (row[key] ?? 0) + minutes;
  const recent = [...st.recent], last = recent.at(-1);
  if (last && last.u === tick.u && last.p === tick.p && now >= last.e && now - last.e <= SESSION_GAP_MS) recent[recent.length - 1] = { ...last, e: now, n: last.n + minutes };
  else recent.push({ u: tick.u, rp: tick.rp, p: tick.p, s: now, e: now, n: minutes });
  const games = { ...st.games };
  if (tick.u !== UNKNOWN) {
    const g = games[tick.u], seen = g?.p ?? [];
    games[tick.u] = { rp: tick.rp || g?.rp || 0, p: tick.p && !seen.includes(tick.p) ? [...seen, tick.p].slice(-4) : [...seen], t: now };
  }
  return { month: { ...st.month, [day]: row }, recent: pruneRecent(recent, now), games: pruneGames(games) };
}

// ── limits. Unchanged input comes back as the same object ──
export function pruneRecent(recent: Session[], now: number): Session[] {
  const keep = recent.filter((s) => s.e >= now - RECENT_MS).slice(-MAX_RECENT);
  return keep.length === recent.length ? recent : keep;
}
export function pruneGames(games: Record<string, GameInfo>): Record<string, GameInfo> {
  const all = Object.entries(games);
  return all.length <= MAX_GAMES ? games : Object.fromEntries(all.sort(([, a], [, b]) => b.t - a.t).slice(0, MAX_GAMES));
}
export function pruneDays(days: DayMap, today: string, keep = KEEP_DAYS): DayMap {
  const all = Object.entries(days), oldest = windowStart(today, keep), good = all.filter(([d, row]) => isDayKey(d) && d >= oldest && d <= today && row && typeof row === "object");
  return good.length === all.length ? days : Object.fromEntries(good);
}

/** One set of days from month keys. With an account: only its own months. */
export function mergeMonths(stored: Readonly<Record<string, unknown>>, userId?: unknown): DayMap {
  const out: DayMap = {}, id = user(userId);
  for (const [k, v] of Object.entries(stored)) {
    const [base, who] = split(k);
    if (!base.startsWith(K_MONTH) || !v || typeof v !== "object" || (userId !== undefined && (id === null || who !== id))) continue;
    for (const [d, row] of Object.entries(v as DayMap)) if (isDayKey(d) && row && typeof row === "object") out[d] = row;
  }
  return out;
}

// ── totals ──
const sum = (row: Readonly<Record<string, number>>): number => Object.values(row).reduce((n, v) => v > 0 ? n + v : n, 0);
const inside = (days: DayMap, today: string, n: number) => { const from = windowStart(today, n); return Object.entries(days).filter(([d]) => d >= from && d <= today); };

export const dayTotals = (days: DayMap): Record<string, number> => Object.fromEntries(Object.entries(days).map(([d, row]) => [d, sum(row)] as const).filter(([, t]) => t > 0));
export const totalInWindow = (days: DayMap, today: string, n: number, universe?: string): number => inside(days, today, n).reduce((t, [, row]) => t + (universe === undefined ? sum(row) : Math.max(0, row[universe] ?? 0)), 0);
/** Of all known game names only those of this account's own games: the cache of names is shared by every account. */
export function namesIn<T>(k: Pick<Store, "recent" | "games"> & { days: DayMap }, names: Readonly<Record<string, T>>): Record<string, T> {
  const own = new Set([...Object.values(k.days).flatMap((row) => Object.keys(row)), ...k.recent.map((s) => s.u), ...Object.keys(k.games)]);
  return Object.fromEntries(Object.entries(names).filter(([u]) => own.has(u)));
}
export const playedDays = (days: DayMap, today: string, n: number): number => inside(days, today, n).filter(([, row]) => sum(row) > 0).length;
export function topGames(days: DayMap, today: string, n: number, limit = 10): { u: string; minutes: number }[] {
  const all = new Map<string, number>();
  for (const [, row] of inside(days, today, n)) for (const [u, m] of Object.entries(row)) if (m > 0) all.set(u, (all.get(u) ?? 0) + m);
  return [...all].map(([u, minutes]) => ({ u, minutes })).sort((a, b) => b.minutes - a.minutes || Number(a.u) - Number(b.u)).slice(0, limit);
}
/** The game a place belongs to, as far as this account played it: by first place, then by any place. */
export function universeForPlace(games: Readonly<Record<string, GameInfo>>, placeId: number): string | null {
  if (!placeId) return null;
  const all = Object.entries(games);
  return (all.find(([, g]) => g.rp === placeId) ?? all.find(([, g]) => g.p.includes(placeId)))?.[0] ?? null;
}

// ── the year ──
/** Quarters of the days with play, so one marathon does not make every other day pale. */
export function heatScale(values: readonly number[]): [number, number, number] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b), at = (q: number) => v[Math.floor(q * (v.length - 1))]!;
  return v.length ? [at(0.25), at(0.5), at(0.75)] : [1, 2, 3];
}
export type Level = 0 | 1 | 2 | 3 | 4;
export const heatLevel = (minutes: number, [a, b, c]: readonly [number, number, number]): Level => !(minutes > 0) ? 0 : minutes <= a ? 1 : minutes <= b ? 2 : minutes <= c ? 3 : 4;
export type Cell = { day: string; minutes: number; level: Level } | null;
/** One column a week, Sunday first; today is in the last one and the days after it are null. */
export function buildGrid(today: string, totals: Readonly<Record<string, number>>, weeks = 53): { cols: Cell[][]; monthLabels: { col: number; month: number }[] } {
  const start = addDays(today, -weekday(today) - (weeks - 1) * 7), days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const scale = heatScale(days.map((d) => d <= today ? totals[d] ?? 0 : 0)), cells = days.map((day): Cell => { if (day > today) return null; const minutes = totals[day] ?? 0; return { day, minutes, level: heatLevel(minutes, scale) }; });
  const cols = Array.from({ length: weeks }, (_, w) => cells.slice(w * 7, w * 7 + 7)), monthLabels: { col: number; month: number }[] = [];
  cols.forEach((c, col) => { const month = Number(c[0]!.day.slice(5, 7)) - 1; if (month !== monthLabels.at(-1)?.month) monthLabels.push({ col, month }); });
  return { cols, monthLabels };
}

// ── words ──
/** "45m", "12h 30m", "3h" */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60);
  return [h ? `${h}h` : "", m % 60 || !h ? `${m % 60}m` : ""].filter(Boolean).join(" ");
}
/** "45 min", "1.5 h", "130 h" */
export function formatHours(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m} min` : `${m < 6000 ? Number((m / 60).toFixed(1)) : Math.round(m / 60)} h`;
}

// ── Roblox's own 7 days ──
export const WEEKLY_SCREENTIME_URL = "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe";
/** Roblox lists the top games only: a game that is not there is unknown (null), not zero. */
export function weeklyMinutesFor(json: unknown, universeId: unknown): number | null {
  const list = (json as { universeWeeklyScreentimes?: unknown } | null)?.universeWeeklyScreentimes, want = Number(universeId);
  if (!Array.isArray(list) || !Number.isInteger(want) || want <= 0) return null;
  const m = (list as ({ universeId?: unknown; weeklyMinutes?: unknown } | null)[]).find((r) => Number(r?.universeId) === want)?.weeklyMinutes;
  return typeof m === "number" && Number.isFinite(m) && m >= 0 ? m : null;
}
