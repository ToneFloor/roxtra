// What Roblox says about you and somebody else: mutual friends, since when, where from. Apart from page.shared.ts, which every profile loads at its start.
// Adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { read, type Life } from "../../core/net";
import { id, obj, rows, text } from "./parse.shared";

// Roblox sends the number or the name. Index: the number.
const ORIGINS = [["", ""], ["PlayerSearch", "player search"], ["InGame", "a game"], ["UserProfile", "a profile"], ["QqContactImporter", "QQ contacts"], ["WeChatContactImporter", "WeChat contacts"], ["QrCode", "a QR code"], ["ProfileShare", "a shared profile"],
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

/** Requests two features share. The request layer sends each once. */
type Kind = "tc_info_boost" | "profile_info_boost";
export const manyInsights = (life: Life, uids: readonly number[], kind: Kind): Promise<Map<number, Insights>> =>
  read(life, "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", { body: { userIds: uids.map(String), rankingStrategy: kind }, maxAge: 300_000, private: true, retry: false, parse: (r) => new Map(uids.map((u) => [u, parseInsights(r, u)])) });
export const insights = async (life: Life, uid: number, kind: Kind): Promise<Insights> => (await manyInsights(life, [uid], kind)).get(uid)!;
