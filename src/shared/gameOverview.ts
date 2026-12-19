// Game page overview strip (content/gameOverview.ts): pure helpers, tested by test/unit/gameoverview.test.mjs.
// Data: games.roblox.com/v1/games?universeIds= (playing, visits, favoritedCount, maxPlayers, genre, created, updated, creator)
// and games.roblox.com/v1/games/votes?universeIds= (upVotes, downVotes).

export type GameStats = {
  playing: number | null; visits: number | null; favorites: number | null; maxPlayers: number | null;
  genre: string; created: number | null; updated: number | null;
  creator: { id: number; type: "User" | "Group"; name: string } | null;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const time = (v: unknown): number | null => { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? t : null; };

/** First row of the games API answer; null when it has no row. */
export function parseGame(resp: unknown): GameStats | null {
  const g = (resp as { data?: unknown[] } | null)?.data?.[0] as Record<string, unknown> | undefined;
  if (!g || typeof g !== "object") return null;
  const c = g.creator as { id?: unknown; type?: unknown; name?: unknown } | undefined;
  const cid = num(c?.id);
  const genre = [g.genre_l1, g.genre_l2].filter((x) => typeof x === "string" && x).join(" · ") || (typeof g.genre === "string" && g.genre !== "All" ? g.genre : "");
  return {
    playing: num(g.playing), visits: num(g.visits), favorites: num(g.favoritedCount), maxPlayers: num(g.maxPlayers),
    genre: String(genre), created: time(g.created), updated: time(g.updated),
    creator: cid && (c?.type === "User" || c?.type === "Group") ? { id: cid, type: c.type, name: String(c.name ?? "") } : null,
  };
}

/** Likes share, rounded DOWN to one decimal (Roblox never shows 99.96% as 100%). null without votes. */
export function likeRatio(resp: unknown): { up: number; down: number; pct: number } | null {
  const v = (resp as { data?: unknown[] } | null)?.data?.[0] as { upVotes?: unknown; downVotes?: unknown } | undefined;
  const up = num(v?.upVotes) ?? 0, down = num(v?.downVotes) ?? 0;
  if (up + down <= 0) return null;
  return { up, down, pct: Math.floor((up * 1000) / (up + down)) / 10 };
}

/** 950 -> "950", 12345 -> "12.3K", 1.25e9 -> "1.2B" (rounded down, so 999,999 never reads "1M"). */
export function compact(n: number): string {
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [d, s] of units) if (n >= d) { const v = Math.floor((n / d) * 10) / 10; return (v >= 100 ? Math.floor(v) : v).toString() + s; }
  return String(Math.floor(n));
}

/** Roblox's own stat style: if its text was abbreviated ("9.1M+") keep it abbreviated, else the full number with separators. */
export function statText(n: number, robloxText: string, locale?: string): string {
  return /\d\s*[KMBT]\+?\s*$/i.test(robloxText.trim()) ? `${compact(n)}${/\+\s*$/.test(robloxText) ? "+" : ""}` : n.toLocaleString(locale);
}

// ── players-this-session sparkline ──
export type Sample = [t: number, v: number];
export const SAMPLE_MS = 60_000; // one games read per minute at most
export const MAX_SAMPLES = 90;

/** Adds a sample (replacing one taken under half a minute ago), keeps the last MAX_SAMPLES, never mutates. */
export function pushSample(series: readonly Sample[], t: number, v: number, max = MAX_SAMPLES): Sample[] {
  const out = series.filter((s) => Array.isArray(s) && Number.isFinite(s[0]) && Number.isFinite(s[1]));
  const last = out[out.length - 1];
  if (last && t - last[0] < SAMPLE_MS / 2) out[out.length - 1] = [last[0], v];
  else out.push([t, v]);
  return out.slice(-max);
}

/** SVG path for the series in a w x h box (2 px inset so the stroke is not clipped). Flat series = a middle line. "" under 2 samples. */
export function sparkPath(series: readonly Sample[], w: number, h: number): string {
  if (series.length < 2) return "";
  const t0 = series[0][0], t1 = series[series.length - 1][0];
  const vs = series.map((s) => s[1]), lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = 2, X = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * pad);
  const Y = (v: number) => (hi === lo ? h / 2 : pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad));
  return series.map((s, i) => `${i ? "L" : "M"}${X(s[0]).toFixed(1)} ${Y(s[1]).toFixed(1)}`).join("");
}

/** "+120 since 3:04 PM" style change over the session: last minus first. null under 2 samples. */
export function sessionDelta(series: readonly Sample[]): number | null {
  return series.length < 2 ? null : series[series.length - 1][1] - series[0][1];
}

// ── badges ──
/** Roblox's rarity words for a win rate in percent (badge page "Rarity 0.0% (Impossible)"). */
export function rarityLabel(pct: number): string {
  const tiers: [number, string][] = [[90, "Freebie"], [80, "Cake Walk"], [50, "Easy"], [30, "Moderate"], [20, "Challenging"], [10, "Hard"], [5, "Extreme"], [1, "Insane"]];
  for (const [min, label] of tiers) if (pct >= min) return label;
  return "Impossible";
}

// ── links ──
/** Creator Hub pages of an experience (only shown to someone who can manage it). */
export const creatorHub = (universeId: number) => ({
  overview: `https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`,
  analytics: `https://create.roblox.com/dashboard/creations/experiences/${universeId}/analytics/overview`,
});

/** develop.roblox.com/v1/universes/multiget/permissions?ids= -> can the viewer manage this universe. */
export function canManage(resp: unknown, universeId: number): boolean {
  const rows = (resp as { data?: unknown[] } | null)?.data;
  return Array.isArray(rows) && rows.some((r) => (r as { universeId?: unknown }).universeId === universeId && (r as { canManage?: unknown }).canManage === true);
}

/** "More from this creator": games.roblox.com v2 user/group games rows -> up to `max` other experiences. */
export type MiniGame = { universeId: number; placeId: number; name: string; visits: number };
export function creatorGames(resp: unknown, exceptUniverse: number, max = 12): MiniGame[] {
  const out: MiniGame[] = [];
  for (const r of ((resp as { data?: unknown[] } | null)?.data ?? []) as Record<string, unknown>[]) {
    const universeId = num(r?.id), placeId = num((r?.rootPlace as { id?: unknown } | undefined)?.id);
    if (!universeId || !placeId || universeId === exceptUniverse) continue;
    out.push({ universeId, placeId, name: String(r.name ?? ""), visits: num(r.placeVisits) ?? 0 });
  }
  return out.sort((a, b) => b.visits - a.visits).slice(0, max);
}
