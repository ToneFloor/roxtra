// What Roblox knows about you and other players: mutual friends, since when and where you became friends, a friend's age group, the game you play together.
// Kept apart from page.shared.ts, which every profile loads at its start.
import { read, type Life } from "../../core/net";
import { id, obj, rows, text, type Obj } from "./parse.shared";
import { insightsBody, insightsUrl, type Kind } from "./urls";

export type Insights = { mutual: { id: number; name: string }[]; friendsSince: number | null; ageBand: string | null; playedTogether: number | null; origin: string | null };

/** Roblox's number and name for a source, and our words. For the last two only the number is known. */
const SOURCES: readonly (readonly [number, string | null, string])[] = [
  [1, "PlayerSearch", "player search"], [2, "InGame", "a game"], [3, "UserProfile", "a profile"], [4, "QqContactImporter", "QQ contacts"],
  [5, "WeChatContactImporter", "WeChat contacts"], [6, "QrCode", "a QR code"], [7, "ProfileShare", "a shared profile"], [8, "PhoneContactImporter", "phone contacts"],
  [9, "OffNetworkFriendLink", "a friend link"], [10, "FriendRecommendations", "People you may know"], [11, null, "a school member list"], [12, null, "the Connections page"],
];
export function originText(v: unknown): string | null {
  const words = v == null ? undefined : SOURCES.find(([n, name]) => String(v) === String(n) || v === name)?.[2];
  return words ? `Friended from ${words}` : null;
}

const none = (): Insights => ({ mutual: [], friendsSince: null, ageBand: null, playedTogether: null, origin: null });
const LATEST = Date.UTC(2100, 0); // later than this is a broken date
/** What each case tells. Every reader takes a broken insight as "nothing". */
const READ: Record<number, (i: Obj) => Partial<Insights>> = {
  1: (i) => ({ mutual: Object.entries(obj(obj(i["mutualFriendInsight"])?.["mutualFriends"]) ?? {}).flatMap(([key, v]) => {
    const n = id(key), who = obj(v);
    return n ? [{ id: n, name: text(who?.["displayName"], 60) || text(who?.["username"], 60) || text(who?.["name"], 60) }] : [];
  }) }),
  2: (i) => ({ origin: originText(obj(i["friendRequestOriginInsight"])?.["friendRequestOriginSource"]) }),
  4: (i) => { const at = Number(obj(obj(i["friendshipAgeInsight"])?.["friendsSinceDateTime"])?.["seconds"]) * 1000; return { friendsSince: at > 0 && at < LATEST ? at : null }; },
  5: (i) => ({ ageBand: text(obj(i["userAgeVerifiedInsight"])?.["verifiedAgeBandLabel"], 30) || null }),
  8: (i) => { const t = obj(i["playedTogetherInsight"]); return { playedTogether: t?.["havePlayedTogether"] === true ? id(t["mostFrequentUniverseId"]) : null }; },
};

/** What the answer says about these people, never about another. Roblox has an entry for everybody but yourself, also when it knows nothing: somebody without
 *  one is left out, and none at all is no answer. */
export function parseInsights(v: unknown, uids: readonly number[]): Map<number, Insights> {
  const out = new Map<number, Insights>();
  for (const e of rows(v, "userInsights")) {
    const uid = id(e["targetUser"]), list = e["profileInsights"], said = none();
    if (!uid || !uids.includes(uid) || out.has(uid)) continue;
    for (const i of Array.isArray(list) ? list.map(obj) : []) if (i) Object.assign(said, READ[Number(i["insightCase"])]?.(i));
    out.set(uid, said);
  }
  if (!out.size) throw new Error("No insights");
  return out;
}

/** One request for up to 100 people. ask.feature.ts sends the same one early, so these options and those stay alike. */
export const manyInsights = (life: Life, uids: readonly number[], kind: Kind): Promise<Map<number, Insights>> =>
  read(life, insightsUrl, { body: insightsBody(uids, kind), private: true, retry: false, maxAge: 300_000, parse: (v) => parseInsights(v, uids) });
export const insights = async (life: Life, uid: number, kind: Kind): Promise<Insights> => (await manyInsights(life, [uid], kind)).get(uid)!;
