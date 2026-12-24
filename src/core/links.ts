// What a Roblox link points at. Links come from pages and from people's clipboards: only the id is used, the address is always built here.
export type LinkKind = "game" | "item" | "bundle" | "user" | "group" | "badge" | "pass" | "asset";
export type LinkTarget = { readonly kind: LinkKind; readonly id: number; /** Without names, referral codes and language. */ readonly url: string };
// The id is a whole part of the path: 156abc is none.
const KINDS: readonly (readonly [path: RegExp, LinkKind, url: (id: number) => string])[] = [
  [/^\/games\/(\d+)(?:\/|$)/i, "game", (id) => `https://www.roblox.com/games/${id}`],
  [/^\/catalog\/(\d+)(?:\/|$)/i, "item", (id) => `https://www.roblox.com/catalog/${id}`],
  [/^\/bundles\/(\d+)(?:\/|$)/i, "bundle", (id) => `https://www.roblox.com/bundles/${id}`],
  [/^\/users\/(\d+)(?:\/|$)/i, "user", (id) => `https://www.roblox.com/users/${id}/profile`],
  [/^\/(?:groups|communities)\/(\d+)(?:\/|$)/i, "group", (id) => `https://www.roblox.com/communities/${id}`],
  [/^\/badges\/(\d+)(?:\/|$)/i, "badge", (id) => `https://www.roblox.com/badges/${id}`],
  [/^\/game-pass\/(\d+)(?:\/|$)/i, "pass", (id) => `https://www.roblox.com/game-pass/${id}`],
  [/^\/(?:library|store\/asset)\/(\d+)(?:\/|$)/i, "asset", (id) => `https://create.roblox.com/store/asset/${id}`],
];
/** `base` allows a plain path such as an href. null: not one of these pages, or not Roblox. */
export function linkTarget(link: string | null | undefined, base?: string): LinkTarget | null {
  let u: URL;
  try { u = new URL(link ?? "", base); } catch { return null; }
  if (u.protocol !== "https:" || !["www.roblox.com", "roblox.com", "web.roblox.com", "create.roblox.com"].includes(u.hostname)) return null;
  const path = u.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "");
  for (const [re, kind, url] of KINDS) {
    const id = Number(re.exec(path)?.[1]);
    if (id > 0 && Number.isSafeInteger(id)) return { kind, id, url: url(id) };
  }
  return null;
}
