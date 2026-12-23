// The numbers of an experience: reading, wording and the players-this-session line. Pure.
import { number } from "../../../core/format";
import { count, dataRows, rec, str, time } from "./read";

export type Creator = { id: number; type: "User" | "Group"; name: string };
export type GameStats = {
  playing: number | null; visits: number | null; favorites: number | null; maxPlayers: number | null;
  genre: string; created: number | null; updated: number | null; creator: Creator | null;
};

/** First row of `games/v1/games?universeIds=`; null when it has no row. */
export function parseGame(resp: unknown): GameStats | null {
  const g = rec(dataRows(resp)?.[0]);
  if (!g) return null;
  const c = rec(g.creator), id = count(c?.id), type = c?.type;
  const genre = [g.genre_l1, g.genre_l2].map(str).filter(Boolean).join(" · ") || (g.genre === "All" ? "" : str(g.genre));
  return {
    playing: count(g.playing), visits: count(g.visits), favorites: count(g.favoritedCount), maxPlayers: count(g.maxPlayers),
    genre, created: time(g.created), updated: time(g.updated),
    creator: id && (type === "User" || type === "Group") ? { id, type, name: str(c?.name) } : null,
  };
}
/** The name Roblox's API gives this universe. The row must be about that universe. */
export function parseGameName(resp: unknown, universeId: number): string | null {
  const row = dataRows(resp)?.map(rec).find((r) => r?.id === universeId);
  return str(row?.name).trim() || null;
}

export type Likes = { up: number; down: number; pct: number };
/** Likes share, rounded DOWN to one decimal (Roblox never shows 99.96% as 100%). null without votes. */
export function likeRatio(resp: unknown): Likes | null {
  const v = rec(dataRows(resp)?.[0]), up = count(v?.upVotes) ?? 0, down = count(v?.downVotes) ?? 0;
  return up + down > 0 ? { up, down, pct: Math.floor((up * 1000) / (up + down)) / 10 } : null;
}

const UNITS = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]] as const;
/** 950 -> "950", 12345 -> "12.3K". Rounded down, so 999,999 never reads "1M". */
export function compact(n: number): string {
  for (const [d, s] of UNITS) if (n >= d) { const v = Math.floor((n / d) * 10) / 10; return (v >= 100 ? Math.floor(v) : v) + s; }
  return String(Math.floor(n));
}
/** In Roblox's style: short with its plus if its text was short ("9.1M+"), else the full number. */
export function statText(n: number, robloxText: string): string {
  const t = robloxText.trim();
  return /\d\s*[KMBT]\+?$/i.test(t) ? compact(n) + (t.endsWith("+") ? "+" : "") : number(n);
}

export type StatKey = "active" | "favorites" | "visits" | "updated";
const LABELS: Record<string, StatKey> = { active: "active", playing: "active", favorites: "favorites", favourites: "favorites", visits: "visits", updated: "updated" };
/** The number a shown stat stands for, as a range: "9.1M+" is 9.1M up to 9.2M. null when it is not a number. */
export function statRange(text: string): [number, number] | null {
  const t = text.trim(), short = /^(\d{1,3}(?:[.,]\d{1,2})?)\s?([KMBT])\+?$/i.exec(t);
  if (short) {
    const digits = short[1]!.replace(",", "."), unit = UNITS.find(([, s]) => s === short[2]!.toUpperCase())![0];
    const from = Number(digits) * unit, step = unit / 10 ** (digits.split(".")[1]?.length ?? 0);
    return [from, from + step];
  }
  if (!/^\d{1,3}([.,\s\u00a0\u202f]?\d{3})*$/.test(t)) return null;
  const n = Number(t.replace(/\D/g, ""));
  return [n, n + 1];
}
/** Is this shown number about `n`? Live numbers move between two reads, so 5% either way is the same stat. */
const near = (range: readonly [number, number], n: number): boolean => n >= range[0] * 0.95 - 2 && n <= range[1] * 1.05 + 2;

/** A date in any order and separator, e.g. "12/18/2026", "18.12.2026" or "2026/12/18": does it name this day, give or take a time zone? */
export function sameDay(text: string, t: number): boolean {
  const parts = text.match(/\d+/g)?.map(Number) ?? [];
  if (parts.length !== 3 || !/^[\d\s./-]+$/.test(text.trim())) return false;
  return [-1, 0, 1].some((d) => {
    const x = new Date(t + d * 86_400_000), want = [x.getFullYear(), x.getMonth() + 1, x.getDate()];
    const year = parts.findIndex((p) => p === want[0] || p === want[0]! % 100 && String(p).length <= 2 && parts.every((q) => q < 100));
    if (year < 0) return false;
    const rest = parts.filter((_, i) => i !== year).sort((a, b) => a - b);
    return rest.join() === [want[1]!, want[2]!].sort((a, b) => a - b).join();
  });
}

/** Which row of Roblox's stats is which. English label first; else the value itself, only when exactly one row fits. */
export function matchStats(rows: readonly { label: string; value: string }[], g: Pick<GameStats, "playing" | "favorites" | "visits" | "updated">): Map<StatKey, number> {
  const out = new Map<StatKey, number>();
  rows.forEach((r, i) => { const k = LABELS[r.label.trim().toLowerCase()]; if (k && !out.has(k)) out.set(k, i); });
  const free = rows.map((r, i) => ({ i, range: statRange(r.value), value: r.value })).filter((r) => ![...out.values()].includes(r.i));
  const want = ([["visits", g.visits], ["favorites", g.favorites], ["active", g.playing]] as const).filter(([k, n]) => !out.has(k) && n !== null);
  const fits = want.map(([k, n]) => [k, free.filter((r) => r.range && near(r.range, n!)).map((r) => r.i)] as const);
  for (const [k, at] of fits) if (at.length === 1 && fits.every(([other, all]) => other === k || !all.includes(at[0]!))) out.set(k, at[0]!);
  if (!out.has("updated") && g.updated !== null) {
    const days = free.filter((r) => sameDay(r.value, g.updated!));
    if (days.length === 1) out.set("updated", days[0]!.i);
  }
  return out;
}

export type StatTips = { active: string | null; favorites: string | null; visits: string | null; votes: string | null; up: string | null; down: string | null };
/** Exact numbers in words, from the whole games and votes answers. What is missing stays null and gets no tip. */
export function statTips(game: unknown, votes: unknown, fmt: (n: number) => string = (n) => n.toLocaleString("en-US")): StatTips {
  const g = rec(dataRows(game)?.[0]), v = rec(dataRows(votes)?.[0]);
  const say = (x: unknown, word: string): string | null => { const n = count(x); return n === null ? null : `${fmt(Math.floor(n))} ${word}`; };
  const up = say(v?.upVotes, "likes"), down = say(v?.downVotes, "dislikes"), r = likeRatio(votes);
  return {
    active: say(g?.playing, "playing now"), favorites: say(g?.favoritedCount, "favorites"), visits: say(g?.visits, "visits"),
    up, down, votes: up && down ? [up, down, ...(r ? [`${r.pct.toFixed(1)}% liked`] : [])].join(" · ") : null,
  };
}

// ── players this session ──
export type Sample = readonly [t: number, v: number];
export const SAMPLE_MS = 60_000, MAX_SAMPLES = 90;

/** What a page script may have changed: only pairs of numbers survive. */
export const readSamples = (saved: unknown): Sample[] =>
  (Array.isArray(saved) ? saved : []).filter((s): s is Sample => Array.isArray(s) && Number.isFinite(s[0]) && Number.isFinite(s[1])).slice(-MAX_SAMPLES);
/** Adds a sample (it replaces one taken under half a minute ago) and keeps the last `max`. Never mutates. */
export function pushSample(series: readonly Sample[], t: number, v: number, max = MAX_SAMPLES): Sample[] {
  const out = readSamples(series), last = out.at(-1);
  if (last && t - last[0] < SAMPLE_MS / 2) out[out.length - 1] = [last[0], v];
  else out.push([t, v]);
  return out.slice(-max);
}
/** SVG path in a w x h box, 2 px inside so the stroke is not cut. A flat series is a middle line. "" under 2 samples. */
export function sparkPath(series: readonly Sample[], w: number, h: number): string {
  const first = series[0], last = series.at(-1);
  if (!first || !last || series.length < 2) return "";
  const vs = series.map((s) => s[1]), lo = Math.min(...vs), hi = Math.max(...vs), pad = 2;
  const x = (t: number) => pad + ((t - first[0]) / (last[0] - first[0] || 1)) * (w - 2 * pad);
  const y = (v: number) => (hi === lo ? h / 2 : pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad));
  return series.map((s, i) => `${i ? "L" : "M"}${x(s[0]).toFixed(1)} ${y(s[1]).toFixed(1)}`).join("");
}
/** Players now minus players at the first sample. null under 2 samples. */
export const sessionDelta = (series: readonly Sample[]): number | null => (series.length < 2 ? null : series.at(-1)![1] - series[0]![1]);
