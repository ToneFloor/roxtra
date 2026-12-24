// What Roblox says a person is doing right now, as one clean record, and the words shown for it. Only rules: no page, no request.
import { ago } from "../../../core/format";
import { id, isObj, list, num, text } from "./read";

export type Kind = "ingame" | "studio" | "online" | "offline";
/** A number Roblox hides is 0, a text it hides is "". `lastOnline`: the date as Roblox wrote it. */
export type Presence = { userId: number; kind: Kind; location: string; placeId: number; rootPlaceId: number; universeId: number; gameId: string; lastOnline: string };

const KINDS = new Map<unknown, Kind>([[1, "online"], [2, "ingame"], [3, "studio"]]); // not here: offline. Also 4, invisible: who hides is never told apart from who is away
const NAMED: ReadonlySet<Kind> = new Set<Kind>(["ingame", "studio"]); // elsewhere the location is a word like "Website"
const OPENED = /* @__PURE__ */ Date.UTC(2004, 0, 1); // before it Roblox had no users, so such a date (it sends the year 1) means "not known"

export function normalizePresence(raw: unknown): Presence | null {
  const row = isObj(raw) ? raw : {}, who = id(row["userId"]), state = row["userPresenceType"];
  if (who === null || typeof state !== "number") return null;
  const p: Presence = { userId: who, kind: KINDS.get(state) ?? "offline", lastOnline: text(row["lastOnline"]), location: "", gameId: text(row["gameId"]), placeId: 0, rootPlaceId: 0, universeId: 0 };
  for (const field of ["universeId", "rootPlaceId", "placeId"] as const) p[field] = num(row[field]);
  if (NAMED.has(p.kind)) p.location = text(row["lastLocation"]).trim();
  return p;
}

export function presenceMap(answers: readonly unknown[]): Map<number, Presence> {
  const people = new Map<number, Presence>();
  for (const answer of answers) for (const row of isObj(answer) ? list(answer["userPresences"]) : []) {
    const p = normalizePresence(row);
    if (p) people.set(p.userId, p);
  }
  return people;
}

export function parseLastOnline(iso: unknown): number | null {
  const ms = Date.parse(text(iso));
  return ms >= OPENED ? ms : null; // NaN is never more
}

/** "" when it adds nothing to the game's name. */
export function subplaceLabel(game: string, sub: string): string {
  const name = sub.trim();
  return name.toLowerCase() === game.trim().toLowerCase() ? "" : name;
}

/** The place someone is in when it is not the game's first one, else 0: nothing to look up. */
export function subplaceId(p: Presence | undefined): number {
  if (p?.kind !== "ingame") return 0;
  const known = p.rootPlaceId > 0, atStart = p.placeId === p.rootPlaceId;
  return !known || atStart ? 0 : p.placeId;
}

/** The game's page. It never joins. */
export function presenceHref(p: { kind?: string; placeId?: number; rootPlaceId?: number } | undefined): string | null {
  if (p?.kind !== "ingame") return null;
  const page = [p.rootPlaceId, p.placeId].find(Boolean); // the first place, or the one they are in
  return page === undefined ? null : `https://www.roblox.com/games/${page}`;
}

/** `sub`: the name of the place inside the game. "unknown" is not offline: nobody has answered yet. */
export function statusLine(p: Presence | undefined, now: number, sub = ""): { kind: Kind | "unknown"; text: string } {
  if (!p) return { kind: "unknown", text: "" };
  const { kind, location } = p;
  if (kind === "ingame") {
    const place = subplaceLabel(location, sub), dot = location && place ? " · " : "";
    return { kind, text: location || place ? `Playing ${location}${dot}${place}` : "In a game" };
  }
  if (kind === "studio") return { kind, text: location && location.toLowerCase() !== "studio" ? `In Studio: ${location}` : "In Studio" };
  if (kind === "online") return { kind, text: "Online" };
  const seen = parseLastOnline(p.lastOnline);
  return { kind, text: seen === null ? "Offline" : `Last online ${ago(seen, now)}` };
}
