// The right side: your things, the Marketplace and your favorites. A press puts something on; nothing is sent until Save.
import { h, type Ctx } from "../../../../core";
import { button } from "../../../../ui";
import { chip, emptyState, segments, skeleton, swap } from "../../../../ui/flow.shared";
import { openPopover, select } from "../../../../ui/float.shared";
import { searchField, textField, toggle } from "../../../../ui/forms.shared";
import { iFilter } from "../../../../ui/icons";
import { list } from "../../../../ui/list"; // not list.shared: with it the first screen loads what only the layers need
import { failed } from "../../view.shared";
import type { Editor, Screen } from "./app";
import type { Move } from "./engine";
import { cardEl, cardPicture, mark, priceLine, worn } from "./cards";
import { baseFilter, FAVORITES, filtersOn, idle, INVENTORY, listOf, nextFilled, shopMenu, SORTS, type Card, type Category, type Filter, type Source, type Sub, type Tool } from "./lists";
import { part } from "./life";
import { catalogLink, openTab } from "./worn";

const TOOLS: Readonly<Record<Tool, () => Promise<{ screen: Screen }>>> = {
  device: () => import("./tools/device"), looks: () => import("./tools/looks"), others: () => import("./tools/others"), colors: () => import("./tools/colors"), scale: () => import("./tools/scale"), head: () => import("./tools/head"), emotes: () => import("./tools/emotes"),
};
/** Where the lists were, so coming back from a tool lands in the same place. */
export type Spot = { src: Source; cat: number; sub: number; filter: Filter };
/** `others`: start at "View others" (a link with ?avatarHistory). */
export function firstSpot(others = false): Spot {
  const at = (c: Category) => c.subs.findIndex((s) => s.tool === "others"), cat = others ? INVENTORY.findIndex((c) => at(c) >= 0) : 0;
  return { src: "Inventory", cat, sub: others ? at(INVENTORY[cat]!) : 0, filter: baseFilter("Inventory") };
}

/** A row of chips. null: not known yet. The same list again only moves the mark, so a pressed chip keeps the focus. */
function row(box: HTMLElement, pick: (i: number) => void): (list: readonly { name: string }[] | null, now?: number) => void {
  let of: readonly { name: string }[] | null | undefined, chips: ReturnType<typeof chip>[] = [];
  return (list, now) => {
    if (list !== of) { of = list; chips = (list ?? []).map((x, i) => chip({ label: x.name, pressed: i === now, onPress: () => pick(i) })); box.replaceChildren(...(list ? chips.map((c) => c.el) : [skeleton("box", { width: 280, height: 32 })])); }
    chips.forEach((c, i) => c.set({ pressed: i === now }));
  };
}

export function browse(e: Editor, ctx: Ctx, at: Spot): HTMLElement {
  const cats = h("div", { class: "cats", role: "toolbar", "aria-label": "Categories" }), subs = h("div", { class: "cats", role: "toolbar", "aria-label": "Kinds" }), scroll = h("div", { class: "scroll" }), box = h("div");
  scroll.append(box);
  let shop: readonly Category[] | null = null, shown = part(ctx), wait = () => {};
  const loaded = new Promise<void>((go) => { if (e.store.ready) go(); else e.store.on(() => go(), ctx.signal); });
  const drawCats = row(cats, (i) => { at.cat = i; at.sub = 0; draw(); }), drawSubs = row(subs, (i) => { at.sub = i; draw(); });
  const menu = (): readonly Category[] | null => at.src === "Inventory" ? INVENTORY : at.src === "Favorites" ? FAVORITES : shop;
  const source = segments<Source>({ label: "Where from", value: at.src, choices: (["Inventory", "Marketplace", "Favorites"] as const).map((value) => ({ value, label: value })), onChange: (v) => { at.src = v; /* past the looks, which cost a request each */ at.cat = v === "Marketplace" ? 1 : 0; at.sub = 0; at.filter = { ...baseFilter(v), q: "" }; find.set({ value: "" }); draw(); } });
  const find = searchField({ label: "Search", placeholder: "Search", value: at.filter.q, onSearch: (q) => { if (q === at.filter.q) return; at.filter = { ...at.filter, q }; show(); } });
  const filter = button({ label: "Filter", icon: iFilter, onPress: () => openFilters() }), finder = h("div", { class: "grow" }, find.el, filter.el);

  function openFilters(): void {
    const f = at.filter, no = idle(menu()?.[at.cat]?.subs[at.sub]), num = (v: string) => { const n = Number(v); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null; };
    const use = (p: Partial<Filter>, ms = 0) => { at.filter = { ...at.filter, ...p }; wait(); wait = ctx.after(ms, show); }; // typing: a list costs requests
    const price = (label: string, key: "min" | "max") => textField({ label, type: "number", value: f[key] === null ? "" : String(f[key]), onInput: (v) => use({ [key]: num(v) }, 300) });
    const off = toggle({ label: "Show items that are off sale", checked: f.offSale, onChange: (v) => use({ offSale: v }) }), limited = toggle({ label: "Limiteds only", checked: f.limited, onChange: (v) => use({ limited: v }) });
    const sort = at.src === "Marketplace" && !no.includes("sort") ? select({ label: "Sort", hideLabel: true, value: String(f.sort), choices: SORTS.map((s) => ({ value: String(s.v), label: s.label })), onChange: (v) => use({ sort: Number(v) }) }) : null;
    const creator = textField({ label: "Creator", placeholder: "Name of a player or community", value: f.creator, onInput: (v) => use({ creator: v.trim() }, 300) }), min = price("Lowest price", "min"), max = price("Highest price", "max");
    const clear = button({ label: "Clear filters", kind: "quiet", onPress: () => {
      const base = baseFilter(at.src);
      use({ ...base, q: at.filter.q }); off.set({ checked: base.offSale }); limited.set({ checked: base.limited }); sort?.set({ value: String(base.sort) });
      for (const t of [creator, min, max]) t.set({ value: "" });
    } });
    openPopover(filter.el, { label: "Filters", side: "down", body: h("div", { class: "form", style: { width: "280px" } }, no.includes("offSale") ? null : off.el, limited.el, sort?.el ?? null, no.includes("creator") ? null : creator.el, h("div", { class: "fields" }, min.el, max.el), h("div", { class: "actions" }, clear.el)) });
  }
  function draw(): void {
    const m = menu();
    if (!m) {
      drawCats(null); drawSubs(null); subs.hidden = false; void swap(box, skeleton("box", { height: 240 }), { from: "fade" });
      shown.end(); shown = part(ctx); // another source ends this lookup, so its late answer changes nothing there
      const life = shown.ctx;
      shopMenu(life).then((c) => { shop = c; if (!life.signal.aborted) draw(); }, (x: unknown) => { if (!life.signal.aborted) { drawCats([]); drawSubs([]); box.replaceChildren(failed("Couldn't load the Marketplace.", x, draw)); } });
      return;
    }
    at.cat = Math.min(at.cat, m.length - 1);
    const c = m[at.cat]!;
    at.sub = Math.min(at.sub, c.subs.length - 1);
    drawCats(m, at.cat);
    subs.hidden = c.subs.length < 2;
    drawSubs(c.subs, at.sub);
    const move = ({ Walk: "walk", Run: "run", Fall: "fall", Jump: "jump", Swim: "swim", Climb: "climb" } as Record<string, Move>)[c.subs[at.sub]!.name];
    if (c.name === "Animations") e.stage.act({ move: move ?? "idle" }, e.store.look.type);
    show();
  }
  function show(): void {
    const m = menu();
    if (!m) return; // the search is kept: it counts as soon as the Marketplace's menu is there
    wait(); shown.end(); shown = part(ctx);
    const c = m[at.cat]!, sub = c.subs[at.sub]!, life = shown.ctx, base = baseFilter(at.src), f: Filter = { ...at.filter, ...Object.fromEntries(idle(sub).map((k) => [k, base[k]])) }, on = filtersOn(f, at.src), { min, max } = f;
    filter.set({ label: on ? `Filter (${on})` : "Filter", pressed: on > 0 });
    finder.hidden = !!sub.tool;
    scroll.scrollTop = 0;
    if (sub.tool) {
      const out = h("div", null, skeleton("box", { height: 240 }));
      void swap(box, out, { from: "fade" });
      // a tool shows or changes what is worn: before that is here it could only make something up
      const go = () => Promise.all([TOOLS[sub.tool!](), loaded]).then(([m]) => { if (!life.signal.aborted) out.replaceChildren(m.screen(e, life)); }, (x: unknown) => { if (!life.signal.aborted) out.replaceChildren(failed("Couldn't load this.", x, () => void go())); });
      void go();
      return;
    }
    void swap(box, items(e, life, scroll, listOf(e.me, at.src, c, sub, min !== null && max !== null && min > max ? { ...f, min: max, max: min } : f), sub, () => show(), at.src), { from: "fade" });
  }
  ctx.undo(() => shown.end());
  const el = h("div", { class: "page" }, h("div", { class: "head" }, source.el, finder), cats, subs, scroll);
  draw();
  return el;
}

function items(e: Editor, ctx: Ctx, scroller: HTMLElement, next: ReturnType<typeof listOf>, sub: Sub, again: () => void, src: Source): HTMLElement {
  const lazy = (p: Promise<unknown>) => void p.catch((x: unknown) => e.oops("Couldn't open this.", x));
  const own = src === "Inventory" && sub.name === "Creations", foot = h("div", { role: "status" }), all: Card[] = [];
  const grid = list<Card>({ label: sub.name, items: [], key: (c) => c.key, rowHeight: 162, minWidth: 116, gap: 12, scroller, signal: ctx.signal, row: (c) => cardEl(e, {
    name: c.name, line: priceLine(c) || (c.limited ? "Limited" : ""), on: worn(e, c), pic: cardPicture(ctx, c), key: c.key,
    press: () => import("./add").then((m) => m.wearCard(e, c)).then(() => { if (c.offSale && c.price === null && src !== "Inventory") e.say(`${c.name} is off sale. Save only works for things you own.`); }),
    menu: () => [
      ...(c.kind === "Asset" ? [] : [{ label: "What is in it", onPress: () => lazy(import("./tools/contents").then((m) => m.contents(e, c))) }]),
      ...(c.kind !== "Outfit" ? [{ label: "Item page", onPress: () => openTab(catalogLink(c.id, c.kind)) }] : []),
      ...(own ? [
        { label: "Rename", onPress: () => lazy(import("./tools/outfits").then((m) => m.rename(e, Number(c.id), c.name, again))) },
        { label: "Replace with this avatar", onPress: () => lazy(import("./tools/outfits").then((m) => m.replace(e, Number(c.id), again))) },
        "line" as const, { label: "Delete", danger: true, onPress: () => lazy(import("./tools/outfits").then((m) => m.remove(e, Number(c.id), again))) }] : []),
    ],
  }) });
  let token: string | null = "", busy = false;
  const more = async (): Promise<void> => {
    if (busy || token === null) return;
    busy = true;
    if (!all.length) foot.replaceChildren(skeleton("box", { height: 240 })); else foot.replaceChildren(skeleton("text", { count: 1 }));
    try {
      const p = await nextFilled(ctx, next, token);
      if (ctx.signal.aborted) return;
      token = p.next && p.next !== token ? p.next : null;
      const have = new Set(all.map((c) => c.key));
      all.push(...p.cards.filter((c) => !have.has(c.key)));
      grid.items([...all]);
      foot.replaceChildren(...(all.length ? [] : [emptyState({ title: "Nothing here", text: token ? "Nothing on these pages. There is more to look through." : "Try another category or search." })]), ...(token !== null && !p.cards.length ? [button({ label: "Look further", onPress: () => void more() }).el] : []));
      busy = false;
      if (token !== null && p.cards.length) check();
    } catch (x) { busy = false; if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load this list.", x, () => void more())); }
  };
  const end = h("div", { style: { height: "1px" } }), io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) void more(); }, { root: scroller, rootMargin: "600px" });
  const check = () => { io.unobserve(end); io.observe(end); };
  ctx.undo(() => io.disconnect());
  check();
  e.store.on(() => { for (const el of grid.el.querySelectorAll<HTMLElement>("[data-key]")) { const c = all.find((x) => x.key === el.dataset["key"]); if (c) mark(el, worn(e, c)); } }, ctx.signal);
  return h("div", { class: "form", style: { maxWidth: "none" } }, own ? h("div", { class: "actions" }, button({ label: "Save as outfit", onPress: () => import("./tools/outfits").then((m) => m.create(e, again)) }).el) : null, grid.el, foot, end);
}
