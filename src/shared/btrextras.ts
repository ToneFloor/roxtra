// Pure helpers for the BTRoblox-style extras (src/content/btrextras.ts, src/background/contextmenu.ts,
// src/content/robuxprecise.ts). Written for ROXTRA; only the feature ideas come from BTRoblox (no code, CSS or images).
// No DOM, no chrome.*: everything here is unit-tested (test/unit/btrextras.test.mjs).

const posId = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d{1,20}$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Badge stat cells: "0.3% (Insane)" -> "0.3%" with the word as a tooltip; "1569583" -> "1,569,583". null = leave as is. */
export function compactBadgeStat(text: string | null | undefined, locale?: string): { text: string; title: string } | null {
  const t = (text ?? "").trim();
  const rare = /^(\d{1,3}(?:[.,]\d+)?\s?%)\s*\(([^()]{1,40})\)$/.exec(t);
  if (rare) return { text: rare[1], title: `${rare[2]} (${rare[1]})` };
  if (/^\d{4,15}$/.test(t)) return { text: new Intl.NumberFormat(locale).format(Number(t)), title: t };
  return null;
}

/** Exact Robux, grouped: 1234567 -> "R$ 1,234,567". */
export function exactRobux(n: number, locale?: string): string {
  return `R$ ${new Intl.NumberFormat(locale).format(Math.max(0, Math.trunc(n)))}`;
}

/** Inventory categories for the profile inventory (asset type names Roblox's inventory v2 API accepts; checked live 2026-12-15). */
export const INV_CATEGORIES: { key: string; label: string; types: string[] }[] = [
  { key: "acc", label: "Accessories", types: ["Hat", "HairAccessory", "FaceAccessory", "NeckAccessory", "ShoulderAccessory", "FrontAccessory", "BackAccessory", "WaistAccessory"] },
  { key: "cloth", label: "Clothing", types: ["Shirt", "Pants", "TShirt", "TShirtAccessory", "ShirtAccessory", "PantsAccessory", "JacketAccessory", "SweaterAccessory", "ShortsAccessory", "DressSkirtAccessory", "LeftShoeAccessory", "RightShoeAccessory"] },
  { key: "body", label: "Heads and body", types: ["Face", "Head", "DynamicHead", "Torso", "LeftArm", "RightArm", "LeftLeg", "RightLeg", "EyebrowAccessory", "EyelashAccessory", "MoodAnimation"] },
  { key: "emote", label: "Emotes", types: ["EmoteAnimation"] },
  { key: "gear", label: "Gear", types: ["Gear"] },
  { key: "place", label: "Places", types: ["Place"] },
  { key: "create", label: "Creations", types: ["Model", "Decal", "Audio", "MeshPart", "Plugin", "Animation", "Video"] },
];
export type InvRow = { id: number; name: string; type: string };
export function parseInventory(json: unknown): { rows: InvRow[]; next: string | null } {
  const o = json as { data?: unknown; nextPageCursor?: unknown };
  const rows: InvRow[] = [];
  if (Array.isArray(o?.data)) for (const r of o.data as Record<string, unknown>[]) {
    const id = posId(r?.assetId);
    if (id && !rows.some((x) => x.id === id)) rows.push({ id, name: String(r?.name ?? r?.assetName ?? "").slice(0, 120) || `Item ${id}`, type: String(r?.assetType ?? "") });
  }
  return { rows, next: typeof o?.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}

/** Right-click menu: what a roblox.com link points at. null for anything that is not one of these pages. */
export type LinkTarget = { kind: "game" | "item" | "bundle" | "user" | "group" | "badge" | "pass" | "asset"; id: number; url: string };
const KINDS: [RegExp, LinkTarget["kind"], (id: number) => string][] = [
  [/^\/games\/(\d+)/i, "game", (id) => `https://www.roblox.com/games/${id}`],
  [/^\/catalog\/(\d+)/i, "item", (id) => `https://www.roblox.com/catalog/${id}`],
  [/^\/bundles\/(\d+)/i, "bundle", (id) => `https://www.roblox.com/bundles/${id}`],
  [/^\/users\/(\d+)(?:\/|$)/i, "user", (id) => `https://www.roblox.com/users/${id}/profile`],
  [/^\/(?:groups|communities)\/(\d+)/i, "group", (id) => `https://www.roblox.com/communities/${id}`],
  [/^\/badges\/(\d+)/i, "badge", (id) => `https://www.roblox.com/badges/${id}`],
  [/^\/game-pass\/(\d+)/i, "pass", (id) => `https://www.roblox.com/game-pass/${id}`],
  [/^\/library\/(\d+)/i, "asset", (id) => `https://create.roblox.com/store/asset/${id}`],
];
export function linkTarget(raw: string | null | undefined): LinkTarget | null {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || (host !== "www.roblox.com" && host !== "roblox.com" && host !== "web.roblox.com")) return null;
  const path = u.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "");
  for (const [re, kind, url] of KINDS) {
    const m = re.exec(path), id = m ? posId(m[1]) : null;
    if (id) return { kind, id, url: url(id) };
  }
  return null;
}
/** The URL patterns the background menu is shown for (Chrome match patterns). */
export const MENU_PATTERNS = ["games", "catalog", "bundles", "users", "groups", "communities", "badges", "game-pass", "library"]
  .flatMap((p) => [`https://www.roblox.com/${p}/*`, `https://www.roblox.com/*/${p}/*`]);

/** Home: universe id from a game tile link (the SDUI link carries `universeId=` in its query). */
export function universeFromHref(href: string | null | undefined): number | null {
  if (!href) return null;
  try { return posId(new URL(href, "https://www.roblox.com").searchParams.get("universeId")); } catch { return null; }
}
/** "12345" -> "12.3K playing" style text, short and locale-neutral (K / M). */
export function playingText(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  const v = n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(Math.trunc(n));
  return `${v.replace(/\.0(?=[KM])/, "")} playing`;
}

/** Game presence link for a Home friend tile: the root place page (null when not in a game we can name). */
export function presenceHref(p: { kind?: string; placeId?: number; rootPlaceId?: number } | undefined): string | null {
  if (!p || p.kind !== "ingame") return null;
  const id = posId(p.rootPlaceId) ?? posId(p.placeId);
  return id ? `https://www.roblox.com/games/${id}` : null;
}
