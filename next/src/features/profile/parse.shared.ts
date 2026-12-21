// Readers for Roblox's answers about a person. Unknown in, clean data out. "Can't read this" throws; "Roblox does not say" is null.
// Social links, follows, ID check, roles, insights and creator stats are adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
type Obj = Record<string, unknown>;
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

// ── profile insights ──
export type Insights = { mutual: { id: number; name: string }[]; friendsSince: number | null; ageBand: string | null; playedTogether: number | null };
const ms = (v: unknown): number | null => { const n = Number(obj(v)?.["seconds"]); return n > 0 && n < 1e11 ? n * 1000 : null; };
/** Only the entry of this person counts. A broken piece is skipped, the others stay. */
export function parseInsights(v: unknown, uid: number): Insights {
  const out: Insights = { mutual: [], friendsSince: null, ageBand: null, playedTogether: null };
  const mine = rows(v, "userInsights").find((e) => String(e["targetUser"]) === String(uid)), list = mine?.["profileInsights"];
  for (const raw of Array.isArray(list) ? list : []) {
    const i = obj(raw);
    if (i?.["insightCase"] === 1) {
      out.mutual = Object.entries(obj(obj(i["mutualFriendInsight"])?.["mutualFriends"]) ?? {}).flatMap(([k, p]) => { const n = id(k), o = obj(p); return n ? [{ id: n, name: text(o?.["displayName"] || o?.["username"] || o?.["name"], 60) }] : []; });
    } else if (i?.["insightCase"] === 4) out.friendsSince = ms(obj(i["friendshipAgeInsight"])?.["friendsSinceDateTime"]);
    else if (i?.["insightCase"] === 5) out.ageBand = text(obj(i["userAgeVerifiedInsight"])?.["verifiedAgeBandLabel"], 30) || null;
    else if (i?.["insightCase"] === 8) { const p = obj(i["playedTogetherInsight"]); if (p?.["havePlayedTogether"] === true) out.playedTogether = id(p["mostFrequentUniverseId"]); }
  }
  return out;
}

// ── header ──
export type SocialLink = { url: string; label: string; icon: string };
const SITES: Record<string, [name: string, icon: string]> = { facebook: ["Facebook", "facebook"], x: ["X", "twitter"], twitter: ["X", "twitter"], youtube: ["YouTube", "youtube"], twitch: ["Twitch", "twitch"], guilded: ["Guilded", "guilded"], discord: ["Discord", "discord"] };
/** http(s) links only, without a user or password in them, each once, ten at most, known sites first. */
export function parseSocial(v: unknown): SocialLink[] {
  const raw = obj(obj(obj(obj(v)?.["components"])?.["About"])?.["socialLinks"]) ?? {}, order = Object.keys(SITES), at = (k: string) => { const i = order.indexOf(k.toLowerCase()); return i < 0 ? 99 : i; };
  const out = new Map<string, SocialLink>();
  for (const k of Object.keys(raw).sort((a, b) => at(a) - at(b))) {
    const o = obj(raw[k]), href = o ? o["url"] : raw[k];
    if (typeof href !== "string" || !URL.canParse(href)) continue;
    const u = new URL(href), site = SITES[k.toLowerCase()];
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || out.has(u.href)) continue;
    out.set(u.href, { url: u.href, label: text(o?.["target"], 60) || site?.[0] || u.hostname.replace(/^www\./, ""), icon: site ? `icon-regular-${site[1]}` : "" });
    if (out.size === 10) break;
  }
  return [...out.values()];
}
const flag = (list: Obj[], uid: number, key: string): boolean | null => { const v = list.find((r) => Number(r["userId"]) === uid)?.[key]; return typeof v === "boolean" ? v : null; };
/** Does this person follow the viewer? */
export const parseFollows = (v: unknown, uid: number): boolean | null => flag(rows(v, "followings"), uid, "isFollowed");
export function parseVerified(v: unknown, uid: number): boolean | null {
  const list = rows(v), only = list.length === 1 && list[0]!["userId"] === undefined ? list[0]!["isVerified"] : null; // Roblox leaves the id out when one was asked
  return typeof only === "boolean" ? only : flag(list, uid, "isVerified");
}

// ── communities ──
/** Community id to this person's role there. */
export function parseRoles(v: unknown): Map<number, string> {
  const out = new Map<number, string>();
  for (const r of rows(v)) { const gid = id(obj(r["group"])?.["id"]), name = text(obj(r["role"])?.["name"], 80); if (gid && name && !out.has(gid)) out.set(gid, name); }
  return out;
}
export const communityId = (href: string | null): number | null => id(/^(?:https:\/\/www\.roblox\.com)?(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:communities|groups)\/(\d+)(?:[/?#]|$)/i.exec(href ?? "")?.[1]);
const count = (v: unknown): number => { const n = Number(v); return n > 0 && Number.isFinite(n) ? n : 0; };
/** Communities they own: owner rank, or named as the owner. */
export function parseOwned(v: unknown, uid: number): { count: number; members: number } {
  const own = new Map<number, number>();
  for (const r of rows(v)) {
    const g = obj(r["group"]), gid = id(g?.["id"]), owner = obj(g?.["owner"]);
    if (gid && !own.has(gid) && (obj(r["role"])?.["rank"] === 255 || Number(owner?.["userId"] ?? owner?.["id"]) === uid)) own.set(gid, count(g?.["memberCount"]));
  }
  return { count: own.size, members: [...own.values()].reduce((a, b) => a + b, 0) };
}
export const parseGameIds = (v: unknown): { ids: number[]; next: string } => ({ ids: rows(v).flatMap((g) => id(g["id"]) ?? []), next: text(obj(v)?.["nextPageCursor"], 500) });
export function parseGameStats(v: unknown): { playing: number; visits: number } {
  const list = rows(v), sum = (k: string) => list.reduce((n, g) => n + count(g[k]), 0);
  return { playing: sum("playing"), visits: sum("visits") };
}

// ── words ──
/** 1234 to "1.2K". Rounds up into the next unit: 999,999 is "1M", never "1000K". */
export function compact(n: number): string {
  if (!(n > 0) || !Number.isFinite(n)) return "0";
  let unit = 0, v = n;
  while (unit < 3 && Math.round(v * (unit ? 10 : 1)) / (unit ? 10 : 1) >= 1000) { v /= 1000; unit++; }
  return unit ? `${Math.round(v * 10) / 10}${"KMB"[unit - 1]}` : String(Math.round(v));
}
/** "3y 2m", "5m 3d", "12d", "today"; "" for a time ahead of now. Counts years of 365 and months of 30 days. */
export function span(from: number, now: number): string {
  const days = Math.floor((now - from) / 86_400_000);
  if (!(days >= 0)) return "";
  const y = Math.floor(days / 365), rest = days % 365, m = Math.floor(rest / 30), d = rest % 30;
  return y ? `${y}y${m ? ` ${m}m` : ""}` : m ? `${m}m${d ? ` ${d}d` : ""}` : d ? `${d}d` : "today";
}
/** "5m ago"; "" when Roblox does not say (it sends the year 1). */
export function ago(iso: unknown, now: number): string {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  if (!(t > Date.UTC(2006, 0))) return "";
  const s = Math.max(0, Math.floor((now - t) / 1000)), m = Math.floor(s / 60), hr = Math.floor(m / 60), d = Math.floor(hr / 24);
  return s < 60 ? "just now" : m < 60 ? `${m}m ago` : hr < 24 ? `${hr}h ago` : d < 14 ? `${d}d ago` : d < 60 ? `${Math.floor(d / 7)}w ago` : d < 365 ? `${Math.floor(d / 30)}mo ago` : `${Math.floor(d / 365)}y ago`;
}
/** "Last online" as Roblox tells it, "" when it does not. */
export function parseOnline(v: unknown, uid: number, now: number): string {
  const p = rows(v, "userPresences").find((r) => Number(r["userId"]) === uid), kind = p?.["userPresenceType"], where = text(p?.["lastLocation"], 80);
  if (kind === 0) return ago(p?.["lastOnline"], now);
  return kind === 1 ? "Online now" : kind === 2 ? `Online now · ${where ? `Playing ${where}` : "In a game"}` : kind === 3 ? `Online now · ${where ? `In Studio: ${where}` : "In Studio"}` : "";
}

// ── notes ──
export type Notes = Record<string, string>;
export const cleanNote = (v: unknown): string => typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, 256) : "";
export const parseNotes = (v: unknown): Notes => Object.fromEntries(Object.entries(obj(v) ?? {}).map(([k, n]) => [k, cleanNote(n)]).filter(([k, n]) => n && /^\d+$/.test(k!)));
/** A new map with this note; an empty one takes it out. Everybody else's stays. */
export function withNote(map: Notes, uid: number, note: string): Notes {
  const { [uid]: _, ...rest } = map, n = cleanNote(note);
  return n ? { ...rest, [uid]: n } : rest;
}
