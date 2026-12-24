// On top of Roblox's Store tab: all passes, also the ones it does not list, and on request the developer products. Nothing is bought here.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { number } from "../../core/format";
import { viewer } from "../../core/net";
import { button, enter } from "../../ui";
import { emptyState, failed, noMatch, skeleton } from "../../ui/flow.shared";
import { select } from "../../ui/float.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { plusTier, type Tier } from "../trades-money/public";
import { gameOf } from "./game.shared";
import { countItems, filterItems, mergeItems, sortItems, type SaleMode, type StoreItem, type StoreSort } from "./logic/items";
import { itemKey, type Category } from "./logic/shop";
import { robloxCards } from "./robloxcards";
import { shopCategories } from "./shopcategories";
import { storeBox } from "./storebox.shared";
import { facts, itemTile, ROW, storeItems, storePage } from "./storetile.shared";

export const feature: Feature = { on: "store.passes", pages: ["game"], when: { near: "#store, #rx-store-tools" } };

/** Pages of 100 passes and of 400 products: 2,000 and 4,000, more than any shop we saw. */
const PAGES = { pass: 20, product: 10 };
const FILTERS: readonly { value: SaleMode; label: string }[] = [{ value: "all", label: "All" }, { value: "onSale", label: "On sale" }, { value: "offSale", label: "Off sale" }, { value: "discounted", label: "Discounted for you" }];
const SORTS: readonly { value: StoreSort; label: string }[] = [{ value: "default", label: "Roblox order" }, { value: "priceAsc", label: "Price: low to high" }, { value: "priceDesc", label: "Price: high to low" }, { value: "nameAsc", label: "Name: A to Z" }, { value: "nameDesc", label: "Name: Z to A" }];

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), b = game && await storeBox(ctx);
  if (!game || !b) return;
  const look: Look = { tier: null, dates: false }, shelves: Shelf[] = [];

  // ── passes: page after page by themselves ──
  // drawn also when the cards are the same ones: Roblox may have redrawn what is inside, and our line went with it
  const cards = b.store.id === "store" ? robloxCards(ctx, b.host, () => { theirs = cards!.match(passes.items()); passes.draw(); }) : null;
  let theirs: ReadonlyMap<number, HTMLElement> = new Map();
  const passes = shelf(ctx, look, {
    kind: "pass", universeId: game.universeId, what: "game passes", title: "Game passes", tools: [b.tools], more: () => true,
    items: (all) => { if (cards) theirs = cards.match(all); return all; },
    own: cards ? (shown, sorted, all) => { cards.show({ shown, sorted, line: (i) => facts(i, look.tier) }, all); return shown.filter((i) => !theirs.has(i.id)); } : undefined,
  });
  shelves.push(passes);
  b.main.append(passes.el);

  // ── developer products: after the button, one page a press ──
  let products: HTMLElement | null = null;
  const open = button({ label: "Developer products", kind: "quiet", size: "s", onPress: () => {
    open.set({ disabled: true });
    const part = productShelf(ctx, look, game.universeId, passes);
    shelves.push(part);
    b.below.prepend(products = part.el);
    void enter(products);
  } });
  b.tools.prepend(open.el);
  b.fit();
  ctx.undo(() => { passes.el.remove(); products?.remove(); open.el.remove(); b.home(); b.fit(); });

  let turn = 0, off = () => {}, at = Date.now();
  const renew = () => { at = Date.now(); const mine = ++turn; void ctx.again(async () => { for (const s of shelves) if (mine === turn) await s.renew(); }); }; // only the newest one goes on asking
  ctx.on(window, "navigation-update-user-currency", () => { renew(); ctx.after(5000, renew); }); // bought with Roblox's own button. Twice: its lists can be behind
  const soon = () => { turn++; off(); off = ctx.near(passes.el, renew); }; // turn++: one that failed before waits for this return too, and would read everything as well
  ctx.back(60_000, soon);
  ctx.url(() => { if (Date.now() - at > 300_000) soon(); }); // back from another tab of the page

  // the lists don't wait for this: only the prices with Plus come later. No answer: no price, not the one from before
  let asks = 0;
  const plus = () => { const mine = ++asks; void ctx.again(async () => {
    let tier: Tier | null = null;
    try { if (mine === asks) tier = await plusTier(ctx, true); }
    finally { if (mine === asks && !ctx.signal.aborted && (tier || look.tier)) { look.tier = tier; for (const s of shelves) s.draw(true); } }
  }); };
  plus(); ctx.watch(["plus.tier", "plus.showFor"], plus);
};

function productShelf(ctx: Ctx, look: Look, universeId: number, passes: Shelf): Shelf {
  let category: Category | null = null, got: { items: readonly StoreItem[]; whole: boolean } | null = null, wrong: unknown = null, asked: Promise<void> | null = null;
  const dates = button({ label: "Show created and updated dates", kind: "quiet", size: "s", onPress: () => { look.dates = !look.dates; dates.set({ label: `${look.dates ? "Hide" : "Show"} created and updated dates` }); part.draw(true); } });
  const passesNeeded = () => [...category?.keys ?? []].some((k) => k.startsWith("pass "));
  /** The category's passes: the ones the list above has, or all of them read once. */
  const inside = () => passes.whole() ? { items: passes.items(), whole: true } : got;
  function needPasses(): void {
    if (inside() || asked || !passesNeeded()) return;
    wrong = null;
    asked = storeItems(ctx, universeId, "pass").then((r) => { got = r; }, (e: unknown) => { wrong = e ?? new Error("No answer"); }).then(() => { asked = null; if (!ctx.signal.aborted) part.fresh(); });
  }
  const part: Shelf = shelf(ctx, look, {
    kind: "product", universeId, what: "developer products", title: "Developer products", heading: true, tools: [dates.el], more: () => category !== null,
    items: (all) => { const c = category; return c ? [...all, ...inside()?.items ?? []].filter((i) => c.keys.has(itemKey(i))).map((i, index) => ({ ...i, index })) : all; },
    chips: shopCategories(ctx, universeId, (c) => { if (c === category) return; category = c; wrong = null; needPasses(); part.fresh(); part.load(); }),
    tail: (n, complete) => { const left = (category?.keys.size ?? 0) - n; return left > 0 && complete && (inside()?.whole || !passesNeeded()) ? ` ${number(left)} more only in the game.` : ""; },
    wrong: () => category && wrong && !inside() ? failed("Couldn't load the passes in here.", wrong, () => { needPasses(); part.draw(); }) : null,
  });
  return part;
}

type Look = { tier: Tier | null; dates: boolean };
type Shelf = {
  readonly el: HTMLElement;
  /** Everything read so far. */
  items(): readonly StoreItem[];
  whole(): boolean;
  /** Reads on when there is more and it is wanted. */
  load(): void;
  /** Reads what is there once more. A lost answer rejects and changes nothing. */
  renew(): Promise<void>;
  /** What it shows was chosen anew. */
  fresh(): void;
  /** `cards`: also the cards that are there, because what they say changed. */
  draw(cards?: boolean): void;
};
type ShelfOptions = {
  kind: StoreItem["kind"]; universeId: number; /** "game passes" */ what: string; title: string; heading?: boolean; tools: readonly HTMLElement[]; chips?: HTMLElement;
  /** Go on to the next page without a press? */
  more(): boolean;
  /** Which of all items this list is about. */
  items(all: readonly StoreItem[]): readonly StoreItem[];
  /** Which of the shown ones we draw ourselves. Only for a list on top of Roblox's cards. */
  own?(shown: readonly StoreItem[], sorted: boolean, all: readonly StoreItem[]): readonly StoreItem[];
  /** The end of the count line. */
  tail?(items: number, complete: boolean): string;
  /** Another failure to show below the list. */
  wrong?(): HTMLElement | null;
};
/** Search, filter, sort, count line and list over one kind of item, read page by page. */
function shelf(ctx: Ctx, look: Look, o: ShelfOptions): Shelf {
  const signedIn = viewer() !== null, isPass = o.kind === "pass";
  let all: StoreItem[] = [], items: readonly StoreItem[] = [], next: string | null = null, pages = 0, busy = false, renewing = false, error: unknown = null, mode: SaleMode = "onSale", sort: StoreSort = "default", term = "";
  const complete = () => pages > 0 && next === null, capped = () => next !== null && pages >= PAGES[o.kind];

  const find = searchField({ label: `Search ${o.what}`, placeholder: `Search ${o.what}`, size: "s", onSearch: (q) => { term = q; draw(); } });
  find.el.classList.add("find");
  const filter = select<SaleMode>({ label: "Sale filter", hideLabel: true, size: "s", value: mode, choices: isPass && signedIn ? [...FILTERS, { value: "owned", label: "Owned" }] : FILTERS, onChange: (v) => { mode = v; draw(); } });
  const order = select<StoreSort>({ label: "Sort", hideLabel: true, size: "s", value: sort, choices: SORTS, onChange: (v) => { sort = v; draw(); } });
  const count = h("p", { class: "count muted", role: "status" }), foot = h("div"), more = button({ label: "Load more", size: "s", onPress: () => void read() }), moreRow = h("div", { class: "more", style: { justifyContent: "center" } }, more.el);
  const tiles = list<StoreItem>({ label: o.title, items: [], key: itemKey, row: (i) => itemTile(ctx, i, look.tier, look.dates), rowHeight: ROW, gap: 12, minWidth: 240, signal: ctx.signal });
  const el = h("section", { "aria-label": o.title, class: o.heading ? "part" : "" }, o.heading ? h("h3", null, o.title) : null, h("div", { class: "bar" }, find.el, filter.el, order.el, o.tools), o.chips, count, tiles.el, foot);

  const clear = () => { mode = "all"; filter.set({ value: mode }); draw(); find.input.focus({ preventScroll: true }); };

  function draw(cards = false): void {
    const by = ctx.get("store.saleFilter") ? mode : "all", shown = sortItems(filterItems(items, by, term), sort), own = o.own?.(shown, sort !== "default", items) ?? shown;
    filter.el.hidden = !ctx.get("store.saleFilter");
    if (cards) tiles.refresh();
    tiles.items(own);
    const n = countItems(items), theirs = shown.length - own.length, matched = o.own && theirs > 0;
    count.hidden = !pages && !busy;
    const words = !pages ? "Loading…" : `${isPass ? "Game passes: " : ""}${[`${number(n.total)} loaded: ${number(n.onSale)} on sale`, `${number(n.offSale)} off sale`, n.discounted ? `${number(n.discounted)} discounted` : "", isPass && signedIn ? `${number(n.owned)} owned` : ""].filter(Boolean).join(", ")}. Showing ${number(shown.length)}${matched ? ` (${number(theirs)} in Roblox's list)` : ""}.${o.tail?.(items.length, complete()) ?? ""}`;
    if (count.textContent !== words) count.textContent = words;
    const none = !shown.length && pages > 0 && (!busy || renewing) && !error // while it is read once more, what is there still counts
      ? items.length ? noMatch(filterItems(items, "all", term).length ? clear : undefined) : complete() ? emptyState({ title: `No ${o.what}`, text: "None found for this game." }) : null
      : null;
    // no grey card on top of Roblox's own: they would go down, and up again
    const below = [none, o.wrong?.(), error ? failed(pages ? "Couldn't load the rest." : `Couldn't load ${o.what}.`, error, () => void read()) : busy && !pages && !o.own ? skeleton("box", { height: ROW }) : capped() ? h("p", { class: "muted" }, `Stopped at ${number(all.length)}. There are more.`) : next !== null ? moreRow : null].filter((x) => !!x);
    if (below.length !== foot.childElementCount || below.some((x, i) => x !== foot.children[i])) foot.replaceChildren(...below); // the pressed button keeps the focus
    more.set({ busy });
  }
  const fresh = () => {
    const had = new Map(items.map((i) => [itemKey(i), i]));
    items = o.items(all).map((i) => { const was = had.get(itemKey(i)); return JSON.stringify(was) === JSON.stringify(i) ? was! : i; }); // the same object: its card is not drawn anew
    draw();
  };

  /** One page, and the next ones while they are wanted. */
  async function read(): Promise<void> {
    if (busy || complete() || capped()) return;
    busy = true; error = null; draw();
    try {
      do {
        const page = await storePage(ctx, o.universeId, o.kind, next);
        if (ctx.signal.aborted) return;
        all = mergeItems(all, page.items); pages++;
        next = page.next && page.next !== next ? page.next : null; // the same mark again would never end
        busy = next !== null && !capped() && o.more();
        fresh();
      } while (busy);
    } catch (e) { if (ctx.signal.aborted) return; busy = false; error = e; draw(); }
  }
  const load = () => { if (o.more()) void read(); };
  /** As many pages as there are, all of them or none. */
  async function renew(): Promise<void> {
    if (busy) throw new Error("Still reading"); // tried again a moment later
    if (!pages) return read();
    busy = renewing = true; more.set({ busy });
    try {
      let now: StoreItem[] = [], n = 0, mark: string | null = null;
      do {
        const page = await storePage(ctx, o.universeId, o.kind, mark, 0);
        now = mergeItems(now, page.items); n++;
        mark = page.next !== mark ? page.next : null;
      } while (mark && n < pages);
      all = now; pages = n; next = mark; error = null;
    } finally { busy = renewing = false; more.set({ busy }); }
    if (!ctx.signal.aborted) { fresh(); load(); }
  }
  ctx.watch(["store.saleFilter"], () => draw());
  void read();
  return { el, items: () => all, whole: complete, load, renew, fresh, draw };
}
