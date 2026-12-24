// One pass or developer product as a card, and reading them page by page. For the Store tab, the in-game shop and the passes of closed games.
import { h, type Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { card } from "../../ui/flow.shared";
import type { Tier } from "../trades-money/public";
import { mergeItems, normalizePasses, normalizeProductDates, normalizeProducts, type StoreItem } from "./logic/items";
import { plusFor } from "./logic/plus";
import { page } from "./logic/read";
import { pic } from "./pic";
import { date, robux } from "../../core/format";

/** The height of a card. Its CSS: PIC and TILE. */
export const ROW = 92;
export const TILE = `.k-cd{height:100%;padding:12px}.in{display:flex;align-items:center;gap:12px;min-width:0}.in>div{min-width:0}.in b,.in small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.price{font-variant-numeric:tabular-nums}.price s{color:var(--rx-text-muted);font-size:12px}.good{color:var(--rx-pos)}`;

type Kind = StoreItem["kind"];
/** One page. The first ones are shared by everybody who asks for them within `maxAge`. */
export function storePage(ctx: Ctx, universeId: number, kind: Kind, cursor: string | null, maxAge = 120_000): Promise<{ items: StoreItem[]; next: string | null }> {
  const isPass = kind === "pass", url = isPass
    ? `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?pageSize=100&passView=Full` // Full: price, owned and base price
    : `https://apis.roblox.com/developer-products/v2/universes/${universeId}/developerproducts?limit=400`;
  return read(ctx, cursor ? `${url}&${isPass ? "pageToken" : "cursor"}=${encodeURIComponent(cursor)}` : url, { private: true, maxAge, retry: false, parse: (r) => {
    const p = isPass ? page(r, "gamePasses", "nextPageToken") : page(r, "developerProducts");
    return { items: isPass ? normalizePasses(p.rows) : normalizeProducts(p.rows), next: p.next };
  } });
}
/** Page after page, 20 at most. A failed page rejects. */
export async function storeItems(ctx: Ctx, universeId: number, kind: Kind): Promise<{ items: StoreItem[]; whole: boolean }> {
  let items: StoreItem[] = [], cursor: string | null = null;
  for (let left = 20; left > 0; left--) {
    const p = await storePage(ctx, universeId, kind, cursor);
    items = mergeItems(items, p.items);
    if (!p.next || p.next === cursor) return { items, whole: true };
    cursor = p.next;
  }
  return { items, whole: false };
}

/** "Owned", "20% off", "R$ 270 with Plus", "Already 20% off for you" (Plus takes nothing more off that): what Roblox's own card does not say. */
export function facts(i: StoreItem, tier: Tier | null): string {
  const q = plusFor(i, tier);
  return [i.owned ? "Owned" : "", q?.applied ? `Already ${q.pct}% off for you` : i.forSale && i.discountPct !== null ? `${i.discountPct}% off` : "", q && !q.applied ? `${tier!.assumed ? "~" : ""}${robux(q.plus)} with Plus` : ""].filter(Boolean).join(" · ");
}
export function itemTile(ctx: Ctx, i: StoreItem, tier: Tier | null = null, dates = false): HTMLElement {
  const price = !i.forSale || i.price === null ? h("span", { class: "muted" }, "Off sale") : h("span", null, i.base !== null && i.base > i.price ? [h("s", null, robux(i.base)), " "] : null, i.price === 0 ? "Free" : robux(i.price));
  const extra = h("small", { class: i.owned ? "good" : "muted" }, facts(i, tier));
  if (dates && i.kind === "product") {
    extra.textContent = "Loading dates…";
    let d: ReturnType<typeof normalizeProductDates> = null, asked = false;
    const say = () => { extra.textContent = [d?.created ? `Created ${date(d.created)}` : "", d?.updated ? `Updated ${date(d.updated)}` : ""].filter(Boolean).join(" · ") || "Dates unavailable"; };
    void ctx.again(async () => { if (asked && !extra.isConnected) return; asked = true; d = await read(ctx, `https://apis.roblox.com/developer-products/v1/developer-products/${i.id}/details`, { maxAge: 600_000, retry: false, parse: normalizeProductDates }); say(); }).then(say); // not "unavailable" while it is still asked again
  }
  const body = h("div", { class: "in", title: i.description || i.name }, pic(i.iconId ? thumb(ctx, "assets", i.iconId) : null, 60), h("div", null, h("b", null, i.name), h("div", { class: "price" }, price), extra));
  return i.kind === "pass" ? card({ label: i.name, href: `https://www.roblox.com/game-pass/${i.id}/-`, body }) : card({ body });
}
