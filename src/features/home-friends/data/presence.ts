// What Roblox says about someone's presence, as one clean record, and the words shown for it. Rules only.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-153.js:296-345 (place names)
import { ago } from "../../../core/format";
import { id, isObj, list, num, text } from "./read";

export type Kind = "ingame" | "studio" | "online" | "offline";
/** Ids are 0 and texts are empty when Roblox hides them. */
export type Presence = { userId: number; kind: Kind; location: string; placeId: number; rootPlaceId: number; universeId: number; gameId: string; lastOnline: string };

/** 0 offline, 4 invisible and whatever Roblox adds later: offline. Invisible is never told apart. */
const KINDS: Readonly<Record<number, Kind>> = { 1: "online", 2: "ingame", 3: "studio" };

export function normalizePresence(raw: unknown): Presence | null {
  if (!isObj(raw)) return null;
  const userId = id(raw["userId"]), type = raw["userPresenceType"];
  if (!userId || typeof type !== "number") return null;
  const kind = KINDS[type] ?? "offline";
  return {
    userId, kind,
    location: kind === "ingame" || kind === "studio" ? text(raw["lastLocation"]).trim() : "", // else a word like "Website"
    placeId: num(raw["placeId"]), rootPlaceId: num(raw["rootPlaceId"]), universeId: num(raw["universeId"]), gameId: text(raw["gameId"]), lastOnline: text(raw["lastOnline"]),
  };
}
export const presenceMap = (answers: readonly unknown[]): Map<number, Presence> =>
  new Map(answers.flatMap((a) => (isObj(a) ? list(a["userPresences"]) : [])).map(normalizePresence).filter((p) => p !== null).map((p) => [p.userId, p]));

/** Roblox writes "never" as a date in the year 1. Nobody was online before Roblox was there. */
export function parseLastOnline(iso: unknown): number | null {
  const at = Date.parse(text(iso));
  return at >= Date.UTC(2006, 0, 1) ? at : null;
}

const plain = (name: string) => name.trim().toLowerCase();
/** The place's name, or "" when it only repeats the game's name. */
export const subplaceLabel = (game: string, sub: string): string => (plain(sub) === plain(game) ? "" : sub.trim());
/** The place someone is in when that is another one than the game's first, else 0. */
export const subplaceId = (p: Presence | undefined): number => (p?.kind === "ingame" && p.rootPlaceId && p.placeId !== p.rootPlaceId ? p.placeId : 0);
/** The page of the game someone is in. It never joins. */
export function presenceHref(p: { kind?: string; placeId?: number; rootPlaceId?: number } | undefined): string | null {
  const place = p?.kind === "ingame" ? p.rootPlaceId || p.placeId : 0;
  return place ? `https://www.roblox.com/games/${place}` : null;
}

/** Names in it come from strangers: plain text only. */
export function statusLine(p: Presence | undefined, now: number, sub = ""): { kind: Kind | "unknown"; text: string } {
  if (!p) return { kind: "unknown", text: "" };
  const say = (words: string) => ({ kind: p.kind, text: words });
  if (p.kind === "online") return say("Online");
  if (p.kind === "studio") return say(p.location && plain(p.location) !== "studio" ? `In Studio: ${p.location}` : "In Studio");
  if (p.kind === "ingame") {
    const where = [p.location, subplaceLabel(p.location, sub)].filter(Boolean).join(" · ");
    return say(where ? `Playing ${where}` : "In a game");
  }
  const seen = ago(parseLastOnline(p.lastOnline), now);
  return say(seen ? `Last online ${seen}` : "Offline");
}
