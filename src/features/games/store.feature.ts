// On top of Roblox's Store tab: search, sort and filter its passes, the ones it does not list, and developer products. The box around it is
// storebar.feature.ts, what you spent here storespent.feature.ts: each switch starts and stops its own part.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js, storeSaleFilter.js, DeveloperProductsSection.js @284a706,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { ApiError, viewer } from "../../core/net";
import { button, enter } from "../../ui";
import { select } from "../../ui/float.shared";
import { emptyState, skeleton } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { plusTier, type Tier } from "../trades-money/public";
import { gameOf, type Game } from "./game.shared";
import { itemKey, type Category } from "./logic/shop";
import { countItems, filterItems, mergeItems, sortItems, type SaleMode, type StoreItem, type StoreSort } from "./logic/items";
import { robloxCards } from "./robloxcards";
import { storeBox } from "./storebox.shared";
import { shopCategories } from "./shopcategories";
import { facts, itemTile, ROW, storeItems, storePage } from "./storetile.shared";
import { whole } from "./words";

export const feature: Feature = { on: "store.passes", pages: ["game"], when: { near: "#store, #rx-store-tools" } };

const why = (e: unknown): string => !(e instanceof ApiError) || !e.status ? "Roblox didn't answer." : e.status === 429 ? "Roblox is rate limiting this. Try again in a minute."
  : e.status === 401 || e.status === 403 ? "Roblox says you are not allowed to read this. Are you logged in?" : `Roblox returned an error (${e.status}).`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer(), b = await storeBox(ctx);
  if (!game || !b) return;
  const tier = plusTier(ctx).catch(() => null);
  let more: HTMLElement | null = null;
  const products = button({ label: "Developer products", kind: "quiet", onPress: () => { products.set({ disabled: true }); b.below.prepend(more = shop(ctx, { kind: "product", game, uid, tier })); } });
  b.tools.prepend(products.el);
  const passes = shop(ctx, { kind: "pass", game, uid, tier, tools: b.tools, native: b.store.id === "store" ? b.host : null });
  b.main.append(passes); b.fit();
  ctx.undo(() => { b.home(); for (const el of [products.el, passes, more]) el?.remove(); b.fit(); }); // the buttons of the other part stay
};

// ── passes and developer products ──
type ShopOptions = { kind: StoreItem["kind"]; game: Game; uid: number | null; /** Drawn without it first: the Plus prices come once it is known. */ tier: Promise<Tier | null>; tools?: HTMLElement; /** Our box in Roblox's own pane. */ native?: HTMLElement | null };
const SORTS = [{ value: "default", label: "Roblox order" }, { value: "priceAsc", label: "Price: low to high" }, { value: "priceDesc", label: "Price: high to low" }, { value: "nameAsc", label: "Name (A-Z)" }, { value: "nameDesc", label: "Name (Z-A)" }] as const satisfies readonly { value: StoreSort; label: string }[];
const MODES = [{ value: "all", label: "All" }, { value: "onSale", label: "On sale" }, { value: "offSale", label: "Off sale" }, { value: "discounted", label: "Discounted for you" }, { value: "owned", label: "Owned" }] as const satisfies readonly { value: SaleMode; label: string }[];

function shop(ctx: Ctx, o: ShopOptions): HTMLElement {
  const isPass = o.kind === "pass", what = isPass ? "game passes" : "developer products";
  const sale = () => ctx.get("store.saleFilter");
  let tier: Tier | null = null, items: StoreItem[] = [], mode: SaleMode = "onSale", sort: StoreSort = "default", term = "", cursor: string | null = null, read1 = false, left = isPass ? 20 : 10, dates = false, inside: Category | null = null, shopPasses: StoreItem[] = [];

  const count = h("p", { class: "count muted small", role: "status" }), empty = h("div", { hidden: true }), foot = h("div", { class: "more", hidden: true }), wait = skeleton("box", { height: ROW, count: 1 });
  const grid = list<StoreItem>({ label: isPass ? "Game passes" : "Developer products", items: [], key: itemKey, row: (i) => itemTile(ctx, i, tier, dates), rowHeight: ROW, gap: 12, minWidth: 260, signal: ctx.signal });
  const native = o.native ? robloxCards(ctx, o.native, () => { native?.match(items); draw(); }) : null;

  function draw(): void {
    if (!read1) return;
    const pool = inside ? [...items, ...shopPasses].filter((i) => inside!.keys.has(itemKey(i))) : items, unknown = inside && !cursor ? inside.keys.size - pool.length : 0;
    const shown = sortItems(filterItems(pool, sale() ? mode : "all", term), sort), cards = native?.match(items), mine = cards ? shown.filter((i) => !cards.has(i.id)) : shown, c = countItems(pool);
    const parts = [`${c.onSale} on sale`, `${c.offSale} off sale`, c.discounted ? `${c.discounted} discounted` : "", isPass && o.uid !== null ? `${c.owned} owned` : ""].filter(Boolean).join(", ");
    count.textContent = `${isPass ? "Game passes: " : ""}${whole(c.total)} loaded: ${parts}. Showing ${whole(shown.length)}${cards?.size ? ` (${shown.length - mine.length} in Roblox's list)` : ""}.${unknown ? ` ${whole(unknown)} more only in the game.` : ""}`;
    empty.hidden = shown.length > 0;
    if (!shown.length) empty.replaceChildren(items.length ? emptyState({ title: `No ${what} match`, text: "Change the search or the filter." }) : emptyState({ title: `No ${what}`, text: "None found for this game." }));
    grid.items(mine);
    native?.show({ shown, sorted: sort !== "default", line: (i) => facts(i, tier) }, items);
  }
  /** One page more. What is loaded stays when it fails. */
  async function more(all: boolean): Promise<void> {
    foot.hidden = true;
    try {
      do {
        const p = await storePage(ctx, o.game.universeId, o.kind, cursor);
        left--; read1 = true; wait.remove();
        items = mergeItems(items, p.items);
        cursor = p.next === cursor ? null : p.next;
        draw();
      } while (all && cursor && left > 0);
      if (cursor && left > 0) say("", "Load more from Roblox"); else if (cursor) say(`Stopped at ${whole(items.length)}. There are more.`, null);
    } catch (e) { if (ctx.signal.aborted) return; wait.remove(); say(items.length ? `Couldn't load the rest. ${why(e)}` : `Couldn't load ${what}. ${why(e)}`, "Try again"); }
  }
  const say = (text: string, label: string | null) => { foot.replaceChildren(text ? h("span", { role: "alert" }, text) : "", label ? button({ label, onPress: () => void more(isPass) }).el : ""); foot.hidden = false; };

  const filter = select<SaleMode>({ label: "Sale filter", hideLabel: true, value: mode, choices: MODES.filter((m) => m.value !== "owned" || (isPass && o.uid !== null)), onChange: (v) => { mode = v; draw(); } });
  filter.el.hidden = !sale();
  ctx.watch(["store.saleFilter"], () => { filter.el.hidden = !sale(); draw(); });
  /** A category of the game's own shop: it may hold passes, and products of a page that is not loaded yet. */
  async function open(c: Category | null): Promise<void> {
    inside = c; draw();
    if (!c) return;
    if (cursor && !foot.hidden) void more(true);
    if (shopPasses.length || ![...c.keys].some((k) => k.startsWith("pass "))) return;
    try { shopPasses = (await storeItems(ctx, o.game.universeId, "pass")).items; draw(); } catch (e) { if (!ctx.signal.aborted) say(`Couldn't load the passes in here. ${why(e)}`, null); }
  }
  const show = isPass ? null : button({ label: "Show created and updated dates", kind: "quiet", size: "s", onPress: () => { dates = true; show!.set({ label: "Dates shown", disabled: true }); grid.refresh(); } });
  const el = h("section", { class: isPass ? "" : "part", "aria-label": isPass ? "Game passes" : "Developer products" }, isPass ? null : h("h3", null, "Developer products"),
    h("div", { class: "bar" }, h("div", { class: "find" }, searchField({ label: `Search ${what}`, placeholder: `Search ${what}`, onSearch: (q) => { term = q; draw(); } }).el),
      select({ label: "Sort", hideLabel: true, value: "default", choices: SORTS, onChange: (v) => { sort = v; draw(); } }).el, filter.el, o.tools ?? show?.el), isPass ? null : shopCategories(ctx, o.game.universeId, (c) => void open(c)), count, wait, grid.el, empty, foot);
  void more(isPass);
  void o.tier.then((t) => { if (!t || ctx.signal.aborted) return; tier = t; grid.refresh(); draw(); });
  if (!isPass) void enter(el);
  return el;
}
