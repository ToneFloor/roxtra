// Readers for Roblox's answers about a person. Unknown in, clean data out. "Can't read this" throws; "Roblox does not say" is null.
export type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
export const id = (v: unknown): number | null => { const n = typeof v === "string" && /^\d{1,16}$/.test(v) ? Number(v) : v; return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null; };
/** The list under `key`. An answer without one is not "none": it throws. */
export function rows(v: unknown, key = "data"): Obj[] {
  const list = obj(v)?.[key];
  if (!Array.isArray(list)) throw new Error("Roblox sent something unexpected");
  return list.map(obj).filter((x) => x !== null);
}
/** Text for the screen: no control or direction characters. */
export const text = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, "").trim().slice(0, max) : "";

export type Person = { id: number; name: string; displayName: string };
const standIn = (n: string) => !n || /^\[.*\]$|^unavailable$|^account deleted$/i.test(n);
/** Users answer. A row without a real name is left out: Roblox did not say who it is. */
export const parsePeople = (v: unknown): Person[] => rows(v).flatMap((r) => {
  const uid = id(r["id"]), name = text(r["name"], 40), displayName = text(r["displayName"], 60) || name;
  return uid && !standIn(name) && !standIn(displayName) ? [{ id: uid, name, displayName }] : [];
});

export type SocialLink = { url: string; label: string; icon: string };
/** Site, its name, and Roblox's icon for it. This is also the order on the page: the sites most people know come first. */
const SITES: readonly (readonly [string, string, string])[] = [
  ["facebook", "Facebook", "facebook"], ["x", "X", "twitter"], ["twitter", "X", "twitter"], ["youtube", "YouTube", "youtube"],
  ["twitch", "Twitch", "twitch"], ["guilded", "Guilded", "guilded"], ["discord", "Discord", "discord"],
];
const MAX_LINKS = 10; // Roblox offers fewer sites than this, and more would push the header down
/** The links a player added. Only web addresses, each once. */
export function parseSocial(v: unknown): SocialLink[] {
  const found = obj(obj(obj(obj(v)?.["components"])?.["About"])?.["socialLinks"]), seen = new Set<string>();
  return Object.entries(found ?? {}).map(([key, link]) => {
    const at = SITES.findIndex(([site]) => site === key.toLowerCase());
    return { link, rank: at < 0 ? SITES.length : at };
  }).sort((a, b) => a.rank - b.rank).flatMap(({ link, rank }) => {
    const site = SITES[rank], to = typeof link === "string" ? link : obj(link)?.["url"], u = typeof to === "string" ? URL.parse(to) : null;
    if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || seen.has(u.href)) return [];
    seen.add(u.href);
    return [{ url: u.href, label: text(obj(link)?.["target"], 60) || (site?.[1] ?? u.hostname.replace(/^www\./, "")), icon: site ? `icon-regular-${site[2]}` : "" }];
  }).slice(0, MAX_LINKS);
}
