// What a friend is doing, in words. Rules only: no request, no page.
// Adapted from RoValra (GPL-3.0) content/features/home/friendsCarouselRedesign.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Subplaces are derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-153.js:296-345
import { isObj, list, num, text } from "./read";

export type Kind = "ingame" | "studio" | "online" | "offline";
/** Ids are 0 and texts "" when Roblox hides them. */
export type Presence = { userId: number; kind: Kind; location: string; placeId: number; rootPlaceId: number; universeId: number; gameId: string; lastOnline: string };
const KINDS: Readonly<Record<number, Kind>> = { 1: "online", 2: "ingame", 3: "studio" }; // 0 and 4 (invisible) read as offline

export function normalizePresence(raw: unknown): Presence | null {
  if (!isObj(raw) || !num(raw["userId"]) || typeof raw["userPresenceType"] !== "number") return null;
  const kind = KINDS[raw["userPresenceType"]] ?? "offline";
  return {
    userId: num(raw["userId"]), kind, location: kind === "ingame" || kind === "studio" ? text(raw["lastLocation"]).trim() : "",
    placeId: num(raw["placeId"]), rootPlaceId: num(raw["rootPlaceId"]), universeId: num(raw["universeId"]), gameId: text(raw["gameId"]), lastOnline: text(raw["lastOnline"]),
  };
}
/** All usable rows. A bad row never hides the others. */
export const presenceMap = (answers: readonly unknown[]): Map<number, Presence> =>
  new Map(answers.flatMap((a) => list(isObj(a) ? a["userPresences"] : null)).map(normalizePresence).filter((p) => p !== null).map((p) => [p.userId, p]));

/** Roblox writes "never" as the year 1. */
export function parseLastOnline(iso: unknown): number | null {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return t >= Date.UTC(2006, 0, 1) ? t : null;
}
/** "just now", "5m ago" ... "2y ago". "" when unknown. */
export function formatLastOnline(iso: unknown, now: number): string {
  const t = parseLastOnline(iso);
  if (t === null) return "";
  const minutes = Math.max(0, Math.floor((now - t) / 60_000)), days = Math.floor(minutes / 1440);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (days < 1) return `${Math.floor(minutes / 60)}h ago`;
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return days < 365 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}

/** The status line under a friend. `sub`: the place inside the game, when known. */
export function statusLine(p: Presence | undefined, now: number, sub = ""): { kind: Kind | "unknown"; text: string } {
  if (!p) return { kind: "unknown", text: "" };
  if (p.kind === "ingame") { const where = [p.location, subplaceLabel(p.location, sub)].filter(Boolean).join(" · "); return { kind: "ingame", text: where ? `Playing ${where}` : "In a game" }; }
  if (p.kind === "studio") return { kind: "studio", text: p.location ? `In Studio: ${p.location}` : "In Studio" };
  if (p.kind === "online") return { kind: "online", text: "Online" };
  const ago = formatLastOnline(p.lastOnline, now);
  return { kind: "offline", text: ago ? `Last online ${ago}` : "Offline" };
}
/** The page of the game someone is in, or null when Roblox does not say which. */
export function presenceHref(p: { kind?: string; placeId?: number; rootPlaceId?: number } | undefined): string | null {
  const place = p?.kind === "ingame" ? num(p.rootPlaceId) || num(p.placeId) : 0;
  return place ? `https://www.roblox.com/games/${place}` : null;
}

// ── places inside a game ──
/** The place id when someone is in another place than the game's first one, else 0. */
export const subplaceId = (p: Presence | undefined): number => (p?.kind === "ingame" && p.rootPlaceId > 0 && p.placeId !== p.rootPlaceId ? p.placeId : 0);
/** "" when the place only repeats the game's name. */
export function subplaceLabel(game: string, sub: string): string {
  const s = sub.trim();
  return s.toLowerCase() === game.trim().toLowerCase() ? "" : s;
}
