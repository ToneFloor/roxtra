// Small checks on what Roblox shows for a person. No requests.

/** "/users/123/profile", in any language or as a full address, to 123. Not /users/123/friends. */
export function profileId(href: string | null | undefined): number | null {
  const n = Number(/\/users\/(\d{1,15})\/profile(?:[/?#]|$)/i.exec(href ?? "")?.[1]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const HIDDEN_PICTURE = "87249609dae614261c1058785f217b72"; // Roblox shows this one picture for every banned user
/** Roblox's grey stand-in for a picture it won't show. Banned users have it, but so does a normal friend with a moderated avatar. */
export function isPlaceholderSrc(src: string | null | undefined): boolean {
  if (!src || !URL.canParse(src, "https://www.roblox.com")) return false;
  const u = new URL(src, "https://www.roblox.com"), path = u.pathname.toLowerCase();
  return u.protocol === "https:" && /\.rbxcdn\.com$/i.test(u.hostname) && (path.includes(HIDDEN_PICTURE) || path.split("/").includes("unapprovedimage"));
}

/** Roblox's own words for a banned friend. */
export const isDeletedLabel = (text: string | null | undefined): boolean => /^account deleted$/i.test((text ?? "").replace(/\s+/g, " ").trim());
/** A name that is missing or only a stand-in ("[ Deleted ]", "Unavailable"): ask core's names service. */
export const noRealName = (name: string | null | undefined): boolean => { const n = (name ?? "").trim(); return !n || /^\[.*\]$|^unavailable$/i.test(n) || isDeletedLabel(n); };
