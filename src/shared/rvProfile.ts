// Pure helpers for the RoValra profile/friends ports (content/profileTools.ts, statusBubble.ts, friendOrigin.ts, invBulk.ts).
// No DOM, no network: unit-tested in test/unit/rovalra-prof.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/usernameColor.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/core/utils/trackers/friendslist.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/core/profile/descriptionhandler.js@4c2206d

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };

// ── username colour (the colour Roblox's classic chat gives a name) ──
const NAME_COLORS = ["#fd2943", "#01a2ff", "#02b857", "#6b327c", "#da8541", "#f5cd30", "#e8bac8", "#d7c59a"];
export function usernameColor(name: string): string | null {
  const u = name.trim().replace(/^@/, "");
  if (!u) return null;
  let value = 0;
  for (let i = 0; i < u.length; i++) {
    let c = u.charCodeAt(i), rev = u.length - i;
    if (u.length % 2 === 1) rev -= 1;
    if (rev % 4 >= 2) c = -c;
    value += c;
  }
  return NAME_COLORS[((value % NAME_COLORS.length) + NAME_COLORS.length) % NAME_COLORS.length];
}

// ── where a friendship started ──
const ORIGINS: Record<number, string> = {
  1: "player search", 2: "an experience", 3: "a profile", 4: "QQ contacts", 5: "WeChat contacts", 6: "a QR code",
  7: "a shared profile", 8: "phone contacts", 9: "a friend link", 10: "People you may know", 11: "a school member list", 12: "the Connections page",
};
const ORIGIN_NAMES: Record<string, number> = {
  PlayerSearch: 1, InGame: 2, UserProfile: 3, QqContactImporter: 4, WeChatContactImporter: 5, QrCode: 6, ProfileShare: 7,
  PhoneContactImporter: 8, OffNetworkFriendLink: 9, FriendRecommendations: 10,
};
/** "Friended from a QR code", or null for a source Roblox does not name. */
export function originText(source: unknown): string | null {
  const n = typeof source === "string" && ORIGIN_NAMES[source] ? ORIGIN_NAMES[source] : Number(source);
  return ORIGINS[n] ? `Friended from ${ORIGINS[n]}` : null;
}
/** multiProfileInsights response -> user id -> origin text (insightCase 2 = friend request origin). */
export function parseOrigins(resp: unknown): Map<number, string> {
  const out = new Map<number, string>();
  const list = isObj(resp) && Array.isArray(resp.userInsights) ? resp.userInsights : [];
  for (const u of list) {
    if (!isObj(u) || !Array.isArray(u.profileInsights)) continue;
    const id = posInt(u.targetUser);
    for (const i of u.profileInsights) {
      if (!id || !isObj(i) || i.insightCase !== 2 || !isObj(i.friendRequestOriginInsight)) continue;
      const t = originText(i.friendRequestOriginInsight.friendRequestOriginSource);
      if (t) out.set(id, t);
    }
  }
  return out;
}

// ── status bubble: the "s:<text>" line in a player's About text (RoValra's description format) ──
export const STATUS_MAX = 128, ABOUT_MAX = 1000;
export function statusFrom(description: unknown): string {
  const m = typeof description === "string" ? /^s:(.+)$/m.exec(description) : null;
  const t = m ? m[1].trim() : "";
  return t.length > STATUS_MAX ? t.slice(0, STATUS_MAX) + "..." : t;
}
/** The About text with its status line replaced (empty status = removed). null when it would not fit Roblox's 1000 characters. */
export function withStatus(description: string, status: string): string | null {
  const clean = status.replace(/[\r\n]+/g, " ").trim().slice(0, STATUS_MAX);
  const rest = description.replace(/\r\n/g, "\n").split("\n").filter((l) => !l.startsWith("s:")).join("\n").replace(/\s+$/, "");
  const next = clean ? (rest ? `${rest}\ns:${clean}` : `s:${clean}`) : rest;
  return next.length > ABOUT_MAX ? null : next;
}

// ── hidden experiences ──
export type Place = { universeId: number; placeId: number; name: string };
export function parsePlaces(resp: unknown): Place[] {
  const list = isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  return list.flatMap((r) => {
    const universeId = isObj(r) ? posInt(r.universeId) : null, placeId = isObj(r) ? posInt(r.placeId) : null;
    return universeId && placeId ? [{ universeId, placeId, name: typeof (r as Record<string, unknown>).name === "string" ? String((r as Record<string, unknown>).name) : "Untitled experience" }] : [];
  });
}
/** Created places whose experience is not in the public list, one per experience. */
export function hiddenPlaces(created: Place[], publicIds: Set<number>): Place[] {
  const seen = new Set<number>();
  return created.filter((p) => !publicIds.has(p.universeId) && !seen.has(p.universeId) && !!seen.add(p.universeId));
}

// ── passes ──
export type Pass = { id: number; name: string; price: number; game: string };
export function parsePasses(resp: unknown, game: string): Pass[] {
  const list = isObj(resp) && Array.isArray(resp.gamePasses) ? resp.gamePasses : [];
  return list.flatMap((r) => {
    if (!isObj(r) || r.isForSale !== true) return [];
    const id = posInt(r.id), price = posInt(r.price);
    const name = String(r.displayName || r.name || "Pass");
    return id && price ? [{ id, price, name, game }] : [];
  });
}
export const sortPasses = (list: Pass[], dir: "asc" | "desc"): Pass[] =>
  [...list].sort((a, b) => (dir === "asc" ? a.price - b.price : b.price - a.price) || a.name.localeCompare(b.name));

// ── community sort: CSS `order` per tile, so React keeps its own nodes where they are ──
export type GroupSort = "default" | "az" | "za";
export function sortOrder(names: string[], mode: GroupSort): number[] {
  if (mode === "default") return names.map(() => 0);
  const idx = names.map((_, i) => i).sort((a, b) => names[a].localeCompare(names[b]) * (mode === "az" ? 1 : -1) || a - b);
  const out = new Array<number>(names.length);
  idx.forEach((i, pos) => (out[i] = pos + 1));
  return out;
}
