// Readers for the small profile extras: friend origin cards, hidden experiences, passes, badges, the chat colour. Same rules as parse.shared.ts.
import { id, obj, rows, text } from "./parse.shared";

type Page<T> = { items: T[]; next: string | null };
const next = (v: unknown): string | null => text(obj(v)?.["nextPageCursor"], 1000) || null;

const NO_NAME = "Untitled game";
/** `id` is the universe. */
export type Game = { id: number; name: string };
export const parseGames = (v: unknown): Page<Game> => ({ items: rows(v).flatMap((r) => { const n = id(r["id"]); return n ? [{ id: n, name: text(r["name"], 100) || NO_NAME }] : []; }), next: next(v) });
export type Place = { universe: number; place: number; name: string };
export const parsePlaces = (v: unknown): Page<Place> => ({ items: rows(v).flatMap((r) => { const universe = id(r["universeId"]), place = id(r["placeId"]); return universe && place ? [{ universe, place, name: text(r["name"], 100) || NO_NAME }] : []; }), next: next(v) });
/** The places whose game is not on the profile. One game can have several places: its first stands for it. */
export function hiddenPlaces(made: readonly Place[], listed: readonly Game[]): Place[] {
  const known = new Set(listed.map((g) => g.id));
  return made.filter((p) => !known.has(p.universe) && known.add(p.universe));
}

export type Pass = { id: number; name: string; price: number; icon: number | null; game: string };
/** The passes of one game that are for sale. `more`: this answer does not hold them all. */
export const parsePasses = (v: unknown, game: string): { items: Pass[]; more: boolean } => ({
  items: rows(v, "gamePasses").flatMap((r) => {
    const n = id(r["id"]), price = r["price"];
    return n && r["isForSale"] === true && typeof price === "number" && price > 0 ? [{ id: n, name: text(r["displayName"], 100) || text(r["name"], 100) || "Pass", price, icon: id(r["displayIconImageAssetId"]), game }] : [];
  }),
  more: !!obj(v)?.["nextPageToken"],
});

export type Badge = { id: number; name: string; game: string };
export const parseBadges = (v: unknown): Page<Badge> => ({ items: rows(v).flatMap((r) => { const n = id(r["id"]); return n ? [{ id: n, name: text(r["displayName"], 100) || text(r["name"], 100) || `Badge ${n}`, game: text(obj(r["awardingUniverse"])?.["name"], 100) }] : []; }), next: next(v) });

/** Roblox's own eight, in its order. */
const CHAT_COLORS = ["#fd2943", "#01a2ff", "#02b857", "#6b327c", "#da8541", "#f5cd30", "#e8bac8", "#d7c59a"];
/** The colour the classic chat gives a username. From the end of the name the letters count in pairs, two for and two against; with an even number of letters the last one stands alone. */
export function chatColor(name: string): string | null {
  const who = name.trim().replace(/^@/, "");
  let sum = 0;
  for (let i = 0; i < who.length; i++) {
    const fromEnd = who.length - 1 - i + (who.length % 2 ? 0 : 1);
    sum += fromEnd % 4 < 2 ? who.charCodeAt(i) : -who.charCodeAt(i);
  }
  return who ? CHAT_COLORS[((sum % 8) + 8) % 8] ?? null : null;
}
