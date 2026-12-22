// The private servers block: Roblox's rows, plus what only this device knows (pins, hidden ones, links people gave you).
// Storage shape is 0.8.0's: { pinned: [], hidden: [], links: [{ placeId, url, name, at }] }.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js and hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { isServerId, rows } from "../game/model.shared";

export const PRIVATE_KEY = "roxtra.servers.private", PRIVATE_CAP = 200, LINK_CAP = 100;
/** `ownerId` null: Roblox did not say, so it is not treated as yours. */
export type PrivRow = { id: string; name: string; owner: string; ownerId: number | null; playing: number; max: number; accessCode: string | null };
export type SavedLink = { placeId: number; /** Always as `parsePrivateLink` writes it. */ url: string; name: string; at: number };
export type PrivateState = { pinned: string[]; hidden: string[]; links: SavedLink[] };

const count = (v: unknown): number => typeof v === "number" && Number.isFinite(v) ? v : 0, id = (v: unknown): number | null => Number.isInteger(v) && (v as number) > 0 ? v as number : null;
export function normalizePrivateRows(raw: unknown): PrivRow[] {
  const out = new Map<string, PrivRow>();
  for (const o of rows(raw)) {
    const key = typeof o["vipServerId"] === "number" || typeof o["vipServerId"] === "string" ? String(o["vipServerId"]) : "";
    if (!isServerId(key) || out.has(key)) continue;
    const owner = (o["owner"] ?? {}) as Record<string, unknown>, name = typeof o["name"] === "string" ? o["name"].trim() : "", code = o["accessCode"];
    out.set(key, {
      id: key, name: name.slice(0, 80) || "Private server", owner: [owner["displayName"], owner["name"]].find((n): n is string => typeof n === "string" && !!n) ?? "",
      ownerId: id(owner["id"] ?? o["ownerId"]), playing: count(o["playing"]), max: count(o["maxPlayers"]), accessCode: isServerId(code) ? code : null,
    });
  }
  return [...out.values()];
}

/** The two invite links Roblox hands out: roblox.com/share?code=...&type=Server and roblox.com/games/<place>?privateServerLinkCode=...
 *  `placeId`: the page it is saved on. A share link names no game, so it is taken on trust. */
export function parsePrivateLink(text: string, placeId: number): { ok: true; url: string } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  let u: URL;
  try { u = new URL(String(text).trim()); } catch { return no("Paste a private server link."); }
  if (u.protocol !== "https:" || !["www.roblox.com", "roblox.com"].includes(u.hostname)) return no("That is not a roblox.com link.");
  if (/^\/share\/*$/.test(u.pathname)) {
    const code = u.searchParams.get("code") ?? "";
    return /^server$/i.test(u.searchParams.get("type") ?? "") && /^[A-Za-z0-9]{8,64}$/.test(code) ? { ok: true, url: `https://www.roblox.com/share?code=${code}&type=Server` } : no("That share link is not a private server link.");
  }
  const game = /^\/games\/(\d+)(?:\/|$)/.exec(u.pathname)?.[1], code = u.searchParams.get("privateServerLinkCode") ?? "";
  if (!game || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return no("That is not a private server link.");
  return Number(game) === placeId ? { ok: true, url: `https://www.roblox.com/games/${game}?privateServerLinkCode=${code}` } : no("That link is for a different experience.");
}

const cleanIds = (v: unknown): string[] => [...new Set(Array.isArray(v) ? v.filter(isServerId) : [])].slice(0, PRIVATE_CAP);
export function normalizePrivate(raw: unknown): PrivateState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, pinned = cleanIds(o["pinned"]), links = new Map<string, SavedLink>();
  for (const l of rows(o["links"])) {
    const placeId = id(l["placeId"]), url = l["url"], at = count(l["at"]);
    if (!placeId || typeof url !== "string" || links.has(url) || links.size >= LINK_CAP) continue;
    const p = parsePrivateLink(url, placeId);
    if (p.ok && p.url === url) links.set(url, { placeId, url, name: typeof l["name"] === "string" ? l["name"].trim().slice(0, 60) : "", at: Math.max(0, at) });
  }
  return { pinned, hidden: cleanIds(o["hidden"]).filter((x) => !pinned.includes(x)), links: [...links.values()] };
}
/** Throws the reason, in words for the user. */
export function addLink(st: PrivateState, placeId: number, text: string, name: string, now = Date.now()): PrivateState {
  const p = parsePrivateLink(text, placeId);
  if (!p.ok) throw new Error(p.error);
  if (st.links.some((l) => l.url === p.url)) return st;
  if (st.links.length >= LINK_CAP) throw new Error(`At most ${LINK_CAP} saved links.`);
  return { ...st, links: [{ placeId, url: p.url, name: name.trim().slice(0, 60), at: now }, ...st.links] };
}
export const removeLink = (st: PrivateState, url: string): PrivateState => ({ ...st, links: st.links.filter((l) => l.url !== url) });
export const linksFor = (st: PrivateState, placeId: number): SavedLink[] => st.links.filter((l) => l.placeId === placeId);

/** Into one list, out of the other; again: out of both. */
function flip(st: PrivateState, key: string, into: "pinned" | "hidden", other: "pinned" | "hidden"): PrivateState {
  if (!isServerId(key)) return st;
  const rest = st[into].filter((x) => x !== key);
  return { ...st, [other]: st[other].filter((x) => x !== key), [into]: rest.length < st[into].length ? rest : [key, ...rest].slice(0, PRIVATE_CAP) };
}
export const togglePin = (st: PrivateState, key: string): PrivateState => flip(st, key, "pinned", "hidden");
export const toggleHide = (st: PrivateState, key: string): PrivateState => flip(st, key, "hidden", "pinned");
/** Pinned first, newest pin on top; the rest as Roblox has them. */
export function arrangePrivate<T extends { id: string }>(list: readonly T[], st: Pick<PrivateState, "pinned" | "hidden">): { shown: T[]; hidden: T[] } {
  const pinned = st.pinned.map((k) => list.find((r) => r.id === k)).filter((r) => r !== undefined);
  return { shown: [...pinned, ...list.filter((r) => !st.pinned.includes(r.id) && !st.hidden.includes(r.id))], hidden: list.filter((r) => st.hidden.includes(r.id)) };
}
/** What is stored, for a change to it. Something we can't read is never saved over. */
export function openPrivate(raw: unknown): PrivateState {
  if (raw !== undefined && (raw === null || typeof raw !== "object" || Array.isArray(raw))) throw new Error("Your saved private servers can't be read");
  return normalizePrivate(raw);
}
