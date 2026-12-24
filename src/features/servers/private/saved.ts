// The rules behind the private servers block: Roblox's rows, which invite links are safe, and the pins, hidden servers and links this device remembers.
import { isServerId, rows } from "../game/model.shared";
import { asId } from "./parse";

/** Most pinned and most hidden servers, and most saved links of all games together. A lower number would delete saved data. */
export const PRIVATE_CAP = 200, LINK_CAP = 100;
/** `ownerId` null: Roblox did not say, so it is not the viewer's own. `accessCode` null: you can't join. */
export type PrivRow = { id: string; name: string; owner: string; ownerId: number | null; playing: number; max: number; accessCode: string | null };
export type SavedLink = { placeId: number; url: string; name: string; at: number };
/** Newest first in all three. */
export type PrivateState = { pinned: string[]; hidden: string[]; links: SavedLink[] };

/** Trimmed, and at most `most` letters. */
function short(v: unknown, most: number): string {
  const all = typeof v === "string" ? v.trim() : "";
  return all.length > most ? all.slice(0, most).trimEnd() : all;
}
const goodKey = (v: unknown): v is string => typeof v === "string" && isServerId(v);

export function normalizePrivateRows(raw: unknown): PrivRow[] {
  const out = new Map<string, PrivRow>(), count = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  for (const r of rows(raw)) {
    const n = r["vipServerId"], id = typeof n === "number" ? String(asId(n) || "") : n, code = r["accessCode"], owner = rows([r["owner"]])[0];
    if (!goodKey(id) || out.has(id)) continue;
    out.set(id, { id, name: short(r["name"], 80) || "Private server", owner: short(owner?.["displayName"], 80) || short(owner?.["name"], 80), ownerId: asId(owner?.["id"]) || asId(r["ownerId"]) || null,
      playing: count(r["playing"]), max: count(r["maxPlayers"]), accessCode: typeof code === "string" && /^[\w-]{1,200}$/.test(code) ? code : null });
  }
  return [...out.values()];
}

/** Shared links carry hundreds of letters of extras, so this is far above any real one. */
const LINK_MAX = 8000;
const HOSTS = ["www.roblox.com", "roblox.com"];
const NOT_WHOLE = "This invite link is incomplete. Copy it again.";
/** A security border: the text comes from anyone and becomes a link the user presses. So the address is always built new, from checked parts only. */
export function parsePrivateLink(pasted: string, placeId: number): { ok: true; url: string } | { ok: false; error: string } {
  const good = (rest: string) => ({ ok: true as const, url: `https://www.roblox.com/${rest}` }), bad = (error: string) => ({ ok: false as const, error });
  const typed = pasted.trim();
  if (typed.length > LINK_MAX) return bad("This text is too long to be an invite link.");
  if (!URL.canParse(typed)) return bad("This is not a link. Paste the whole invite link.");
  const { protocol, host, username, password, pathname, searchParams: query } = new URL(typed); // `host` holds the port too, unless it is the normal one
  if (protocol !== "https:" || !HOSTS.includes(host) || username || password) return bad("Only links that start with https://www.roblox.com can be saved.");
  const [, kind, place = "", ...more] = pathname.toLowerCase().split("/");
  if (kind === "share" && !place && !more.length) {
    const code = query.get("code") ?? "";
    if ((query.get("type") ?? "").toLowerCase() !== "server") return bad("This share link is not for a private server.");
    return /^[a-z\d]{8,64}$/i.test(code) ? good(`share?code=${code}&type=Server`) : bad(NOT_WHOLE);
  }
  const code = query.get("privateServerLinkCode");
  if (code === null || kind !== "games" || !/^\d+$/.test(place) || more.length > 2 || more[1]) return bad("This Roblox page is not a private server invite."); // after the place: its name, and a last slash
  if (code.length > 64 || !/^[\w-]+$/.test(code)) return bad(NOT_WHOLE);
  return placeId > 0 && asId(place) === placeId ? good(`games/${placeId}?privateServerLinkCode=${code}`) : bad("This invite link is for another game.");
}

/** For showing. Broken entries go, good ones stay, and a link spelled another way is rewritten: what is left out here is deleted by the next save. */
export function normalizePrivate(raw: unknown): PrivateState {
  const [saved = {}] = rows([raw]), pinned = goodKeys(saved["pinned"], []), links: SavedLink[] = [];
  for (const { placeId, url, name, at } of rows(saved["links"])) {
    if (links.length === LINK_CAP) break;
    const place = asId(placeId), link = parsePrivateLink(typeof url === "string" ? url : "", place);
    if (link.ok && place && !links.some((l) => l.url === link.url)) links.push({ placeId: place, url: link.url, name: short(name, 60), at: typeof at === "number" && at > 0 && at < Infinity ? at : 0 });
  }
  return { pinned, hidden: goodKeys(saved["hidden"], pinned), links };
}
/** Each good id once, without those in `not`. */
function goodKeys(list: unknown, not: string[]): string[] {
  const found = new Set<string>();
  if (Array.isArray(list)) for (const key of list) if (goodKey(key) && !not.includes(key) && found.size < PRIVATE_CAP) found.add(key);
  return [...found];
}

/** For a change. Throws on what it can't read, perhaps from a newer version, so that nothing is written over it. */
export function openPrivate(raw: unknown): PrivateState {
  if (raw !== undefined && (raw === null || typeof raw !== "object" || Array.isArray(raw))) throw new Error("Your saved private servers can't be read.");
  return normalizePrivate(raw);
}

/** Throws words for the user. The same address again: `st` itself. */
export function addLink(st: PrivateState, placeId: number, pasted: string, name: string, now = Date.now()): PrivateState {
  const checked = parsePrivateLink(pasted, placeId);
  if (!checked.ok) throw new Error(checked.error);
  const { url } = checked, links = [...st.links];
  if (links.some((old) => old.url === url)) return st;
  if (links.unshift({ placeId, url, name: short(name, 60), at: now }) > LINK_CAP) throw new Error(`You can save at most ${LINK_CAP} links. Remove one first.`);
  return { ...st, links };
}
export function removeLink(st: PrivateState, url: string): PrivateState {
  const links = st.links.filter((saved) => saved.url !== url);
  return { ...st, links };
}
export const linksFor = ({ links }: PrivateState, game: number): SavedLink[] => links.filter(({ placeId }) => placeId === game);

/** In one list it is not in the other. A bad id: `st` itself, so the caller writes nothing. */
function toggle(st: PrivateState, key: string, to: "pinned" | "hidden", other: "pinned" | "hidden"): PrivateState {
  if (!goodKey(key)) return st;
  const without = (list: string[]) => list.filter((k) => k !== key), on = !st[to].includes(key);
  return { ...st, [to]: on ? [key, ...st[to]].slice(0, PRIVATE_CAP) : without(st[to]), [other]: without(st[other]) };
}
export const togglePin = (st: PrivateState, key: string): PrivateState => toggle(st, key, "pinned", "hidden");
export const toggleHide = (st: PrivateState, key: string): PrivateState => toggle(st, key, "hidden", "pinned");

/** Pins first, in their own order; the rest as Roblox sent it. */
export function arrangePrivate<T extends { id: string }>(list: readonly T[], st: Pick<PrivateState, "pinned" | "hidden">): { shown: T[]; hidden: T[] } {
  const pinned = new Map<string, T | null>(st.pinned.map((id) => [id, null])), rest: T[] = [], hidden: T[] = []; // the map keeps the order of the pins
  for (const one of list) {
    if (pinned.has(one.id)) pinned.set(one.id, one);
    else (st.hidden.includes(one.id) ? hidden : rest).push(one);
  }
  return { shown: [...[...pinned.values()].filter((one) => one !== null), ...rest], hidden };
}
