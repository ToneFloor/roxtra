// The inventory and favorites grid, as a window or in the place of Roblox's own list. It joins the files beside it: they read, sort, save and add
// up. It only reads, except for one thing: removing one of your own favorites, after a question.
import { h, type Ctx } from "../../../core";
import { again } from "../../../core/again";
import { date, many, number, robux } from "../../../core/format";
import { count as amount, id, item, rows, text } from "../../../core/lookups";
import { watchKeys } from "../../../core/store";
import { button, iconButton, mask, mount, type Choice, type Dialog } from "../../../ui";
import { badge, collapse, emptyState, failed, noMatch, skeleton, swap } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { iEye, iEyeOff, iTrash } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { dayKey, download } from "../money/csv";
import { read, sorry, statusOf, viewer, whoIs, write, type Life, type Outcome } from "../net";
import { rolimonsValues, type Values } from "../rolimons/client";
import { ARCHIVE, Full, readArchive, setArchived } from "./archive";
import { canUnfavorite, categoriesFor, DEFAULT_CATEGORY, itemLink, requestUrl, unfavoriteUrl, type Category, type Mode, type Order } from "./categories";
import { canView, limiteds, MOST, type Limiteds } from "./limiteds";
import { filterRows, mergeDetails, normaliseFavorites, normaliseInventory, serverOrder, sortRows, toCsv, type Detail, type RawInv, type Row, type SortKey } from "./rows";
import { valueRows, type Valued } from "./values";
import { marks, picture, VALUES_CSS, valuesView, worth } from "./valuesView";

const PAGES = 20; // 2,000 items: more than most people own of one category, and still quick to sort
const KEEP = 60_000; // how old a page may be: long enough for closing and opening again
const WIDE = 160, GAP = 16; // six cards side by side in the window, one on a phone
const tall = (c: Category): number => (c.id ? 254 : 324); // Limiteds have a longer first line, and the marks
const BEST = 12, FEW = 6; // up to six Limiteds are one row of the grid: the best ones would only stand there twice

const CSS = `${VALUES_CSS}
.inv{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}.inv.page{padding-top:12px}.inv:not(.page){min-height:min(70vh,760px);align-content:start}
.bar{display:flex;flex-wrap:wrap;gap:8px 12px}.bar>:last-child{flex:1 1 200px}
.ticks{display:flex;flex-wrap:wrap;gap:0 24px}.says{min-height:16px}.foot{display:flex;flex-wrap:wrap;gap:8px}.head>.k-btn{margin-top:12px}.few .best{display:none}
.at:focus{outline:none}.wait{overflow:hidden}.wait>.k-sk{grid-template-columns:repeat(auto-fill,minmax(${WIDE}px,1fr));gap:${GAP}px}
.card{position:relative}.card>a{display:block;color:inherit;text-decoration:none;border-radius:var(--rx-r2)}.card>a:hover .nm{text-decoration:underline}
.card.off>:not(.act){opacity:.5}.line{overflow:hidden;overflow-wrap:anywhere}.one{height:20px}.limiteds .one{height:40px}.two{height:48px;margin-top:2px}
.by{display:inline-block;max-width:calc(100% - 12px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}
.card .marks{height:44px;margin-top:8px;align-content:flex-start}.lim{position:absolute;top:6px;inset-inline-start:6px}.lim .k-bg{background:var(--rx-surface-2)}
.act{position:absolute;top:6px;inset-inline-end:6px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}`;

/** One category in one order. A change of either starts a new one, and its signal lets go of everything the old one still asks. */
type Loaded = Life & {
  stop: AbortController; cat: Category; order: Order; rows: Row[];
  /** How many Roblox sent, for its order over several pages. */
  sent: number; pages: number; seen: Set<string>;
  /** "": the first page. null: there is no next one. */
  next: string | null; looped: boolean; busy: boolean; error: unknown; refused: boolean;
  /** Items whose price was asked and answered or lost; and those Roblox answered twice: still without a price, they have none. */
  asked: Set<number>; none: Set<number>; retrying: boolean;
  worth: Map<string, Valued>;
  /** "Count all": its list, how far it is, and whether it ended at the most it reads. */
  big: Limiteds | null; counting: number | null; full: boolean; gone: Set<number>;
};

type Raw = ReturnType<typeof rows>[number];
const detail = (o: Raw): Detail => {
  const priceStatus = text(o["priceStatus"]), flags = o["itemRestrictions"];
  return { priceStatus, price: amount(o["price"]) ?? (priceStatus?.toLowerCase() === "free" ? 0 : null), lowestPrice: amount(o["lowestPrice"]), lowestResalePrice: amount(o["lowestResalePrice"]),
    isOffSale: o["isOffSale"] === true, creatorName: text(o["creatorName"]), itemRestrictions: Array.isArray(flags) ? flags.flatMap((f) => text(f) ?? []) : [] };
};
const parsePage = (v: unknown): { items: Raw[]; next: string | null } => {
  const items = rows(v), { nextPageCursor: more } = v as Raw;
  return { items, next: typeof more === "string" && more ? more : null };
};
const ids = (rows: readonly { assetId: number }[]): number[] => [...new Set(rows.map((r) => r.assetId))];
const whole = (l: Loaded): boolean => l.next === null && !l.looped;

let removed = 0; // when a favorite was last removed: pages kept from before that still have it, also for the next panel

/** What to say after a try to remove a favorite. null: it is gone. */
function outcome(o: Outcome<unknown>, name: string): string | null {
  if (o.state === "done" || o.status === 409) return null;
  if (o.state === "unknown") return `Roblox didn't answer. ${name} may be removed already: reload the page before you try again.`;
  return `${{ account: "Another account is logged in now.", unchecked: "Couldn't check who is logged in.", rate: "Roblox is limiting requests, try again later.", challenge: "Roblox wants a security check first.", answer: "Roblox refused this.", cancelled: "Stopped." }[o.why]} Nothing changed.`;
}

/** Opens at once and loads by itself. `first`: the category to begin with. `inline`: below Roblox's title, in place of its list. */
export function openInventory(ctx: Ctx, { uid, mode, title, first }: { uid: number; mode: Mode; title: string; first?: number }, inline = false): Pick<Dialog, "close" | "closed"> {
  const inv = mode === "inventory", canHide = inv && ctx.get("inventory.archive"), withValues = inv && ctx.get("inventory.values"), mine = viewer() === uid;
  const stop = new AbortController(), life: Life = { signal: stop.signal }, cats = new Map(categoriesFor(mode).map((c) => [String(c.id), c])), home = cats.get(String(DEFAULT_CATEGORY[mode]))!, begin = cats.get(String(first)) ?? home, usual: SortKey = inv ? "newest" : "api", size = inline ? "s" : "m";
  let sort: SortKey = usual, words = "";
  const ticked = { limitedOnly: false, showArchived: false };
  let hidden: ReadonlySet<number> = new Set<number>(), unread = false, closedInv = false, news = "", me: number | null = null, removing: number | null = null, over = false;
  let l: Loaded, grid: ReturnType<typeof list<Row>>, shown: Row[] = [], state = "", asking: AbortController | null = null, last: Promise<unknown> = Promise.resolve();
  /** The last answer of Rolimons, for every list of this panel, and the items it was asked about. undefined: still asking. null: it can't be reached, and never answered here. */
  let values: Values | null | undefined, valuedIds: ReadonlySet<number> = new Set<number>();

  // ── what stands there ──
  const sorts = (c: Category): Choice<SortKey>[] => [...(inv ? [] : [{ value: "api" as const, label: "Roblox's order" }]), { value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }, { value: "name", label: "Name: A to Z" },
    { value: "priceAsc", label: "Price: low to high" }, { value: "priceDesc", label: "Price: high to low" }, ...(c.id ? [] : [{ value: "rapDesc" as const, label: "Highest RAP" }]), ...(c.id || !withValues ? [] : [{ value: "valueDesc" as const, label: "Highest value" }])];
  const category = select({ label: "Category", size, value: String(begin.id), onChange: (v) => { news = ""; pick(cats.get(v)!); },
    choices: [...cats].map(([value, { label, group }]) => (group === label ? { value, label } : { value, label, hint: group })) });
  const order = select<SortKey>({ label: "Sort", size, value: sort, choices: sorts(begin), onChange: (v) => { news = ""; sort = v; if (inv && serverOrder(v) !== l.order) start(l.cat); else draw(); } });
  const search = searchField({ label: "Search", size, placeholder: "Search name, creator, ID or serial", onSearch: (v) => { words = v.trim(); draw(); } });
  const tick = (label: string, what: keyof typeof ticked) => checkbox({ label, onChange: (on) => { ticked[what] = on; draw(); } });
  const onlyLimiteds = tick("Limiteds only", "limitedOnly"), alsoHidden = tick("Show hidden items", "showArchived");
  const clear = () => { words = ""; search.set({ value: "" }); ticked.limitedOnly = ticked.showArchived = false; for (const box of [onlyLimiteds, alsoHidden]) box.set({ checked: false }); draw(); search.input.focus(); };

  const view = withValues ? valuesView(life, { best: BEST, mine, usd: String(ctx.get("limiteds.usd")), blank: !inline }) : null, raps = h("p", { class: "num" }), sums = h("div", null, view ? view.el : mine ? mask(raps, "robux") : raps);
  const countAll = button({ label: "Count all", size: "s", onPress: () => count(l) }), head = h("div", { class: "head", hidden: true }, sums, countAll.el);
  const says = h("p", { class: "says small muted", role: "status" }), at = h("div", { class: "at", tabindex: "-1" });
  const more = button({ label: "Load more", size, onPress: () => load(l) }), retry = button({ label: "Try prices again", size, onPress: () => pricesAgain(l) }), unhide = button({ label: "Unhide all", size, onPress: () => unhideAll() });
  const save = button({ label: "Download CSV", size, onPress: () => download(`roxtra-${mode}-${l.cat.label.toLowerCase().match(/[a-z0-9]+/g)!.join("-")}-${dayKey(Date.now())}.csv`, toCsv(shown, hidden)) });
  const el = h("div", { class: `inv${inline ? " page" : ""}`, ...(inline ? { role: "region", "aria-label": title } : {}) }, h("div", { class: "bar" }, category.el, order.el, search.el),
    h("div", { class: "ticks" }, onlyLimiteds.el, canHide && alsoHidden.el), head, says, at, h("div", { class: "foot" }, more.el, retry.el, unhide.el, save.el));
  // what was said about the last thing goes with the next thing the user does
  for (const t of ["click", "input"]) el.addEventListener(t, () => { if (news) say(""); }, true);
  let focus: Element | null = null;
  el.addEventListener("focusin", (e) => { focus = e.target as Element; }); el.addEventListener("focusout", () => { focus = null; });
  const say = (t: string) => { news = t; if (!over) status(); };

  // ── a card ──
  const redraw = new WeakMap<HTMLElement, (r: Row) => void>();
  function card(n: Loaded, r: Row): HTMLElement {
    let now = r;
    const one = h("div", { class: "line one num" }), two = h("div", { class: "line two small muted" }), badges = h("div", { class: "marks" }), lim = h("span", { class: "lim" }, badge("Limited"));
    const act = canHide ? iconButton({ icon: iEyeOff, label: "Hide", size: "s", onPress: () => hide(now) }) : inv ? null : iconButton({ icon: iTrash, label: "Remove from favorites", size: "s", onPress: () => remove(now) });
    const box = h("div", null, h("a", { href: itemLink(n.cat, r.assetId), target: "_blank", rel: "noopener noreferrer", title: r.name }, picture(n, r.assetId), h("span", { class: "nm" }, r.name)), one, two, !n.cat.id && badges), corner = h("span", { class: "act" }, act?.el);
    const fill = (row: Row) => {
      now = row;
      const off = hidden.has(row.assetId), w = values ? n.worth.get(row.key) : undefined;
      box.className = `card${off ? " off" : ""}`;
      one.textContent = [row.price === 0 ? "Free" : row.price !== null ? robux(row.price) : row.offSale ? "Off sale" : n.asked.has(row.assetId) ? "Price unknown" : "", row.rap && `RAP ${robux(row.rap)}`].filter(Boolean).join(" · ");
      const facts = [row.serial !== null && `#${number(row.serial)}${row.stock ? ` of ${number(row.stock)}` : ""}`, row.held && "On hold", row.creator && h("span", { class: "by" }, `By ${row.creator}`), row.at !== null && `${inv ? "Got" : "Made"} ${date(row.at)}`]
        .filter((x): x is string | HTMLSpanElement => !!x);
      two.replaceChildren(...facts.flatMap((f, i) => (i ? [" · ", f] : [f])));
      if (!n.cat.id) badges.replaceChildren(...(w ? [w.source === "value" && worth(w), ...marks(w)].filter((x) => !!x) : []));
      // only when it changes: what is taken out and put back loses the focus, or the press that is on it
      else if (row.limited !== !!lim.parentNode) { if (row.limited) two.after(lim); else lim.remove(); }
      if (canHide) act?.set({ label: off ? "Unhide" : "Hide", icon: off ? iEye : iEyeOff, disabled: unread }); else act?.set({ busy: removing === row.assetId });
      if ((canHide || me !== null) !== !!corner.parentNode) { if (corner.parentNode) corner.remove(); else box.append(corner); }
    };
    fill(r); redraw.set(box, fill);
    return box;
  }

  // ── drawing ──
  /** The list that the totals cover: the counted one, unless the grid has more. */
  const covered = (n: Loaded): { rows: Limiteds["rows"]; complete: boolean; big: boolean } =>
    n.big && !whole(n) && (n.big.complete || n.big.rows.length >= n.rows.length) ? { rows: n.big.rows, complete: n.big.complete, big: true } : { rows: n.rows, complete: whole(n), big: false };
  /** Nothing more to get from "Count all": it reads no further than this. */
  const counted = (n: Loaded): boolean => n.full || n.rows.length >= MOST * 100;
  const unpriced = (n: Loaded): number[] => {
    const left = new Set<number>();
    for (const { assetId, price, offSale } of n.rows) if (!offSale && price === null && n.asked.has(assetId)) left.add(assetId);
    return [...left];
  };
  const why = (e: unknown): string => (statusOf(e) === 400 ? "This person has no such category." : sorry(e, "this list"));
  const atMost = (n: Loaded): boolean => n.next !== null && n.pages >= PAGES;

  function message(n: Loaded): HTMLElement {
    if (state === "loading") return h("div", { class: "wait", style: `height:${tall(n.cat)}px` }, skeleton("box", { count: 4, height: tall(n.cat) }));
    if (state === "private") return emptyState({ title: "Private inventory", text: "Roblox shows these items to their owner only." });
    if (state === "failed") return failed(why(n.error), n.error, () => void load(n));
    if (state === "hidden") return emptyState({ title: "All of these are hidden", text: "Tick \"Show hidden items\" above to see them." });
    if (state === "part") return emptyState({ title: "Nothing here yet", text: "Roblox sent an empty page. Load more to go on." });
    if (state === "empty") return emptyState({ title: "No items in this category", text: closedInv ? "The rest of this inventory is private." : "Pick another category above." });
    return state === "none" ? noMatch(clear) : grid.el;
  }
  function status(): void {
    const n = l, left = unpriced(n), off = n.rows.filter((r) => hidden.has(r.assetId)).length, parts: (string | false)[] = [];
    if (state !== "private") {
      if (state === "loading") parts.push("Loading...");
      if (n.rows.length) parts.push(`${number(shown.length)} of ${number(n.rows.length)} loaded.`, off > 0 && `${number(off)} hidden, on this device only.`,
        n.looped ? "Roblox repeated itself, so some may be missing." : whole(n) ? "That's everything." : atMost(n) ? `This list stops at ${number(PAGES * 100)} items. Sort and search cover only what is loaded.` : "Sort and search cover only what is loaded.",
        !!n.error && why(n.error), left.length > 0 && (left.every((id) => n.none.has(id)) ? `Roblox gives no price for ${many(left.length, "item")}.` : `The price of ${many(left.length, "item")} didn't come.`));
      if (n.counting !== null) parts.push(`Counting all, ${number(n.counting)} so far.`);
      if (closedInv && n.pages) parts.push("The inventory is private, so only its Limiteds are listed.");
      if (unread) parts.push("Couldn't read your hidden items, so all are shown. Reload the page to try again.");
    }
    const t = [news, ...parts].filter(Boolean).join(" ");
    if (says.textContent !== t) says.textContent = t;
  }
  function totals(n: Loaded): void {
    const on = !n.cat.id && n.rows.length > 0 && !n.refused, c = covered(n), known = n.rows.filter((r) => r.rap);
    if (on && view) {
      sums.className = ids(c.rows).length > FEW ? "" : "few";
      view.set({ rows: [...c.rows], complete: c.complete, private: false, at: Date.now() }, values, [
        c.complete ? "" : !c.big ? `This covers the ${number(c.rows.length)} loaded so far. ${counted(n) ? `Counting ends at ${number(MOST * 100)}, so it can't add any. ` : n.big ? `Roblox stopped the count after ${number(n.big.rows.length)}, so it added none. ` : ""}` : n.full ? `Counted the first ${number(c.rows.length)}. ` : `Roblox stopped after ${number(c.rows.length)}, so some are missing. `,
        values && c.rows.some((r) => !valuedIds.has(r.assetId)) ? "Some have no value yet and count with RAP." : ""].join(""));
    } else if (on) raps.textContent = `RAP ${robux(known.reduce((s, r) => s + r.rap!, 0))} over ${many(known.length, "item")}.${whole(n) ? "" : " More isn't loaded yet."}`;
    countAll.el.hidden = !withValues || whole(n) || !!n.big?.complete || counted(n); countAll.set({ busy: n.counting !== null });
    const open = on && (!!view || known.length > 0);
    if (open === !!head.getAttribute("data-on")) return;
    if (open) head.setAttribute("data-on", "1"); else head.removeAttribute("data-on");
    void collapse(head, open);
  }
  function draw(): void {
    if (over) return;
    const n = l, was = focus as HTMLElement | null, had = !!was?.matches(":focus");
    shown = sortRows(filterRows(n.rows, { ...ticked, text: words, archived: hidden }), sort);
    const next = n.refused ? "private" : shown.length ? "grid" : n.rows.length ? (words || ticked.limitedOnly ? "none" : "hidden") : n.error ? "failed" : !n.pages ? "loading" : n.next !== null ? "part" : "empty";
    totals(n);
    if (next !== state) { state = next; void swap(at, message(n)); }
    if (state === "grid") { grid.items(shown); grid.refresh(); }
    status();
    more.el.hidden = state === "private" || state === "failed" || state === "loading" || n.next === null || atMost(n); more.set({ label: n.error ? "Try again" : "Load more", busy: n.busy });
    retry.el.hidden = !unpriced(n).length; retry.set({ busy: n.retrying });
    unhide.el.hidden = !hidden.size; unhide.set({ label: `Unhide all (${number(hidden.size)})` });
    save.set({ disabled: !shown.length });
    if (was && (!was.isConnected || was.closest("[inert],[hidden]"))) { focus = null; at.focus({ preventScroll: true }); } // the card or button they were on went away
    else if (had && !was!.matches(":focus")) was!.focus({ preventScroll: true }); // the list moved its card
  }

  // ── loading ──
  /** Opens a category. Both menus follow, whoever chose it. */
  function pick(c: Category): void {
    const choices = sorts(c);
    if (!choices.some(({ value }) => value === sort)) sort = usual;
    category.set({ value: String(c.id) }); order.set({ choices, value: sort }); start(c);
  }
  function gridOf(n: Loaded): typeof grid {
    const g = list<Row>({ ...(scroller && { scroller }), signal: n.signal, label: title, minWidth: WIDE, gap: GAP, rowHeight: tall(n.cat), items: [], key: ({ key }) => key,
      row: (r) => card(n, r), update: (box, r) => { redraw.get(box)?.(r); } });
    if (!n.cat.id) g.el.className += " limiteds";
    return g;
  }
  function start(cat: Category): void {
    l?.stop.abort(); asking?.abort(); values ??= undefined; // only a real answer goes on to the next list
    const s = new AbortController(), n: Loaded = l = { stop: s, signal: s.signal, cat, order: serverOrder(sort), rows: [], sent: 0, pages: 0, seen: new Set(), next: "", looped: false, busy: false, error: null, refused: false,
      asked: new Set(), none: new Set(), retrying: false, worth: new Map(), big: null, counting: null, full: false, gone: new Set() };
    grid = gridOf(n);
    void load(n);
  }
  async function load(n: Loaded): Promise<void> {
    if (n.busy || n.next === null || atMost(n)) return;
    n.busy = true; n.error = null; draw();
    try {
      await ready;
      if (n.signal.aborted) return;
      if (closedInv && n.cat.id) { pick(home); return; } // chosen before Roblox said that the rest is private
      const cursor = n.next, stale = !inv && Date.now() - removed < 2 * KEEP;
      n.seen.add(cursor);
      const page = await read(n, requestUrl(mode, uid, n.cat, cursor || null, n.order), { parse: parsePage, private: true, maxAge: KEEP, retry: false, fresh: stale });
      if (n.signal.aborted) return;
      const have = new Set(n.rows.map((r) => r.key)), all = inv ? normaliseInventory(page.items as RawInv[], !n.cat.id, n.sent)
        : normaliseFavorites(page.items.map((o) => ({ ...detail(o), id: id(o["id"]), name: text(o["name"]), itemCreatedUtc: text(o["itemCreatedUtc"]) })), n.sent);
      const added = all.filter((r) => !have.has(r.key) && !n.gone.has(r.assetId));
      n.rows = [...n.rows, ...added]; n.sent += page.items.length; n.pages++;
      n.looped = page.next !== null && n.seen.has(page.next); n.next = n.looped ? null : page.next;
      if (!added.length) return;
      for (const r of added) n.asked.delete(r.assetId); // another copy of something asked before: not unknown yet
      if (inv && n.cat.prices) void prices(n, ids(added));
      else if (n.cat.prices) for (const r of added) n.asked.add(r.assetId); // favorites come with their prices
      if (withValues && !n.cat.id) { value(n); ask(n); }
    } catch (e) {
      if (n.signal.aborted) return;
      if (inv && statusOf(e) === 403 && !n.rows.length) n.refused = true; else n.error = e;
    } finally { n.busy = false; if (!n.signal.aborted) draw(); }
  }
  /** What comes is put on the rows as they are then: values and pages may have come meanwhile. `second`: asked before, so what is left out again has none. */
  async function prices(n: Loaded, want: number[], second = false): Promise<void> {
    const got = new Map<number, Detail>();
    await Promise.all(want.map((id) => item(n, `Asset:${id}`).then((o) => {
      if (o) got.set(id, detail(o));
      if (second) n.none.add(id);
    }, () => { n.none.delete(id); })));
    if (n.signal.aborted) return;
    for (const id of want) n.asked.add(id);
    n.rows = mergeDetails(n.rows, got); draw();
  }
  async function pricesAgain(n: Loaded): Promise<void> {
    if (n.retrying) return;
    n.retrying = true; draw();
    await prices(n, unpriced(n), true);
    n.retrying = false; if (!n.signal.aborted) draw();
  }

  // ── what Limiteds are worth ──
  function value(n: Loaded): void {
    const all = valueRows(n.rows, values?.items ?? new Map());
    n.worth = new Map(all.map((v, i) => [n.rows[i]!.key, v])); n.rows = n.rows.map((r, i) => ({ ...r, value: all[i]!.value }));
  }
  /** One question at a time. A newer one takes over from the older one and from its later tries. */
  function ask(n: Loaded): void {
    asking?.abort();
    const mineNow = asking = new AbortController();
    void again(mineNow, "inventory values", async () => {
      await last;
      if (mineNow.signal.aborted) return;
      const want = ids([...n.rows, ...(n.big?.rows ?? [])]), q = rolimonsValues(want); last = q.catch(() => null);
      const v = await q.catch(() => null);
      if (mineNow.signal.aborted) return;
      if (v) { values = v; valuedIds = new Set(want); value(n); draw(); return; }
      if (values === undefined) { values = null; draw(); }
      throw new Error("No values from Rolimons");
    });
  }
  async function count(n: Loaded): Promise<void> {
    if (n.counting !== null) return;
    let pages = 0;
    n.counting = 0; draw();
    try {
      const all = await limiteds(n, uid, { onPage: (c) => { pages++; n.counting = c; if (!n.signal.aborted) draw(); } });
      if (n.signal.aborted) return;
      if (all.private) { news = "Roblox doesn't share the whole list, so it can't be counted."; return; }
      const seen = new Set<number>(); // a repeated page must not count twice
      n.big = { ...all, rows: all.rows.filter((r) => r.userAssetId === null || (!seen.has(r.userAssetId) && !!seen.add(r.userAssetId))) };
      n.full = !all.complete && (pages >= MOST || all.rows.length >= MOST * 100);
      if (covered(n).big) ask(n);
    } catch (e) { if (!n.signal.aborted) news = sorry(e, "the whole list"); } finally { n.counting = null; if (!n.signal.aborted) draw(); }
  }

  // ── hiding, on this device ──
  const readHidden = () => readArchive(uid).then((x) => { hidden = new Set(x); unread = false; }, () => { hidden = new Set(); unread = true; });
  async function setHidden(which: number[], on: boolean): Promise<boolean> {
    try { hidden = new Set(await setArchived(uid, which, on)); unread = false; news = ""; draw(); return true; } catch (e) {
      say(e instanceof Full ? `${e.message}. To hide more, unhide a few others.` : "Couldn't save that on this device, so nothing changed."); return false;
    }
  }
  async function hide(r: Row): Promise<void> {
    const on = !hidden.has(r.assetId);
    if (await setHidden([r.assetId], on) && on) undoable(`${r.name} hidden`, () => void setHidden([r.assetId], false));
  }
  async function unhideAll(): Promise<void> {
    const all = [...hidden];
    if (all.length && await setHidden(all, false)) undoable(`${many(all.length, "item")} unhidden`, () => void setHidden(all, true));
  }

  // ── removing a favorite, on the Roblox account ──
  async function remove(r: Row): Promise<void> {
    if (removing !== null) return;
    removing = r.assetId;
    try {
      const as = me, now = await whoIs(life).catch(() => undefined);
      if (over) return;
      if (now === undefined) { say("Couldn't check who is logged in. Nothing changed."); return; }
      if (as === null || now !== as || !canUnfavorite(ctx.get("inventory.unfavorite"), now, uid, mode)) { say("The account or the setting changed. Nothing was removed, reload the page."); return; }
      if (!await confirm({ title: "Remove from favorites?", body: `${r.name} goes from your favorites on Roblox. You can add it again on its page.`, confirm: "Remove", danger: true, signal: stop.signal }) || over) return;
      draw();
      removed = Date.now(); // now and after it: what is read in between may or may not have it
      const o = await write(life, unfavoriteUrl(uid, r.assetId), { as, method: "DELETE" }).finally(() => { removed = Date.now(); });
      if (over) return;
      const bad = outcome(o, r.name);
      if (!bad) { l.gone.add(r.assetId); l.rows = l.rows.filter((x) => x.assetId !== r.assetId); }
      news = bad ?? `${r.name} removed from your favorites.`;
    } finally { removing = null; draw(); }
  }

  // ── opening and closing ──
  let resolve = () => {}, out = () => {}, deaf = () => {}, close = () => end(), scroller: HTMLElement | null = null;
  const closed = new Promise<void>((r) => { resolve = r; });
  const end = () => { if (over) return; over = true; stop.abort(); l?.stop.abort(); asking?.abort(); deaf(); out(); resolve(); };
  if (inline) {
    // titleButton.ts has marked its button: in a flex row of Roblox's the panel goes below all of it
    const row = !!document.querySelector("#content h1>[data-rx-title=row]"), host = h("div", { id: "rx-inv" });
    mount(host, { signal: stop.signal, css: CSS }).box.append(el);
    const css = ctx.style(`${row ? "#content :has(>h1>[data-rx-title])" : "#content h1:has(>[data-rx-title])"}~:not(#rx-inv,[data-rx-title]){display:none!important}`);
    const away = ctx.place(host, { at: () => { const t = document.querySelector("#content h1"); return row ? t?.parentElement ?? null : t; }, where: "after" });
    out = () => { css(""); void away(); };
  } else {
    const d = openDialog({ title, body: el, size: "xl", css: CSS, signal: ctx.signal, onClose: end });
    scroller = d.body; close = () => d.close();
  }
  const ready = Promise.all([canHide && readHidden(), inv && canView(life, uid).then((v) => {
    if (v !== false) return;
    closedInv = true; category.set({ value: String(home.id), choices: [{ value: String(home.id), label: home.label }], disabled: true });
  })]);
  start(begin);
  if (canHide && !over) deaf = watchKeys([ARCHIVE], async () => { await readHidden(); draw(); }); // hidden or had back in another tab
  /** The buttons for removing come once Roblox names the list's own user. */
  const known = async (): Promise<void> => {
    const user = over ? null : await whoIs(life);
    if (over || !canUnfavorite(true, user, uid, mode)) return;
    me = user; draw();
  };
  if (mode === "favorites" && ctx.get("inventory.unfavorite")) void ctx.again(known);
  ctx.undo(() => close());
  return { close: () => close(), closed };
}
