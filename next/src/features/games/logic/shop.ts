// The game's own shop and the viewer's discounts, as Roblox's website answers them. Pure.
// Derived from RoValra (GPL-3.0) src/content/features/games/tab/Shop.js and tab/shopOffers.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { StoreItem } from "./items";
import { positiveId, rec, rows, str, time } from "./read";

/** An item of either kind: the two count their ids apart. */
export const itemKey = (i: Pick<StoreItem, "kind" | "id">): string => `${i.kind} ${i.id}`;
export type Category = { readonly name: string; readonly keys: ReadonlySet<string> };
/** The categories that hold a pass or a product. Robux packs and whatever else are left out. */
export const parseShop = (raw: unknown): Category[] => rows(raw, "categories").flatMap((c) => {
  const r = rec(c), items = Array.isArray(r?.items) ? r.items : [], keys = new Set<string>();
  for (const x of items) { const i = rec(x), id = positiveId(i?.id); if (id && (i?.type === "GamePass" || i?.type === "Product")) keys.add(itemKey({ kind: i.type === "Product" ? "product" : "pass", id })); }
  return keys.size ? [{ name: str(r?.name).trim().slice(0, 40) || "More", keys }] : [];
});

export type Offer = { readonly title: string; readonly text: string; readonly ends: number | null };
/** What can be used now. One without a title says nothing, so it is left out. */
export const parseOffers = (raw: unknown, now: number): Offer[] => rows(raw, "offers").flatMap((x) => {
  const r = rec(x), ends = time(r?.expirationTimeInUTC), shown = Array.isArray(r?.presentationData) ? r.presentationData.map(rec) : [];
  const banner = rec(shown.find((p) => p?.type === "BANNER")?.banner), badge = rec(shown.find((p) => p?.type === "MENU_BADGE")?.menuBadge), title = str(banner?.title).trim() || str(badge?.title).trim();
  return r?.offerStatus === "AVAILABLE" && title && (ends === null || ends > now) ? [{ title: title.slice(0, 120), text: str(rec(banner?.modal)?.body).trim().slice(0, 300), ends }] : [];
});
