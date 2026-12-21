// A toolbar on top of Roblox's Store tab: search, sort and filter its passes, the ones it does not list, developer products, and what you
// spent here. Starts when the tab is first shown; nothing is asked before that.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js, storeSaleFilter.js, DeveloperProductsSection.js @284a706,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { ApiError, read, viewer } from "../../core/net";
import { button, enter, mask, mount } from "../../ui";
import { select } from "../../ui/float.shared";
import { card, rollingNumber, skeleton, swap } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { plusTier, type Tier } from "../trades-money/public";
import { gameOf, type Game } from "./game.shared";
import { countItems, filterItems, mergeItems, normalizePasses, normalizeProductDates, normalizeProducts, sortItems, type SaleMode, type StoreItem, type StoreSort } from "./logic/items";
import { plusFor } from "./logic/plus";
import { page, type Page } from "./logic/read";
import { coverage, spentScan } from "./logic/spent";
import { PIC, pic } from "./pic";
import { robloxCards } from "./robloxcards";
import { date, plural, whole } from "./words";

export const feature: Feature = { on: { any: ["store.passes", "store.spent"] }, pages: ["game"], when: { near: "#store, #rx-store-tools" } };

const CSS = `:host{display:block;margin:0 0 16px;padding-bottom:16px;border-bottom:1px solid var(--rx-line)}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bar>.find{flex:1 1 200px;max-width:320px}.bar>.tools{display:flex;flex-wrap:wrap;margin-left:auto}
.count{margin:8px 0!important}.k-cd{height:100%;padding:12px}.in{display:flex;align-items:center;gap:12px;min-width:0}.in>div{min-width:0}.in b,.in small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.price{font-variant-numeric:tabular-nums}.price s{color:var(--rx-text-muted);font-size:12px}.good{color:var(--rx-pos)}.bad{color:var(--rx-neg)}
.part{margin-top:24px}.part h3{margin-bottom:12px}.more{display:flex;align-items:center;gap:12px;margin-top:12px}
.sum{font:700 28px/36px var(--rx-font);color:var(--rx-text-strong)}.items{max-width:480px;margin-top:8px!important}.items li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--rx-line)}${PIC}`;

const robux = (n: number): string => `R$ ${whole(Math.round(n))}`;
const why = (e: unknown): string => !(e instanceof ApiError) || !e.status ? "Roblox didn't answer." : e.status === 429 ? "Roblox is rate limiting this. Try again in a minute."
  : e.status === 401 || e.status === 403 ? "Roblox says you are not allowed to read this. Are you signed in?" : `Roblox returned an error (${e.status}).`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer(), passes = ctx.get("store.passes"), spent = ctx.get("store.spent") && uid !== null;
  const store = document.getElementById("store") ?? document.getElementById("rx-store-tools");
  if (!game || !store || (!passes && !spent)) return;
  const host = h("div", { id: "rx-store" }), box = mount(host, { signal: ctx.signal, css: CSS }).box, below = h("div"), tools = h("div", { class: "tools" });
  ctx.place(host, { at: `#${store.id}`, where: "first" });
  const tier = passes ? await plusTier(ctx).catch(() => null) : null;
  if (ctx.signal.aborted) return;
  if (passes) {
    const products = button({ label: "Developer products", kind: "quiet", onPress: () => { products.set({ disabled: true }); below.prepend(shop(ctx, { kind: "product", game, uid, tier })); } });
    tools.append(products.el);
  }
  if (spent) {
    const b = button({ label: "Total I spent in this game", kind: "quiet", onPress: () => { b.set({ disabled: true }); const s = spending(ctx, game, uid); below.append(s); void enter(s); } });
    tools.append(b.el);
  }
  box.append(passes ? shop(ctx, { kind: "pass", game, uid, tier, tools, native: store.id === "store" ? { store, host } : null }) : h("div", { class: "bar" }, tools), below);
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

// ── what you spent ──
function spending(ctx: Ctx, game: Game, uid: number): HTMLElement {
  const total = rollingNumber(0, robux), sum = h("p", { class: "sum", hidden: true }, total.el), note = h("p", { class: "muted", role: "status" }), top = h("div"), box = mask(h("div", null, sum, top), "amounts");
  const url = `https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?transactionType=Purchase&limit=100&sortOrder=Desc`; // without Desc the oldest come first
  let fresh = false;
  const scan = spentScan({
    ctx: { universeId: game.universeId, placeIds: [game.placeId, game.rootPlaceId] }, account: uid, viewer, changed: () => draw(),
    page: (cursor) => read(ctx, cursor ? `${url}&cursor=${encodeURIComponent(cursor)}` : url, { private: true, maxAge: 300_000, retry: false, fresh, parse: (r) => page(r) }),
  });
  const go = button({ label: "Read older purchases", onPress: () => void (scan.state === "done" || scan.state === "capped" ? (fresh = true, scan.again()) : scan.more()) });
  function draw(): void {
    const s = scan.state, t = scan.totals(), reading = s === "reading";
    if (s === "idle") { sum.hidden = true; top.replaceChildren(); note.textContent = "The signed-in account changed. Reload the page to see its total."; go.el.hidden = true; return; }
    note.textContent = reading ? `Reading your purchase history… ${plural(t.scanned, "purchase")} so far` : `${t.count ? `${plural(t.count, "purchase")} in this game${t.pending ? ` (${t.pending} still pending)` : ""}. ` : "No purchases in this game found. "}${coverage(s, t, date)}`;
    sum.hidden = !t.count && s !== "done"; // R$ 0 only when the whole history was read
    total.set({ value: t.total });
    go.el.hidden = false;
    go.set({ busy: reading, label: s === "failed" ? "Try again" : s === "done" || s === "capped" ? "Read again" : "Read older purchases" });
    if (!reading) void swap(top, h("ul", { class: "items" }, t.byItem.slice(0, 8).map((x) => h("li", null, h("span", null, `${x.name}${x.count > 1 ? ` ×${x.count}` : ""}`), h("b", { class: "num" }, robux(x.total))))));
  }
  void scan.more();
  return h("section", { class: "part", "aria-label": "Total I spent in this game" }, h("h3", null, "Total I spent in this game"), box, note, h("div", { class: "more" }, go.el));
}
