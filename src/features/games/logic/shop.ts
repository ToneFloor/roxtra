// A game's own shop categories, and your in-game discounts. Pure.
import type { StoreItem } from "./items";
import { clip, positiveId, rec, rows, str, time } from "./read";

/** Passes and products count their ids apart: 12 can be both. */
export const itemKey = (i: Pick<StoreItem, "kind" | "id">): string => `${i.kind} ${i.id}`;

export type Category = { readonly name: string; readonly keys: ReadonlySet<string> };
/** `marketplace-widgets/v1/widgets/shop-widgets`. */
export function parseShop(raw: unknown): Category[] {
  const out: Category[] = [];
  for (const row of rows(raw, "categories")) {
    const c = rec(row), keys = new Set<string>();
    for (const entry of Array.isArray(c?.items) ? c.items : []) {
      const i = rec(entry), id = positiveId(i?.id), kind = i?.type === "GamePass" ? "pass" : i?.type === "Product" ? "product" : null;
      if (id && kind) keys.add(itemKey({ kind, id }));
    }
    if (keys.size) out.push({ name: clip(str(c?.name).trim() || "More", 40), keys }); // a chip stays on one line on a phone
  }
  return out;
}

export type Offer = { readonly title: string; readonly text: string; readonly ends: number | null };
/** `checkout/v1/offers`: only what can be used now. */
export function parseOffers(raw: unknown, now: number): Offer[] {
  const out: Offer[] = [];
  for (const row of rows(raw, "offers")) {
    const o = rec(row), ends = time(o?.expirationTimeInUTC);
    if (o?.offerStatus !== "AVAILABLE" || (ends !== null && ends <= now)) continue;
    const shown = (Array.isArray(o.presentationData) ? o.presentationData : []).map(rec), of = (type: string, key: string) => rec(shown.find((p) => p?.type === type)?.[key]);
    const banner = of("BANNER", "banner"), title = str(banner?.title).trim() || str(of("MENU_BADGE", "menuBadge")?.title).trim();
    if (title) out.push({ title: clip(title, 100), text: clip(str(rec(banner?.modal)?.body).trim(), 400), ends }); // one line, and a few lines
  }
  return out;
}
