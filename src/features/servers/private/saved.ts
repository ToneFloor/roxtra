// Private servers: Roblox's rows, the check of invite links, and what this device remembers (pins, hidden ones, links). No page, no network.
import { isServerId, rows } from "../game/model.shared";

export const PRIVATE_KEY = "roxtra.servers.private", PRIVATE_CAP = 200, LINK_CAP = 100;
/** `ownerId` null: Roblox did not say, so never yours. `accessCode` null: you can't join it. */
export type PrivRow = { id: string; name: string; owner: string; ownerId: number | null; playing: number; max: number; accessCode: string | null };
export type SavedLink = { placeId: number; /** Always as parsePrivateLink makes it. */ url: string; name: string; at: number };
/** Newest first in all three. */
export type PrivateState = { pinned: string[]; hidden: string[]; links: SavedLink[] };

const text = (v: unknown, max: number): string => typeof v === "string" ? v.trim().slice(0, max) : "";
const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const count = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function normalizePrivateRows(raw: unknown): PrivRow[] {
  const out = new Map<string, PrivRow>();
  for (const r of rows(raw)) {
    const n = r["vipServerId"], id = isId(n) ? String(n) : n, o = isPlain(r["owner"]) ? r["owner"] : {}, owner = o["id"] ?? r["ownerId"], code = r["accessCode"];
    if (!isServerId(id) || out.has(id)) continue;
    out.set(id, { id, name: text(r["name"], 80) || "Private server", owner: text(o["displayName"], 80) || text(o["name"], 80), ownerId: isId(owner) ? owner : null,
      playing: count(r["playing"]), max: count(r["maxPlayers"]), accessCode: typeof code === "string" && /^[\w-]{1,128}$/.test(code) ? code : null });
  }
  return [...out.values()];
}

/** Many times the longest real link, with room for the extra parts that sharing adds. */
const LINK_MAX = 4000;
/** The pasted text comes from anyone: only the code is taken out of it, and the link is built anew. */
export function parsePrivateLink(pasted: string, placeId: number): { ok: true; url: string } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error }), u = URL.parse(pasted.trim());
  if (pasted.length > LINK_MAX) return no("That link is too long.");
  if (u?.protocol !== "https:") return no("Paste a private server link.");
  if (!["www.roblox.com", "roblox.com"].includes(u.host) || u.username || u.password) return no("That is not a roblox.com link.");
  if (/^\/share\/?$/i.test(u.pathname)) {
    const code = u.searchParams.get("code") ?? "";
    return /^server$/i.test(u.searchParams.get("type") ?? "") && /^[a-z0-9]{8,64}$/i.test(code) ? { ok: true, url: `https://www.roblox.com/share?code=${code}&type=Server` } : no("That share link is not a private server link.");
  }
  const place = /^\/games\/(\d+)(\/|$)/i.exec(u.pathname)?.[1], code = u.searchParams.get("privateServerLinkCode") ?? "";
  if (!place || !/^[\w-]{1,64}$/.test(code)) return no("That is not a private server link.");
  return Number(place) === placeId ? { ok: true, url: `https://www.roblox.com/games/${placeId}?privateServerLinkCode=${code}` } : no("That link is for a different game.");
}

const ids = (v: unknown): string[] => [...new Set(Array.isArray(v) ? v.filter(isServerId) : [])];
export function normalizePrivate(raw: unknown): PrivateState {
  const o = isPlain(raw) ? raw : {}, pinned = ids(o["pinned"]).slice(0, PRIVATE_CAP), links = new Map<string, SavedLink>();
  for (const { placeId, url, name, at } of rows(o["links"])) {
    if (!isId(placeId) || typeof url !== "string") continue;
    const link = parsePrivateLink(url, placeId); // another spelling is kept as today's: what is left out here, the next save deletes
    if (link.ok && !links.has(link.url)) links.set(link.url, { placeId, url: link.url, name: text(name, 60), at: count(at) });
  }
  return { pinned, hidden: ids(o["hidden"]).filter((id) => !pinned.includes(id)).slice(0, PRIVATE_CAP), links: [...links.values()].slice(0, LINK_CAP) };
}
/** For a change: what we don't understand is never written over. */
export function openPrivate(raw: unknown): PrivateState {
  if (raw !== undefined && !isPlain(raw)) throw new Error("Your saved private servers can't be read");
  return normalizePrivate(raw);
}

/** Throws with a sentence for the user. */
export function addLink(st: PrivateState, placeId: number, pasted: string, name: string, now = Date.now()): PrivateState {
  const link = parsePrivateLink(pasted, placeId);
  if (!link.ok) throw new Error(link.error);
  if (st.links.some((l) => l.url === link.url)) return st;
  if (st.links.length >= LINK_CAP) throw new Error(`At most ${LINK_CAP} saved links.`);
  return { ...st, links: [{ placeId, url: link.url, name: text(name, 60), at: now }, ...st.links] };
}
export const removeLink = (st: PrivateState, url: string): PrivateState => ({ ...st, links: st.links.filter((l) => l.url !== url) });
export const linksFor = (st: PrivateState, placeId: number): SavedLink[] => st.links.filter((l) => l.placeId === placeId);

/** Into `to` and out of the other one; a second time out of both. */
function toggle(st: PrivateState, key: string, to: "pinned" | "hidden", other: "pinned" | "hidden"): PrivateState {
  if (!isServerId(key)) return st;
  const without = (l: readonly string[]) => l.filter((id) => id !== key);
  return { ...st, [other]: without(st[other]), [to]: st[to].includes(key) ? without(st[to]) : [key, ...st[to]].slice(0, PRIVATE_CAP) };
}
export const togglePin = (st: PrivateState, key: string): PrivateState => toggle(st, key, "pinned", "hidden");
export const toggleHide = (st: PrivateState, key: string): PrivateState => toggle(st, key, "hidden", "pinned");

/** Pins on top, newest first; the rest as Roblox sent it. */
export function arrangePrivate<T extends { id: string }>(list: readonly T[], st: Pick<PrivateState, "pinned" | "hidden">): { shown: T[]; hidden: T[] } {
  const pinned = st.pinned.flatMap((id) => list.find((r) => r.id === id) ?? []), away = new Set(st.hidden);
  return { shown: [...pinned, ...list.filter((r) => !st.pinned.includes(r.id) && !away.has(r.id))], hidden: list.filter((r) => away.has(r.id) && !st.pinned.includes(r.id)) };
}
