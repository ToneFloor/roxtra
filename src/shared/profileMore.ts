// Pure helpers for the profile extras ported from RoValra (content/profileMore.ts): social links, "Follows you",
// ID verification and the viewer-independent community roles. No DOM, no network: unit-tested in test/unit/profilemore.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/socialLinks.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/followsYou.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/idVerificationBadge.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/grouprole.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

/** Roblox's own icon-font class per platform (the profile page already loads it); unknown platforms get no icon. */
export const SOCIAL_ICONS: Record<string, string> = {
  facebook: "icon-regular-facebook", x: "icon-regular-twitter", twitter: "icon-regular-twitter", youtube: "icon-regular-youtube",
  twitch: "icon-regular-twitch", guilded: "icon-regular-guilded", discord: "icon-regular-discord",
};
const ORDER = ["facebook", "x", "twitter", "youtube", "twitch", "guilded", "discord"];
const NAMES: Record<string, string> = { facebook: "Facebook", x: "X", twitter: "X", youtube: "YouTube", twitch: "Twitch", guilded: "Guilded", discord: "Discord" };

export type SocialLink = { type: string; url: string; label: string; icon: string };

/** profile-platform `components.About.socialLinks` -> safe http(s) links, known platforms first, each URL once, at most 10. */
export function parseSocialLinks(profile: unknown): SocialLink[] {
  const about = isObj(profile) && isObj(profile.components) ? profile.components.About : undefined;
  const raw = isObj(about) ? about.socialLinks : undefined;
  if (!isObj(raw)) return [];
  const keys = Object.keys(raw).sort((a, b) => {
    const ia = ORDER.indexOf(a.toLowerCase()), ib = ORDER.indexOf(b.toLowerCase());
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const seen = new Set<string>(), out: SocialLink[] = [];
  for (const k of keys) {
    const v = raw[k];
    const href = isObj(v) && typeof v.url === "string" ? v.url : typeof v === "string" ? v : "";
    let url: URL;
    try { url = new URL(href); } catch { continue; }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (url.username || url.password || seen.has(url.href)) continue;
    seen.add(url.href);
    const type = k.toLowerCase();
    const target = isObj(v) && typeof v.target === "string" ? v.target.trim().slice(0, 60) : "";
    out.push({ type, url: url.href, label: target || NAMES[type] || url.hostname.replace(/^www\./, ""), icon: SOCIAL_ICONS[type] ?? "" });
    if (out.length >= 10) break;
  }
  return out;
}

/** friends.roblox.com/v1/user/following-exists -> does `uid` follow the signed-in viewer? null when Roblox does not say. */
export function parseFollowsYou(resp: unknown, uid: number): boolean | null {
  const list = isObj(resp) && Array.isArray(resp.followings) ? resp.followings : [];
  const row = list.find((r) => isObj(r) && Number(r.userId) === uid);
  return isObj(row) && typeof row.isFollowed === "boolean" ? row.isFollowed : null;
}

/** apis.roblox.com/talent/v1/users/verification -> ID-verified for `uid`; null when Roblox does not say. */
export function parseVerification(resp: unknown, uid: number): boolean | null {
  const list = isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  const row = list.find((r) => isObj(r) && Number(r.userId) === uid) ?? (list.length === 1 && isObj(list[0]) && list[0].userId === undefined ? list[0] : undefined);
  return isObj(row) && typeof row.isVerified === "boolean" ? row.isVerified : null;
}

/** groups.roblox.com/v1/users/{id}/groups/roles -> community id -> the PROFILE OWNER's role name. */
export function roleNames(resp: unknown): Map<number, string> {
  const out = new Map<number, string>();
  const list = isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  for (const r of list) {
    if (!isObj(r) || !isObj(r.group) || !isObj(r.role)) continue;
    const id = posInt(r.group.id), name = typeof r.role.name === "string" ? r.role.name.trim() : "";
    if (id && name && !out.has(id)) out.set(id, name.slice(0, 80));
  }
  return out;
}

/** "/communities/123/name" or "/groups/123/..." (optionally language-prefixed, absolute or relative) -> 123. */
export function communityIdFromHref(href: string | null | undefined): number | null {
  const m = /^(?:https:\/\/www\.roblox\.com)?(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:communities|groups)\/(\d+)(?:[/?#]|$)/i.exec(href ?? "");
  return m ? posInt(Number(m[1])) : null;
}
