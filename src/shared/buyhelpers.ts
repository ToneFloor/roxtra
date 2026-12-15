// Adapted from RoValra (GPL-3.0) content/features/catalog/purchasePrompt.js, content/features/games/quickplay.js (paid-access part), content/features/catalog/hiddenCatalog.js, content/features/games/privateGames.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure logic for purchase and visibility helpers (src/content/buyhelpers.ts). No DOM, no network.
// Verified by test/unit/buyhelpers.test.mjs.
//
// Idea sources (behaviour only, code is written for Roxtra): RoGold "Balance After Purchase", "Paid Access Price",
// "View Hidden Items", "View Restricted Games"; RoValra features/catalog/purchasePrompt.js (dialog price + balance),
// features/games/quickplay.js (paid-access badge), features/catalog/hiddenCatalog.js (hidden item card),
// features/games/privateGames.js (restricted game metadata). Everything here uses Roblox's own public endpoints only.

import { plusPrice, plusEligibility, type Tier } from "./plus";

// ── small helpers ────────────────────────────────────────────────────────────
export const R = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function chunk<T>(a: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  if (!(n >= 1)) return out;
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

/**
 * An exact Robux amount from text: "1,234", "R$ 12", "50". Abbreviated amounts ("1.2K", "3M+") and words ("Free") give null,
 * because an abbreviated number can not be used for arithmetic.
 */
export function parseRobuxText(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = s.replace(/R\$|Robux/gi, "").replace(/[\s  ]/g, "");
  if (/^\d{1,3}(,\d{3})+$/.test(t) || /^\d{1,12}$/.test(t)) return Number(t.replace(/,/g, ""));
  return null;
}

// ── 1. purchase dialog ───────────────────────────────────────────────────────
/** `GET economy.roblox.com/v1/users/{id}/currency` -> `{ robux }`. */
export function parseCurrency(resp: unknown): number | null {
  const v = (resp as { robux?: unknown } | null)?.robux;
  return isNum(v) && v >= 0 ? Math.floor(v) : null;
}

export type Afford = { after: number; short: number; ok: boolean };
/** Balance left after paying `price`, and how many Robux are missing when the balance is too low. */
export function afford(balance: number, price: number): Afford {
  const after = balance - price;
  return { after, short: after < 0 ? -after : 0, ok: after >= 0 };
}

export type Purchase = {
  /** Main line. */
  text: string;
  /** Price above the balance. */
  warn: boolean;
  /** Second line: the price after the viewer's Plus discount, when one applies. */
  plusText: string | null;
};

/** What the dialog addition says. `plus` is the quote for the viewer's tier, or null when no Plus line should show. */
export function describePurchase(o: { balance: number; price: number; plus?: { plus: number; pct: number; assumed: boolean } | null }): Purchase {
  const a = afford(o.balance, o.price);
  const text = a.ok ? `Balance after: ${R(a.after)}` : `Not enough Robux: ${R(a.short)} short (balance ${R(o.balance)})`;
  let plusText: string | null = null;
  const p = o.plus;
  if (p && p.plus < o.price) {
    const pa = afford(o.balance, p.plus);
    plusText = `With Plus: ${p.assumed ? "~" : ""}${R(p.plus)} (${p.pct}% off)` + (pa.ok ? `, balance after: ${R(pa.after)}` : `, still ${R(pa.short)} short`);
  }
  return { text, warn: !a.ok, plusText };
}

/**
 * With-Plus price for a dialog price, or null when Plus does not apply. Uses src/shared/plus.ts (same rules as the item page:
 * floor rounding, no resale, nothing above 1,000,000). `alreadyDiscounted` = the dialog itself already shows a Plus discount.
 */
export function dialogPlusQuote(o: { price: number; tier: Tier | null; resale: boolean; alreadyDiscounted: boolean }): { plus: number; pct: number; assumed: boolean } | null {
  if (!o.tier || o.alreadyDiscounted) return null;
  if (!plusEligibility({ price: o.price, resale: o.resale }).ok) return null;
  const plus = plusPrice(o.price, o.tier.pct);
  if (plus >= o.price) return null;
  return { plus, pct: o.tier.pct, assumed: o.tier.assumed };
}

/** Text of a clicked button: is it one that opens a purchase confirmation? */
export function looksLikeBuyButton(text: string): boolean {
  return /^\s*(buy|get|purchase|redeem|unlock|buy now|get now)\b/i.test(text);
}

// ── 2. paid-access price on game cards ───────────────────────────────────────
export const GAMES_BATCH = 50; // games.roblox.com/v1/games rejects more than 50 universe ids (verified live 2026-12-15, error code 9)

/**
 * The universe id of a game card. Both markups carry it in the link's `universeId` query parameter (logged-in SDUI tiles
 * `a.sdui-game-tile-primary` have no id attribute); the logged-out `a.game-card-link` also has it as its id attribute.
 */
export function universeIdOfCard(idAttr: string | null | undefined, href: string | null | undefined): number | null {
  const m = /[?&]universeId=(\d{1,15})(?:&|$|#)/.exec(href ?? "");
  if (m) return Number(m[1]);
  return idAttr && /^\d{1,15}$/.test(idAttr) ? Number(idAttr) : null;
}

/** `GET games.roblox.com/v1/games?universeIds=` -> universe id -> price, only rows with a positive whole-Robux `price`. */
export function paidPrices(resp: unknown): Map<number, number> {
  const out = new Map<number, number>();
  const data = (resp as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return out;
  for (const g of data as Record<string, unknown>[]) {
    if (g && isNum(g.id) && isNum(g.price) && g.price > 0) out.set(g.id, Math.floor(g.price));
  }
  return out;
}

/** `multiget-playability-status` -> universe ids Roblox says the viewer can already play (owned or free to enter). */
export function playableIds(resp: unknown): Set<number> {
  const out = new Set<number>();
  if (!Array.isArray(resp)) return out;
  for (const r of resp as Record<string, unknown>[]) if (r && isNum(r.universeId) && r.isPlayable === true) out.add(r.universeId);
  return out;
}

/** Cache entries older than `ttl` ms are dropped. Entries are `[price, savedAt]`; the original save time is kept. */
export function freshPrices(raw: unknown, now: number, ttl: number): Map<number, { price: number; at: number }> {
  const out = new Map<number, { price: number; at: number }>();
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(v) || !isNum(v[0]) || !isNum(v[1]) || !/^\d+$/.test(k)) continue;
    if (now - v[1] <= ttl && now >= v[1]) out.set(Number(k), { price: v[0], at: v[1] });
  }
  return out;
}

// ── 3. hidden / moderated catalog items ──────────────────────────────────────
export type Verdict = "yes" | "no" | "unknown";
/**
 * Is this the "page not found" shell? Roblox answers a hidden or moderated /catalog/{id} with HTTP 404 and its error page
 * (verified live 2026-12-15). `status` is `PerformanceNavigationTiming.responseStatus` (undefined where unsupported).
 */
export function isMissingPage(status: number | undefined, errorShown: boolean): Verdict {
  if (status === 404 || errorShown) return "yes";
  if (status === 200) return "no";
  return "unknown";
}

const TYPES: Record<number, string> = {
  1: "Image", 2: "T-Shirt", 3: "Audio", 4: "Mesh", 5: "Lua", 8: "Hat", 9: "Place", 10: "Model", 11: "Shirt", 12: "Pants", 13: "Decal",
  17: "Head", 18: "Face", 19: "Gear", 21: "Badge", 24: "Animation", 27: "Torso", 28: "Right Arm", 29: "Left Arm", 30: "Left Leg",
  31: "Right Leg", 32: "Package", 34: "Game Pass", 38: "Plugin", 40: "MeshPart", 41: "Hair Accessory", 42: "Face Accessory",
  43: "Neck Accessory", 44: "Shoulder Accessory", 45: "Front Accessory", 46: "Back Accessory", 47: "Waist Accessory", 48: "Climb Animation",
  49: "Death Animation", 50: "Fall Animation", 51: "Idle Animation", 52: "Jump Animation", 53: "Run Animation", 54: "Swim Animation",
  55: "Walk Animation", 56: "Pose Animation", 61: "Emote", 62: "Video", 64: "T-Shirt Accessory", 65: "Shirt Accessory", 66: "Pants Accessory",
  67: "Jacket Accessory", 68: "Sweater Accessory", 69: "Shorts Accessory", 70: "Left Shoe Accessory", 71: "Right Shoe Accessory",
  72: "Dress Skirt Accessory", 73: "Font Family", 74: "Font Face", 76: "Eyebrow Accessory", 77: "Eyelash Accessory", 78: "Mood Animation",
  79: "Dynamic Head",
};
export const assetTypeName = (id: unknown): string => (isNum(id) && TYPES[id]) || "Item";

export type Creator = { id: number | null; name: string; type: "User" | "Group" };
export type HiddenItem = {
  kind: "Asset" | "Bundle";
  id: number;
  name: string;
  creator: Creator | null;
  type: string;
  created: string | null;
  updated: string | null;
  /** Price Roblox still reports (null when it reports none). */
  price: number | null;
  forSale: boolean;
  limited: boolean;
  description: string;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

/** `GET economy.roblox.com/v2/assets/{id}/details` (public, works logged out; PascalCase fields). */
export function normalizeAsset(d: unknown): HiddenItem | null {
  const x = d as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || !isNum(x.AssetId) || !str(x.Name)) return null;
  const c = x.Creator as Record<string, unknown> | null | undefined;
  const cid = c && isNum(c.CreatorTargetId) ? c.CreatorTargetId : c && isNum(c.Id) ? c.Id : null;
  return {
    kind: "Asset", id: x.AssetId, name: str(x.Name),
    creator: c && str(c.Name) ? { id: cid, name: str(c.Name), type: c.CreatorType === "Group" ? "Group" : "User" } : null,
    type: assetTypeName(x.AssetTypeId), created: iso(x.Created), updated: iso(x.Updated),
    price: isNum(x.PriceInRobux) ? x.PriceInRobux : null, forSale: x.IsForSale === true,
    limited: x.IsLimited === true || x.IsLimitedUnique === true, description: str(x.Description),
  };
}

/** `GET catalog.roblox.com/v1/bundles/{id}/details` (public; camelCase, no created/updated). */
export function normalizeBundle(d: unknown): HiddenItem | null {
  const x = d as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || !isNum(x.id) || !str(x.name)) return null;
  const c = x.creator as Record<string, unknown> | null | undefined;
  const p = x.product as Record<string, unknown> | null | undefined;
  return {
    kind: "Bundle", id: x.id, name: str(x.name),
    creator: c && str(c.name) ? { id: isNum(c.id) ? c.id : null, name: str(c.name), type: c.type === "Group" ? "Group" : "User" } : null,
    type: str(x.bundleType) ? `Bundle (${str(x.bundleType).replace(/([a-z])([A-Z])/g, "$1 $2")})` : "Bundle",
    created: null, updated: null,
    price: p && isNum(p.priceInRobux) ? p.priceInRobux : null, forSale: p?.isForSale === true,
    limited: false, description: str(x.description),
  };
}

/** `economy.roblox.com/v1/assets/{id}/resale-data` -> recent average price, or null. */
export function parseRap(resp: unknown): number | null {
  const v = (resp as { recentAveragePrice?: unknown } | null)?.recentAveragePrice;
  return isNum(v) && v > 0 ? v : null;
}

export type PriceInfo = { label: string; value: string };
/** The price line of the hidden-item card. Never claims the item is for sale unless Roblox says so. */
export function priceInfo(it: HiddenItem, rap: number | null): PriceInfo {
  if (it.forSale && it.price !== null) return { label: "Price", value: it.price === 0 ? "Free" : R(it.price) };
  if (it.price !== null && it.price > 0) return { label: "Last known price", value: `${R(it.price)} (not for sale)` };
  if (rap !== null) return { label: "Recent average price", value: `${R(rap)} (limited, not for sale)` };
  return { label: "Price", value: "Not for sale" };
}

export type ThumbState = { url: string | null; note: string | null };
/** `thumbnails.roblox.com` row -> picture or a note. A Blocked thumbnail means Roblox removed the image, which is what moderation does. */
export function thumbState(row: { state?: string; imageUrl?: string | null } | null | undefined): ThumbState {
  if (row?.state === "Completed" && row.imageUrl && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(row.imageUrl)) return { url: row.imageUrl, note: null };
  if (row?.state === "Blocked") return { url: null, note: "Roblox removed this item's image (usually moderation)." };
  return { url: null, note: null };
}

// ── 4. private / restricted experiences ──────────────────────────────────────
export type RestrictedGame = {
  id: number;
  name: string;
  creator: Creator | null;
  created: string | null;
  updated: string | null;
  visits: number | null;
  playing: number | null;
  rootPlaceId: number | null;
  genre: string | null;
  maxPlayers: number | null;
  price: number | null;
};

/** `GET games.roblox.com/v1/games?universeIds=` -> the row for `universeId`, or null if Roblox returned none for it. */
export function normalizeGame(resp: unknown, universeId: number): RestrictedGame | null {
  const data = (resp as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const g = (data as Record<string, unknown>[]).find((r) => r && r.id === universeId);
  // Roblox answers with a placeholder row (id 0, name "[TITLE UNAVAILABLE]", creator "[UNKNOWN]") when the viewer may not see the experience (seen live 2026-12-15).
  if (!g || !str(g.name) || /^\[[A-Z ]*UNAVAILABLE\]$/.test(str(g.name))) return null;
  const c = g.creator as Record<string, unknown> | null | undefined;
  return {
    id: universeId, name: str(g.name),
    creator: c && str(c.name) ? { id: isNum(c.id) ? c.id : null, name: str(c.name), type: c.type === "Group" ? "Group" : "User" } : null,
    created: iso(g.created), updated: iso(g.updated),
    visits: isNum(g.visits) ? g.visits : null, playing: isNum(g.playing) ? g.playing : null,
    rootPlaceId: isNum(g.rootPlaceId) ? g.rootPlaceId : null,
    genre: str(g.genre_l1) || str(g.genre) || null, maxPlayers: isNum(g.maxPlayers) ? g.maxPlayers : null,
    price: isNum(g.price) && g.price > 0 ? g.price : null,
  };
}

/** "ContextualPlayabilityUnrated" -> "Unrated", "UnderReview" -> "Under review". */
export function humanizeStatus(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw || raw === "Playable") return null;
  const t = raw.replace(/^ContextualPlayability/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : null;
}

/** First playability row for a universe from `multiget-playability-status`. */
export function playabilityOf(resp: unknown, universeId: number): { status: string | null; text: string | null } {
  const row = Array.isArray(resp) ? (resp as Record<string, unknown>[]).find((r) => r && r.universeId === universeId) : undefined;
  return { status: humanizeStatus(row?.playabilityStatus), text: row && typeof row.unplayableDisplayText === "string" && row.unplayableDisplayText ? row.unplayableDisplayText : null };
}

/** Place id and optional universe id out of `/games/{placeId}/...` and the page's `#game-detail-meta-data`. */
export function gamePathPlaceId(pathname: string): number | null {
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/games\/(\d{1,15})(?:\/|$)/i.exec(pathname);
  return m ? Number(m[1]) : null;
}

// ── dates ────────────────────────────────────────────────────────────────────
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "31 Oct 2013" in UTC, locale independent; empty string for a bad date. */
export function fmtDate(s: string | null | undefined): string {
  const t = s ? Date.parse(s) : NaN;
  if (Number.isNaN(t)) return "";
  const d = new Date(t);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "13 years ago", "3 months ago", "today". */
export function ago(s: string | null | undefined, now: number): string {
  const t = s ? Date.parse(s) : NaN;
  if (Number.isNaN(t) || t > now) return "";
  const days = Math.floor((now - t) / 86_400_000);
  if (days < 1) return "today";
  if (days < 60) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30.44);
  if (months < 24) return `${months} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}
