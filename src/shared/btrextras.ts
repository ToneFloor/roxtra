// Pure helpers for the BTRoblox-style extras (src/content/btrextras.ts, src/background/contextmenu.ts,
// src/content/robuxprecise.ts). Written for ROXTRA; only the feature ideas come from BTRoblox (no code, CSS or images).
// No DOM, no chrome.*: everything here is unit-tested (test/unit/btrextras.test.mjs).

export type ItemRef = { type: "Asset" | "Bundle"; id: number };

const posId = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d{1,20}$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** /catalog/N/... or /bundles/N/... (optionally under a /xx/ or /xx-yy/ locale prefix, absolute or relative) -> the item. */
export function cardItem(href: string | null | undefined): ItemRef | null {
  if (!href) return null;
  let path = href;
  try { path = new URL(href, "https://www.roblox.com").pathname; } catch { return null; }
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(catalog|bundles)\/(\d{1,20})(?:\/|$)/i.exec(path);
  const id = m ? posId(m[2]) : null;
  return m && id ? { type: m[1].toLowerCase() === "bundles" ? "Bundle" : "Asset", id } : null;
}
export const itemKey = (r: ItemRef) => `${r.type}:${r.id}`;

/** Ownership flags from a catalog `items/details` batch reply, when Roblox includes them (a boolean `owned` per row).
 *  null when the reply carries no such flag at all (then the caller asks per item). */
export function ownedFromBatch(json: unknown): Map<string, boolean> | null {
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return null;
  const out = new Map<string, boolean>();
  for (const r of rows as Record<string, unknown>[]) {
    const id = posId(r?.id);
    if (!id || typeof r?.owned !== "boolean") continue;
    out.set(itemKey({ type: r.itemType === "Bundle" ? "Bundle" : "Asset", id }), r.owned);
  }
  return out.size ? out : null;
}

/** The per-tab owned cache: { uid, at, v: { "Asset:1": true } }. Entries older than `ttl` or for another account are dropped. */
export type OwnedCache = { uid: number; at: number; v: Record<string, boolean> };
export function readOwnedCache(raw: string | null, uid: number, now: number, ttl = 10 * 60_000): Record<string, boolean> {
  try {
    const c = JSON.parse(raw ?? "null") as OwnedCache | null;
    if (!c || c.uid !== uid || typeof c.at !== "number" || now - c.at > ttl || now < c.at || typeof c.v !== "object" || !c.v) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(c.v)) if (/^(Asset|Bundle):\d{1,20}$/.test(k) && typeof v === "boolean") out[k] = v;
    return out;
  } catch { return {}; }
}
export function writeOwnedCache(prev: Record<string, boolean>, add: Map<string, boolean>, uid: number, now: number, cap = 2000): string {
  const v: Record<string, boolean> = { ...prev };
  for (const [k, b] of add) v[k] = b;
  const keys = Object.keys(v);
  for (const k of keys.slice(0, Math.max(0, keys.length - cap))) delete v[k]; // keep the newest `cap`
  return JSON.stringify({ uid, at: now, v } satisfies OwnedCache);
}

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

/** Asset types that are files a person can open in Studio (models, accessories, clothing templates, animations...).
 *  Left out: images, audio, meshes, places, badges, passes, videos, font families and other non-model types. */
const NOT_MODEL = new Set([1, 3, 4, 9, 16, 21, 34, 39, 40, 62, 63, 73, 74, 75, 76, 77, 78, 79]);
export const isModelType = (assetTypeId: number) => Number.isSafeInteger(assetTypeId) && assetTypeId > 0 && !NOT_MODEL.has(assetTypeId);

/** assetdelivery link that downloads the asset file (Roblox's own download route, the session cookie decides access). */
export function downloadUrl(id: number, version?: number): string {
  return `https://assetdelivery.roblox.com/v1/asset/?id=${id}${version && version > 0 ? `&version=${version}` : ""}`;
}
/** Suggested file name: the item name made safe + .rbxm (binary) or .rbxmx (XML). */
export function fileName(name: string, id: number, xml: boolean): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || `asset-${id}`;
  return `${base}.${xml ? "rbxmx" : "rbxm"}`;
}

export type Version = { n: number; created: string; published: boolean | null };
/** develop.roblox.com/v1/assets/{id}/saved-versions rows, read tolerantly (field casing has changed over the years). */
export function parseVersions(json: unknown): { list: Version[]; next: string | null } {
  const o = json as { data?: unknown; nextPageCursor?: unknown };
  const list: Version[] = [];
  if (Array.isArray(o?.data)) for (const r of o.data as Record<string, unknown>[]) {
    const n = posId(r?.assetVersionNumber ?? r?.AssetVersionNumber ?? r?.versionNumber);
    if (!n) continue;
    const created = String(r?.created ?? r?.Created ?? "");
    const pub = r?.isPublished ?? r?.IsPublished;
    list.push({ n, created: isNaN(Date.parse(created)) ? "" : created, published: typeof pub === "boolean" ? pub : null });
  }
  list.sort((a, b) => b.n - a.n);
  return { list, next: typeof o?.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}

/** economy v2 asset details -> the bits the item page adds: updated date and sales (when Roblox reports any). */
export function assetFacts(json: unknown): { updated: string | null; created: string | null; sales: number | null; typeId: number | null } {
  const o = (json ?? {}) as Record<string, unknown>;
  const date = (v: unknown) => (typeof v === "string" && !isNaN(Date.parse(v)) ? v : null);
  const sales = typeof o.Sales === "number" && Number.isSafeInteger(o.Sales) && o.Sales > 0 ? o.Sales : null;
  return { updated: date(o.Updated), created: date(o.Created), sales, typeId: posId(o.AssetTypeId) };
}

/** Updated differs from Created by more than a minute (otherwise "Updated" says nothing new). */
export const wasUpdated = (created: string | null, updated: string | null) =>
  !!updated && (!created || Math.abs(Date.parse(updated) - Date.parse(created)) > 60_000);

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
