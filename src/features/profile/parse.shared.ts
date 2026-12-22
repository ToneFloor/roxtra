// Readers for Roblox's answers about a person. Unknown in, clean data out. "Can't read this" throws; "Roblox does not say" is null.
// Social links, follows, ID check, roles, insights and creator stats are adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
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

// ── profile insights ──
// Roblox sends the number or the name. Index: the number.
const ORIGINS = [["", ""], ["PlayerSearch", "player search"], ["InGame", "an experience"], ["UserProfile", "a profile"], ["QqContactImporter", "QQ contacts"], ["WeChatContactImporter", "WeChat contacts"], ["QrCode", "a QR code"], ["ProfileShare", "a shared profile"],
  ["PhoneContactImporter", "phone contacts"], ["OffNetworkFriendLink", "a friend link"], ["FriendRecommendations", "People you may know"], ["", "a school member list"], ["", "the Connections page"]] as const;
/** "Friended from a QR code"; null for a source we have no words for. */
export function originText(v: unknown): string | null {
  const words = (ORIGINS.find(([name]) => name && name === v) ?? ORIGINS[Number(v)])?.[1];
  return words ? `Friended from ${words}` : null;
}
export type Insights = { mutual: { id: number; name: string }[]; friendsSince: number | null; ageBand: string | null; playedTogether: number | null; origin: string | null };
const ms = (v: unknown): number | null => { const n = Number(obj(v)?.["seconds"]); return n > 0 && n < 1e11 ? n * 1000 : null; };
/** Only the entry of this person counts. A broken piece is skipped, the others stay. */
export function parseInsights(v: unknown, uid: number): Insights {
  const out: Insights = { mutual: [], friendsSince: null, ageBand: null, playedTogether: null, origin: null };
  const mine = rows(v, "userInsights").find((e) => String(e["targetUser"]) === String(uid)), list = mine?.["profileInsights"];
  for (const raw of Array.isArray(list) ? list : []) {
    const i = obj(raw);
    if (i?.["insightCase"] === 1) {
      out.mutual = Object.entries(obj(obj(i["mutualFriendInsight"])?.["mutualFriends"]) ?? {}).flatMap(([k, p]) => { const n = id(k), o = obj(p); return n ? [{ id: n, name: text(o?.["displayName"] || o?.["username"] || o?.["name"], 60) }] : []; });
    } else if (i?.["insightCase"] === 4) out.friendsSince = ms(obj(i["friendshipAgeInsight"])?.["friendsSinceDateTime"]);
    else if (i?.["insightCase"] === 2) out.origin = originText(obj(i["friendRequestOriginInsight"])?.["friendRequestOriginSource"]);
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
export const flag = (list: Obj[], uid: number, key: string): boolean | null => { const v = list.find((r) => Number(r["userId"]) === uid)?.[key]; return typeof v === "boolean" ? v : null; };
/** Does this person follow the viewer? */
export const parseFollows = (v: unknown, uid: number): boolean | null => flag(rows(v, "followings"), uid, "isFollowed");

/** "3y 2m", "5m 3d", "12d", "today"; "" for a time ahead of now. Counts years of 365 and months of 30 days. */
export function span(from: number, now: number): string {
  const days = Math.floor((now - from) / 86_400_000);
  if (!(days >= 0)) return "";
  const y = Math.floor(days / 365), rest = days % 365, m = Math.floor(rest / 30), d = rest % 30;
  return y ? `${y}y${m ? ` ${m}m` : ""}` : m ? `${m}m${d ? ` ${d}d` : ""}` : d ? `${d}d` : "today";
}
