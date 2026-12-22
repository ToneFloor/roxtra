// Readers for the small profile extras: friend origin cards, hidden experiences, passes, badges, the chat colour. Same rules as parse.shared.ts.
// Chat colour, passes and hidden experiences are adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { id, obj, rows, text } from "./parse.shared";

type Page<T> = { items: T[]; next: string | null };
const next = (v: unknown): string | null => text(obj(v)?.["nextPageCursor"], 1000) || null;

export type Game = { id: number; name: string };
export const parseGames = (v: unknown): Page<Game> => ({ items: rows(v).flatMap((r) => { const n = id(r["id"]); return n ? [{ id: n, name: text(r["name"], 100) || "Untitled experience" }] : []; }), next: next(v) });

export type Place = { universe: number; place: number; name: string };
export const parsePlaces = (v: unknown): Page<Place> => ({ items: rows(v).flatMap((r) => { const universe = id(r["universeId"]), place = id(r["placeId"]); return universe && place ? [{ universe, place, name: text(r["name"], 100) || "Untitled experience" }] : []; }), next: next(v) });
/** Places whose experience the profile does not list, one for each experience. */
export function hiddenPlaces(made: readonly Place[], listed: readonly Game[]): Place[] {
  const seen = new Set(listed.map((g) => g.id));
  return made.filter((p) => !seen.has(p.universe) && !!seen.add(p.universe));
}

export type Pass = { id: number; name: string; price: number; icon: number | null; game: string };
/** What is on sale for Robux. `more`: this experience has more passes than one answer holds. */
export const parsePasses = (v: unknown, game: string): { items: Pass[]; more: boolean } => ({
  items: rows(v, "gamePasses").flatMap((r) => { const n = id(r["id"]), price = id(r["price"]); return n && price && r["isForSale"] === true ? [{ id: n, price, name: text(r["displayName"], 100) || text(r["name"], 100) || "Pass", icon: id(r["displayIconImageAssetId"]), game }] : []; }),
  more: !!text(obj(v)?.["nextPageToken"], 1000),
});

export type Badge = { id: number; name: string; game: string };
export const parseBadges = (v: unknown): Page<Badge> => ({ items: rows(v).flatMap((r) => { const n = id(r["id"]); return n ? [{ id: n, name: text(r["displayName"], 100) || text(r["name"], 100) || `Badge ${n}`, game: text(obj(r["awardingUniverse"])?.["name"], 100) }] : []; }), next: next(v) });

const COLORS = ["#fd2943", "#01a2ff", "#02b857", "#6b327c", "#da8541", "#f5cd30", "#e8bac8", "#d7c59a"];
/** The colour Roblox's classic chat gives a name. */
export function chatColor(name: string): string | null {
  const n = name.trim().replace(/^@/, ""), odd = n.length % 2;
  if (!n) return null;
  let sum = 0;
  for (let i = 0; i < n.length; i++) sum += (n.length - i - odd) % 4 >= 2 ? -n.charCodeAt(i) : n.charCodeAt(i);
  return COLORS[((sum % 8) + 8) % 8]!;
}
