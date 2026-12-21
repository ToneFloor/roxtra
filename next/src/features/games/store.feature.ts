// On top of Roblox's Store tab: search, sort and filter its passes, the ones it does not list, and developer products. The box around it is
// storebar.feature.ts, what you spent here storespent.feature.ts: each switch starts and stops its own part.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js, storeSaleFilter.js, DeveloperProductsSection.js @284a706,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { ApiError, read, viewer } from "../../core/net";
import { button, enter } from "../../ui";
import { select } from "../../ui/float.shared";
import { card, skeleton } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { plusTier, type Tier } from "../trades-money/public";
import { gameOf, type Game } from "./game.shared";
import { countItems, filterItems, mergeItems, normalizePasses, normalizeProductDates, normalizeProducts, sortItems, type SaleMode, type StoreItem, type StoreSort } from "./logic/items";
import { plusFor } from "./logic/plus";
import { page, type Page } from "./logic/read";
import { pic } from "./pic";
import { robloxCards } from "./robloxcards";
import { robux, storeBox } from "./storebox.shared";
import { date, whole } from "./words";

export const feature: Feature = { on: "store.passes", pages: ["game"], when: { near: "#store, #rx-store-tools" } };

const why = (e: unknown): string => !(e instanceof ApiError) || !e.status ? "Roblox didn't answer." : e.status === 429 ? "Roblox is rate limiting this. Try again in a minute."
  : e.status === 401 || e.status === 403 ? "Roblox says you are not allowed to read this. Are you signed in?" : `Roblox returned an error (${e.status}).`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer(), b = await storeBox(ctx);
  if (!game || !b) return;
  const tier = await plusTier(ctx).catch(() => null);
  if (ctx.signal.aborted) return;
  let more: HTMLElement | null = null;
  const products = button({ label: "Developer products", kind: "quiet", onPress: () => { products.set({ disabled: true }); b.below.prepend(more = shop(ctx, { kind: "product", game, uid, tier })); } });
  b.tools.prepend(products.el);
  const passes = shop(ctx, { kind: "pass", game, uid, tier, tools: b.tools, native: b.store.id === "store" ? { store: b.store, host: b.host } : null });
  b.main.append(passes); b.fit();
  ctx.undo(() => { b.home(); for (const el of [products.el, passes, more]) el?.remove(); b.fit(); }); // the buttons of the other part stay
};

// ── passes and developer products ──
type ShopOptions = { kind: StoreItem["kind"]; game: Game; uid: number | null; tier: Tier | null; tools?: HTMLElement; native?: { store: HTMLElement; host: HTMLElement } | null };
const SORTS = [{ value: "default", label: "Roblox order" }, { value: "priceAsc", label: "Price: low to high" }, { value: "priceDesc", label: "Price: high to low" }, { value: "nameAsc", label: "Name: A to Z" }, { value: "nameDesc", label: "Name: Z to A" }] as const satisfies readonly { value: StoreSort; label: string }[];
const MODES = [{ value: "all", label: "All" }, { value: "onSale", label: "On sale" }, { value: "offSale", label: "Off sale" }, { value: "discounted", label: "Discounted for you" }, { value: "owned", label: "Owned" }] as const satisfies readonly { value: SaleMode; label: string }[];
const ROW = 92;

function shop(ctx: Ctx, o: ShopOptions): HTMLElement {
  const isPass = o.kind === "pass", what = isPass ? "game passes" : "developer products", url = isPass
    ? `https://apis.roblox.com/game-passes/v1/universes/${o.game.universeId}/game-passes?pageSize=50&passView=Full` // Full: price, owned and base price
    : `https://apis.roblox.com/developer-products/v2/universes/${o.game.universeId}/developerproducts?limit=400`;
  const next = (cursor: string | null) => read(ctx, cursor ? `${url}&${isPass ? "pageToken" : "cursor"}=${encodeURIComponent(cursor)}` : url, { private: true, maxAge: 120_000, retry: false,
    parse: (r): Page => isPass ? page(r, "gamePasses", "nextPageToken") : page(r, "developerProducts") });
  const sale = () => ctx.get("store.saleFilter");
  let items: StoreItem[] = [], mode: SaleMode = "onSale", sort: StoreSort = "default", term = "", cursor: string | null = null, read1 = false, left = isPass ? 20 : 10, dates = false;

  const count = h("p", { class: "count muted small", role: "status" }), empty = h("p", { class: "muted", hidden: true }), foot = h("div", { class: "more", hidden: true }), wait = skeleton("box", { height: ROW, count: 1 });
  const grid = list<StoreItem>({ label: isPass ? "Game passes" : "Developer products", items: [], key: (i) => String(i.id), row: (i) => tile(ctx, i, o.tier, dates), rowHeight: ROW, gap: 12, minWidth: 260, signal: ctx.signal });
  const native = o.native ? robloxCards(ctx, o.native.store, o.native.host, () => { native?.match(items); draw(); }) : null;

  function draw(): void {
    if (!read1) return;
    const shown = sortItems(filterItems(items, sale() ? mode : "all", term), sort), cards = native?.match(items), mine = cards ? shown.filter((i) => !cards.has(i.id)) : shown, c = countItems(items);
    const parts = [`${c.onSale} on sale`, `${c.offSale} off sale`, c.discounted ? `${c.discounted} discounted` : "", isPass && o.uid !== null ? `${c.owned} owned` : ""].filter(Boolean).join(", ");
    count.textContent = `${isPass ? "Game passes: " : ""}${whole(c.total)} loaded: ${parts}. Showing ${whole(shown.length)}${cards?.size ? ` (${shown.length - mine.length} in Roblox's list)` : ""}.`;
    empty.hidden = shown.length > 0;
    empty.textContent = items.length ? "Nothing matches the search and filter." : `No ${what} found for this experience.`;
    grid.items(mine);
    native?.show({ shown, sorted: sort !== "default", line: (i) => facts(i, o.tier) }, items);
  }
  /** One page more. What is loaded stays when it fails. */
  async function more(all: boolean): Promise<void> {
    foot.hidden = true;
    try {
      do {
        const p = await next(cursor);
        left--; read1 = true; wait.remove();
        items = mergeItems(items, isPass ? normalizePasses(p.rows) : normalizeProducts(p.rows));
        cursor = p.next === cursor ? null : p.next;
        draw();
      } while (all && cursor && left > 0);
      if (cursor && left > 0) say("", "Load more from Roblox"); else if (cursor) say(`Stopped at ${whole(items.length)}. There are more.`, null);
    } catch (e) { if (ctx.signal.aborted) return; wait.remove(); say(items.length ? `Couldn't load the rest. ${why(e)}` : `Couldn't load ${what}. ${why(e)}`, "Retry"); }
  }
  const say = (text: string, label: string | null) => { foot.replaceChildren(text ? h("span", { role: "alert" }, text) : "", label ? button({ label, onPress: () => void more(isPass) }).el : ""); foot.hidden = false; };

  const filter = select<SaleMode>({ label: "Sale filter", hideLabel: true, value: mode, choices: MODES.filter((m) => m.value !== "owned" || (isPass && o.uid !== null)), onChange: (v) => { mode = v; draw(); } });
  filter.el.hidden = !sale();
  ctx.watch(["store.saleFilter"], () => { filter.el.hidden = !sale(); draw(); });
  const show = isPass ? null : button({ label: "Show created and updated dates", kind: "quiet", size: "s", onPress: () => { dates = true; show!.set({ label: "Dates shown", disabled: true }); grid.refresh(); } });
  const el = h("section", { class: isPass ? "" : "part", "aria-label": isPass ? "Game passes" : "Developer products" }, isPass ? null : h("h3", null, "Developer products"),
    h("div", { class: "bar" }, h("div", { class: "find" }, searchField({ label: `Search ${what}`, placeholder: `Search ${what}`, onSearch: (q) => { term = q; draw(); } }).el),
      select({ label: "Sort", hideLabel: true, value: "default", choices: SORTS, onChange: (v) => { sort = v; draw(); } }).el, filter.el, o.tools ?? show?.el), count, wait, grid.el, empty, foot);
  void more(isPass);
  if (!isPass) void enter(el);
  return el;
}

/** "Owned", "20% off", "With Plus R$ 270", "Already 20% off for you" (Plus takes nothing more off that): what Roblox's own card does not say. */
function facts(i: StoreItem, tier: Tier | null): string {
  const q = plusFor(i, tier);
  return [i.owned ? "Owned" : "", q?.applied ? `Already ${q.pct}% off for you` : i.forSale && i.discountPct !== null ? `${i.discountPct}% off` : "", q && !q.applied ? `With Plus ${tier!.assumed ? "~" : ""}${robux(q.plus)}` : ""].filter(Boolean).join(" · ");
}
function tile(ctx: Ctx, i: StoreItem, tier: Tier | null, dates: boolean): HTMLElement {
  const price = !i.forSale || i.price === null ? h("span", { class: "muted" }, "Off sale") : h("span", null, i.base !== null && i.base > i.price ? [h("s", null, robux(i.base)), " "] : null, i.price === 0 ? "Free" : robux(i.price));
  const extra = h("small", { class: i.owned ? "good" : "muted" }, facts(i, tier));
  if (dates) {
    extra.textContent = "Loading dates…";
    void read(ctx, `https://apis.roblox.com/developer-products/v1/developer-products/${i.id}/details`, { maxAge: 600_000, retry: false, parse: normalizeProductDates }).catch(() => null).then((d) => {
      extra.textContent = [d?.created ? `Created ${date(d.created)}` : "", d?.updated ? `Updated ${date(d.updated)}` : ""].filter(Boolean).join(" · ") || "Dates unavailable";
    });
  }
  const body = h("div", { class: "in", title: i.description || i.name }, pic(i.iconId ? thumb(ctx, "assets", i.iconId) : null, 60), h("div", null, h("b", null, i.name), h("div", { class: "price" }, price), extra));
  return i.kind === "pass" ? card({ label: i.name, href: `https://www.roblox.com/game-pass/${i.id}/-`, body }) : card({ body });
}
