// Charts: reading a card's numbers and links, sorting, filtering, like ratio. No DOM.
import { byName } from "../../../core/format";
import { isObj, posId, text } from "../lists/clean";
import type { Maker } from "../lists/hidden";

/** "79.7K", "1.2M", "1,234". null when it is no count. */
export function readCount(s: string | null | undefined): number | null {
  const m = /^\s*(\d[\d.,]*)\s*([KMB])?\+?\s*$/i.exec(s ?? ""), n = Number(m?.[1]!.replace(/,/g, ""));
  return m && Number.isFinite(n) ? Math.round(n * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]?.toUpperCase() ?? ""] ?? 1)) : null;
}
export function readPercent(s: string | null | undefined): number | null {
  const m = /^\s*(\d{1,3})\s*%/.exec(s ?? "");
  return m ? Math.min(100, Number(m[1])) : null;
}
/** Which experience a card's link opens. Signed out the universe is the link's id; signed in both ids are in the address. */
export function readLink(id: string | null | undefined, href: string | null | undefined): { universeId: number | null; placeId: number | null } {
  let u: URL | null = null;
  try { u = new URL(href ?? "", "https://www.roblox.com"); } catch { /* no address */ }
  return { universeId: posId(id) ?? posId(u?.searchParams.get("universeId")), placeId: posId(u?.searchParams.get("placeId")) ?? posId(/\/games\/(\d+)/.exec(u?.pathname ?? "")?.[1]) };
}

/** The share of up votes in percent, rounded down like Roblox does. null without votes. */
export const likePercent = (up: number, down: number): number | null => up + down > 0 ? Math.floor(up * 100 / (up + down)) : null;
/** With one decimal, also rounded down: 100.0% only when nobody voted down. */
export const likeExact = (up: number, down: number): string | null => up + down > 0 ? (Math.floor(up * 1000 / (up + down)) / 10).toFixed(1) + "%" : null;

export type Votes = { up: number; down: number };
export function readVotes(json: unknown): Map<number, Votes> {
  const out = new Map<number, Votes>();
  if (!isObj(json) || !Array.isArray(json["data"])) throw new Error("votes: not the expected answer");
  for (const d of json["data"]) {
    const id = isObj(d) ? posId(d["id"]) : null, { upVotes: up, downVotes: down } = (d ?? {}) as { upVotes?: unknown; downVotes?: unknown };
    if (id && typeof up === "number" && typeof down === "number" && up >= 0 && down >= 0) out.set(id, { up, down });
  }
  return out;
}
/** games/v1/games: who made each experience. */
export function readMakers(json: unknown): Map<number, Maker> {
  const out = new Map<number, Maker>();
  if (!isObj(json) || !Array.isArray(json["data"])) throw new Error("games: not the expected answer");
  for (const d of json["data"]) {
    const c = isObj(d) && isObj(d["creator"]) ? d["creator"] : null, u = isObj(d) ? posId(d["id"]) : null, id = posId(c?.["id"]);
    if (u && c && id) out.set(u, { id, type: c["type"] === "Group" ? "Group" : "User", name: text(c["name"], 80) });
  }
  return out;
}

export type Card = { key: number; name: string; players: number | null; ratio: number | null; index: number };
export type Sort = "default" | "players" | "rating" | "name";
export type Dir = "asc" | "desc";
/** The keys in the order to show. Cards without the value come last both ways; equal cards keep Roblox's order. */
export function orderCards(cards: readonly Card[], sort: Sort, dir: Dir): number[] {
  const m = dir === "asc" ? 1 : -1, value = (c: Card) => sort === "players" ? c.players : c.ratio;
  const by = (a: Card, b: Card): number => {
    if (sort === "default") return 0;
    if (sort === "name") return byName(a.name, b.name) * m;
    const x = value(a), y = value(b);
    return x === y ? 0 : x === null ? 1 : y === null ? -1 : (x - y) * m;
  };
  return [...cards].sort((a, b) => by(a, b) || a.index - b.index).map((c) => c.key);
}

export type Filter = { q: string; minPlayers: number; minRating: number };
export const NO_FILTER: Filter = { q: "", minPlayers: 0, minRating: 0 };
export const isFiltering = (f: Filter): boolean => !!f.q.trim() || f.minPlayers > 0 || f.minRating > 0;
/** `unknownRating`: the votes are still on their way, so a missing or old rating is no reason to hide the card yet: a hidden card never asks for them. */
export const passes = (c: Card, f: Filter, unknownRating = false): boolean =>
  c.name.toLowerCase().includes(f.q.trim().toLowerCase())
  && !(f.minPlayers > 0 && (c.players === null || c.players < f.minPlayers))
  && !(f.minRating > 0 && !unknownRating && (c.ratio === null || c.ratio < f.minRating));
