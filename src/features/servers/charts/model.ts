// The rules of the roulette, without page or requests: reads Roblox's charts, says how far down one may look, picks a game.

import { count, id } from "../../../core/lookups";

export interface RouletteGame { universeId: number; rootPlaceId: number; name: string; playerCount?: number | undefined; up?: number | undefined; down?: number | undefined }
export interface RouletteSort { id: string; name: string; games: RouletteGame[] }

/** Roblox sends a few pages. This only ends an answer that never does. */
export const MAX_PAGES = 12;

type Raw = Readonly<Record<string, unknown>>;
const list = (v: unknown): Raw[] => Array.isArray(v) ? v.map((x) => Object(x)) : []; // what is no object has no fields, so it drops out below
const words = (v: unknown) => typeof v === "string" ? v.trim() : "";

function parseGames(raw: unknown): RouletteGame[] {
  const games = new Map<number, RouletteGame>();
  for (const g of list(raw)) {
    const universeId = id(g["universeId"]), rootPlaceId = id(g["rootPlaceId"]);
    if (g["isSponsored"] || !universeId || !rootPlaceId || games.has(universeId)) continue;
    games.set(universeId, { universeId, rootPlaceId, name: words(g["name"]) || `Game ${universeId}`, playerCount: count(g["playerCount"]) ?? undefined, up: count(g["totalUpVotes"]) ?? undefined, down: count(g["totalDownVotes"]) ?? undefined });
  }
  return [...games.values()];
}

/** The charts in one answer. */
export function parseSorts(page: unknown): RouletteSort[] {
  return list((page as Raw | null | undefined)?.["sorts"]).flatMap((s) => {
    if (s["contentType"] !== "Games") return [];
    // never its place in the answer as id: charts of two pages would look like the same one
    const label = words(s["sortDisplayName"]), key = words(s["sortId"]) || label, games = parseGames(s["games"]);
    return key && games.length ? [{ id: key, name: label || key, games }] : [];
  });
}

/** The known charts, then the new ones. Of two with one id the first counts. */
export function mergeSorts(into: readonly RouletteSort[], more: readonly RouletteSort[]): RouletteSort[] {
  const all = new Map<string, RouletteSort>();
  for (const s of [...into, ...more]) if (!all.has(s.id)) all.set(s.id, s);
  return [...all.values()];
}

const STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500];
/** How far down a chart with `len` games one may look. The last one is always all of it. */
export const topChoices = (len: number): number[] => len > 0 ? [...new Set([...STEPS, len].map((n) => Math.min(n, len)))] : [];

/** One of the first `top` games, each with the same chance, and not `last` again when there is another. */
export function pick(sort: RouletteSort | undefined, top: number, rand: () => number = Math.random, last?: number): RouletteGame | null {
  const range = (sort?.games ?? []).filter((_, i) => !i || i + 1 <= top), again = range.findIndex((g) => g.universeId === last);
  if (again >= 0 && range.length > 1) range.splice(again, 1);
  return range[Math.floor(rand() * range.length)] ?? null;
}

const FILTERS = { device: /^(?=.{1,32}$)[a-z]+(_[a-z]+)*$/, country: /^[a-z]{2,3}$/ }; // "all" has the form of a country
/** The address of one page of charts, with the user's own filters from the page's address. */
export function sortsUrl(sessionId: string, search: string, pageToken?: string): string {
  const url = new URL("https://apis.roblox.com/explore-api/v1/get-sorts"), given = new URLSearchParams(search);
  const add = (name: string, value: string | null | undefined) => { if (value) url.searchParams.append(name, value); };
  url.searchParams.append("sessionId", sessionId);
  for (const [name, form] of Object.entries(FILTERS)) add(name, form.exec(given.get(name) ?? "")?.[0]);
  add("sortsPageToken", pageToken);
  return url.href;
}

/** Likes among all votes, in whole percent. null: not known, or nobody voted. */
export function likePct({ up, down }: RouletteGame): number | null {
  return up === undefined || down === undefined || !(up + down) ? null : Math.round(100 * up / (up + down));
}
