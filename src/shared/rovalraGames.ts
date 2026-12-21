// Pure helpers for the RoValra game-page ports (events, trailer, shop widgets/offers, private games' passes, join info). No DOM, no network:
// test/unit/rovalra-games.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/games/about/events.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/core/utils/videoStreamer.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/thumbnails/gametrailers.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/tab/Shop.js + tab/shopOffers.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/gamePassViewer.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
const when = (v: unknown) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };

// ── events ──
export type GameEvent = { id: string; title: string; text: string; category: string; start: number | null; end: number | null; mediaId: number; placeId: number; going: boolean };

export function parseEvents(raw: unknown): GameEvent[] {
  const out: GameEvent[] = [];
  for (const r of arr(isObj(raw) ? raw.data : null)) {
    if (!isObj(r)) continue;
    const eid = String(r.id ?? "");
    if (!/^[A-Za-z0-9-]{1,40}$/.test(eid)) continue; // goes into URLs
    const time = isObj(r.eventTime) ? r.eventTime : {};
    const thumb = arr(r.thumbnails)[0], cat = arr(r.eventCategories)[0];
    out.push({
      id: eid, title: str(r.title) || str(r.displayTitle) || "Event", text: str(r.subtitle) || str(r.displaySubtitle) || str(r.description, 300),
      category: str(isObj(cat) ? cat.category : "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()),
      start: when(time.startUtc), end: when(time.endUtc), mediaId: id(isObj(thumb) ? thumb.mediaId : 0),
      placeId: id(r.placeId) || id(r.rootPlaceId), going: r.userRsvpStatus === "going",
    });
  }
  return out;
}

export const isOngoing = (e: GameEvent, now: number) => e.start != null && e.start <= now && (e.end == null || e.end > now);

/** Upcoming: ongoing first (newest start first), then soonest. Past: latest end first. Ended rows of the upcoming answer move to past. */
export function splitEvents(active: GameEvent[], past: GameEvent[], now: number): { upcoming: GameEvent[]; past: GameEvent[] } {
  const ended = (e: GameEvent) => e.end != null && e.end <= now;
  const upcoming = active.filter((e) => !ended(e)).sort((a, b) => {
    const ao = isOngoing(a, now), bo = isOngoing(b, now);
    if (ao !== bo) return ao ? -1 : 1;
    const x = a.start ?? Number.MAX_SAFE_INTEGER, y = b.start ?? Number.MAX_SAFE_INTEGER;
    return ao ? y - x : x - y;
  });
  const old = [...past];
  for (const e of active) if (ended(e) && !old.some((p) => p.id === e.id)) old.push(e);
  old.sort((a, b) => (b.end ?? 0) - (a.end ?? 0));
  return { upcoming, past: old };
}
export const parseGoing = (raw: unknown): number | null => (isObj(raw) && isObj(raw.counters) ? count(raw.counters.going) : null);

// ── trailer ──
export type Trailer = { videoId: number; assetType: "Video" | "GamePreviewVideo" };
/** games/v2/games/{u}/media: the first approved uploaded video (YouTube entries have no videoId). */
export function pickTrailer(raw: unknown): Trailer | null {
  for (const r of arr(isObj(raw) ? raw.data : null)) {
    if (!isObj(r) || r.approved !== true || (r.assetType !== "Video" && r.assetType !== "GamePreviewVideo") || !id(r.videoId)) continue;
    return { videoId: id(r.videoId), assetType: r.assetType };
  }
  return null;
}
/** Video files may only come from Roblox's own hosts. */
export function robloxMediaUrl(url: string, base?: string): string {
  try {
    const u = new URL(url, base);
    return u.protocol === "https:" && !u.username && /(^|\.)(rbxcdn|roblox)\.com$/i.test(u.hostname) ? u.href : "";
  } catch { return ""; }
}
export const videoLocation = (raw: unknown): string => {
  const first = arr(raw)[0];
  return isObj(first) && typeof first.location === "string" ? robloxMediaUrl(first.location) : "";
};
/** HLS master playlist -> the highest-bandwidth stream (Roblox uses a {$RBX-BASE-URI} placeholder). */
export function bestStream(master: string, masterUrl: string): string {
  const base = /NAME="RBX-BASE-URI",\s*VALUE="(.*?)"/.exec(master)?.[1] ?? "";
  let best = -1, path = "", pending = -1;
  for (const raw of master.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-STREAM-INF")) pending = Number(/BANDWIDTH=(\d+)/.exec(line)?.[1] ?? 0);
    else if (!line.startsWith("#") && pending >= 0) { if (pending > best) { best = pending; path = line; } pending = -1; }
  }
  return path ? robloxMediaUrl(path.replace("{$RBX-BASE-URI}", base), masterUrl) : "";
}
export function segments(playlist: string, playlistUrl: string): { init: string; parts: string[] } {
  let init = "";
  const parts: string[] = [];
  for (const raw of playlist.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-MAP:URI=")) init = robloxMediaUrl(line.slice(15).replace(/^"|"$/g, ""), playlistUrl);
    else if (!line.startsWith("#") && !line.startsWith("<")) { const u = robloxMediaUrl(line, playlistUrl); if (u) parts.push(u); }
  }
  return { init, parts };
}

// ── in-game shop + discounts ──
export type Offer = { title: string; body: string; expires: number | null };
/** apis.roblox.com/checkout/v1/offers?featureKeys=ROBLOX_SHOP: the available, unexpired ones that have a title. */
export function parseOffers(raw: unknown, now: number): Offer[] {
  const out: Offer[] = [];
  for (const o of arr(isObj(raw) ? raw.offers : null)) {
    if (!isObj(o) || o.offerStatus !== "AVAILABLE") continue;
    const expires = when(o.expirationTimeInUTC);
    if (expires != null && expires <= now) continue;
    const data = (type: string, key: string) => { const d = arr(o.presentationData).find((p) => isObj(p) && p.type === type); return isObj(d) && isObj(d[key]) ? (d[key] as Record<string, unknown>) : null; };
    const banner = data("BANNER", "banner"), badge = data("MENU_BADGE", "menuBadge");
    const title = str(banner?.title) || str(badge?.title);
    if (title) out.push({ title, body: str(isObj(banner?.modal) ? (banner!.modal as Record<string, unknown>).body : "", 500), expires });
  }
  return out;
}
export type ShopRef = { type: "GamePass" | "Product"; id: number };
export type ShopCategory = { id: string; name: string; items: ShopRef[] };
/** marketplace-widgets/v1/widgets/shop-widgets -> "All" + the experience's own categories. Robux packs are left out (nothing is sold here). */
export function parseShopWidget(raw: unknown): ShopCategory[] {
  const cats: ShopCategory[] = [], all = new Map<string, ShopRef>();
  for (const c of arr(isObj(raw) ? raw.categories : null)) {
    if (!isObj(c)) continue;
    const items: ShopRef[] = [];
    for (const i of arr(c.items)) {
      if (!isObj(i) || (i.type !== "GamePass" && i.type !== "Product") || !id(i.id)) continue;
      const ref: ShopRef = { type: i.type, id: id(i.id) };
      items.push(ref); all.set(`${ref.type}:${ref.id}`, ref);
    }
    if (items.length) cats.push({ id: String(c.id ?? cats.length), name: str(c.name, 40) || "Category", items });
  }
  return all.size ? [{ id: "all", name: "All", items: [...all.values()] }, ...cats] : [];
}
export type ShopItem = { type: "GamePass" | "Product"; id: number; name: string; price: number | null; iconId: number };
/** Developer products list rows (apis.roblox.com/developer-products/v2). */
export const parseProducts = (raw: unknown): ShopItem[] => arr(isObj(raw) ? raw.developerProducts : null).flatMap((p) =>
  isObj(p) && id(p.ProductId) ? [{ type: "Product" as const, id: id(p.ProductId), name: str(p.Name) || str(p.displayName) || "Product", price: count(p.PriceInRobux), iconId: id(p.IconImageAssetId) || id(p.displayIcon) }] : []);
/** A universe's passes (apis.roblox.com/game-passes/v1/universes/{u}/game-passes?passView=Full). Off sale = price null. */
export const parsePasses = (raw: unknown): ShopItem[] => arr(isObj(raw) ? raw.gamePasses ?? raw.data : null).flatMap((p) => {
  if (!isObj(p) || !id(p.id ?? p.gamePassId)) return [];
  const price = p.isForSale === false ? null : count(p.price ?? p.priceInRobux ?? p.PriceInRobux);
  return [{ type: "GamePass" as const, id: id(p.id ?? p.gamePassId), name: str(p.displayName) || str(p.name) || "Game pass", price, iconId: id(p.displayIconImageAssetId) || id(p.iconImageAssetId) }];
});
export type PassInfo = { name: string; description: string; price: number | null; iconId: number; placeId: number; creator: { id: number; name: string; group: boolean } | null };
/** apis.roblox.com/game-passes/v1/game-passes/{id}/product-info */
export function parsePassInfo(raw: unknown): PassInfo | null {
  if (!isObj(raw) || !str(raw.Name)) return null;
  const c = isObj(raw.Creator) ? raw.Creator : null;
  return {
    name: str(raw.Name), description: str(raw.Description, 1000), price: raw.IsForSale === true ? count(raw.PriceInRobux) : null, iconId: id(raw.IconImageAssetId), placeId: id(raw.PlaceId ?? raw.placeId),
    creator: c && str(c.Name) ? { id: id(c.CreatorTargetId), name: str(c.Name), group: c.CreatorType === "Group" } : null,
  };
}
export const priceText = (price: number | null) => (price == null ? "Off sale" : price === 0 ? "Free" : `R$ ${price.toLocaleString("en-US")}`);

// ── join info ──
/** presence.roblox.com/v1/presence/users for yourself: the server you are in now, or "" (only while in a game). */
export function presenceServer(raw: unknown, placeId: number): string {
  const p = arr(isObj(raw) ? raw.userPresences : null)[0];
  if (!isObj(p) || p.userPresenceType !== 2 || typeof p.gameId !== "string" || !/^[0-9a-fA-F-]{8,64}$/.test(p.gameId)) return "";
  return !placeId || id(p.placeId) === placeId || id(p.rootPlaceId) === placeId ? p.gameId : "";
}

/** games/v1/games/vip-servers/{universeId} answer (as sent by the page hook): the new server's id, "" for a failed purchase or anything odd. */
export function createdServerId(detail: unknown): string {
  let o: unknown = detail;
  if (typeof o === "string") { try { o = JSON.parse(o); } catch { return ""; } }
  if (!isObj(o) || o.FailureReason !== undefined || o.failureReason !== undefined) return "";
  const v = String(o.vipServerId ?? "");
  return /^[1-9]\d{0,18}$/.test(v) ? v : "";
}
