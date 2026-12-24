// The outfit gallery of a player: a grid, and one opened outfit. Nothing is asked for before it is on screen or pressed.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { send } from "../../../core/messages";
import { button, mount } from "../../../ui";
import { emptyState, noMatch, skeleton, swap } from "../../../ui/flow.shared";
import { searchField } from "../../../ui/forms.shared";
import { iLeft } from "../../../ui/icons";
import { confirm } from "../../../ui/window.shared";
import { getOutfit, outfitPage } from "../api/avatar.shared";
import { isBodyPart } from "../look/cost";
import type { Outfit, OutfitRef } from "../look/read";
import { lookToV2 } from "../look/groups";
import { assetIdList, diffAssets, filterOutfits, itemLinksText, openAllUrls, scaleLabel } from "../look/text";
import type { Look, WAsset } from "../look/types";
import { openItems } from "../messages";
import { loadViewer, type OutfitsOpts } from "../public";
import { plainNote, asAvatar3dError, renderBody } from "../viewer/model.shared";
import { colorDots, copyButton, CUBE, costBox, failed, itemGroups, itemTile, picture, VIEW_CSS } from "../view.shared";
import { worn } from "./reads";

const CSS = `${VIEW_CSS}
.bar{display:flex;flex-wrap:wrap;gap:var(--rx-s3);align-items:center;margin-bottom:var(--rx-s4)}.bar>:first-child{flex:1 1 220px;max-width:360px}
.grid.few{grid-template-columns:repeat(3,minmax(0,1fr))}
.meta{display:block;min-height:20px}
.more{display:flex;justify-content:center;margin-top:var(--rx-s4)}
.head{display:flex;flex-wrap:wrap;gap:var(--rx-s5);margin-top:var(--rx-s3)}.shot{position:relative;width:224px;height:224px;flex:none}.shot .pic{height:100%}.info{flex:1 1 260px}`;
const COMPACT = 6;
const real = (l: readonly WAsset[]) => l.filter((a) => !isBodyPart(a));

/** The top of an opened look: picture, 3D on a press, cost, colours. */
function header(ctx: Ctx, l: Look, o: { pic: HTMLElement; title: string | null; prices: boolean; groups: ReturnType<typeof itemGroups>; tools?: (HTMLElement | null)[] }): HTMLElement {
  const shot = h("div", { class: "shot" }, o.pic);
  const turn = button({ label: "Show in 3D", icon: CUBE, size: "s", onPress: () => {
    turn.set({ busy: true }); note.textContent = "";
    const box = h("div", { style: { position: "absolute", inset: "0" } });
    shot.append(box);
    // the one viewer of the page, loaded now: importing it here would pack a second copy into this file
    loadViewer().then((api) => ctx.signal.aborted ? undefined : api.mountViewer(ctx, box, renderBody(lookToV2(l))).ready).then(() => { o.pic.style.visibility = "hidden"; turn.el.remove(); }, (e: unknown) => {
      box.remove(); turn.set({ busy: false });
      const err = asAvatar3dError(e); note.textContent = plainNote(err.kind, err.retryAfter);
    });
  } }), note = h("span", { class: "small muted", role: "status" });
  return h("div", { class: "head" }, shot, h("div", { class: "info stack" },
    o.title ? h("h2", null, o.title) : null,
    h("div", { class: "row" }, h("span", null, [l.type, many(real(l.assets).length, "item")].filter(Boolean).join(" · ")), l.colors ? colorDots(l.colors) : null),
    l.scales ? h("div", { class: "small muted" }, scaleLabel(l.scales)) : null,
    costBox(ctx, l.assets, { prices: o.prices, onPrices: o.groups.price }),
    h("div", { class: "row" }, turn.el, ...(o.tools ?? [])), note));
}
export function look(ctx: Ctx, host: HTMLElement, l: Look, o: { prices(): boolean }): void {
  const root = mount(host, { signal: ctx.signal, css: CSS }), groups = itemGroups(ctx, l.assets), first = real(l.assets)[0];
  const pic = first ? picture(ctx, "assets", first.id, "420x420") : h("span", { class: "pic" });
  root.box.append(header(ctx, l, { pic, title: null, prices: o.prices(), groups }), groups.el);
}

export function panel(ctx: Ctx, host: HTMLElement, o: OutfitsOpts): { open(outfitId: number): void } {
  const root = mount(host, { signal: ctx.signal, css: CSS }), view = h("div");
  root.box.append(view);
  let list: OutfitRef[] = [], next = "", loaded = false, one = false /* an outfit is open: the list waits behind "All outfits" */, query = "", places: [Element, number][] = [], open = new AbortController(), inside: AbortController | null = null;
  const known = new Map<number, Outfit>(), items = () => new Map([...known].map(([id, x]) => [id, x.look.assets]));
  const label = () => o.onLabel?.(list.length ? `Outfits (${list.length}${next ? "+" : ""})` : "Outfits");

  // ── the grid ──
  const grid = h("div", { class: o.compact ? "grid few" : "grid wide" }), more = h("div", { class: "more" }), hint = h("span", { class: "small muted", role: "status" });
  const lookInside = button({ label: "Search inside outfits", size: "s", onPress: () => { void searchInside(); } });
  const find = searchField({ label: "Search outfits", size: "s", placeholder: "Name or item", onSearch: (q) => { query = q; draw(); } });
  const all = h("div", null, o.compact ? null : h("div", { class: "bar" }, find.el, lookInside.el, hint), grid, more);
  const cards = new Map<number, HTMLElement>();
  function cardOf(x: OutfitRef): HTMLElement {
    let c = cards.get(x.id);
    if (!c) {
      const body = [picture(ctx, "users/outfits", x.id, "150x150", "", o.compact), h("span", { class: "name" }, x.name), o.compact ? null : h("span", { class: "small muted meta" })];
      if (o.compact) c = h("a", { class: "tile", title: x.name, href: `/users/${o.userId}/profile#rx-outfit-${x.id}` }, body);
      else { c = h("button", { type: "button", class: "tile", title: x.name, "data-id": x.id }, body); c.addEventListener("click", () => show(x.id, x.name)); }
      cards.set(x.id, c);
    }
    return c;
  }
  function draw(): void {
    const shown = o.compact ? list.slice(0, COMPACT) : filterOutfits(list, query, items());
    grid.replaceChildren(...shown.map(cardOf));
    for (const [id, x] of known) { const m = cards.get(id)?.querySelector(".meta"); if (m) m.textContent = many(real(x.look.assets).length, "item"); } // once it was opened
    if (o.compact) { more.replaceChildren(...(list.length > COMPACT || next ? [h("a", { href: `/users/${o.userId}/profile#rx-outfits` }, "All outfits")] : [])); return; }
    if (query.trim() && !shown.length) grid.replaceChildren(h("div", { style: { gridColumn: "1 / -1" } }, noMatch()));
    if (!inside) hint.textContent = query.trim() ? `${shown.length} of ${next ? `the ${list.length} loaded` : list.length}` : next ? `${list.length} loaded` : many(list.length, "outfit");
    more.replaceChildren(...(next ? [moreButton.el] : []));
  }
  const loadMore = (): Promise<void> => { moreButton.set({ busy: true }); return page().finally(() => moreButton.set({ busy: false })); };
  const moreButton = button({ label: "Load more", onPress: loadMore });
  async function page(): Promise<void> {
    const at = next;
    try {
      const p = await outfitPage(ctx, o.userId, at);
      list = [...list, ...p.data.filter((x) => !list.some((y) => y.id === x.id))]; next = p.next === at ? "" : p.next;
    } catch (e) {
      if (ctx.signal.aborted) return;
      if (loaded) more.replaceChildren(failed("Couldn't load the next outfits.", e, () => { draw(); void loadMore(); }));
      else if (!one) view.replaceChildren(failed("Couldn't load outfits.", e, start));
      return;
    }
    const first = !loaded;
    loaded = true; label(); draw();
    if (first && !one) void swap(view, whole(), { from: "fade" });
  }
  const whole = () => list.length ? all : emptyState({ title: "No public outfits" });
  function start(): void { view.replaceChildren(skeleton("box", { height: o.compact ? 120 : 280 })); void page(); }
  async function searchInside(): Promise<void> {
    if (inside) { inside.abort(); return; }
    const todo = list.filter((x) => !known.has(x.id));
    if (todo.length > 10 && !await confirm({ title: "Search inside outfits?", body: `ROXTRA opens ${todo.length} outfits, one by one. This can take a while. You can stop at any time.`, confirm: "Start" })) return;
    const mine = inside = new AbortController(), signal = AbortSignal.any([ctx.signal, mine.signal]);
    lookInside.set({ label: "Stop" });
    let missed = 0;
    for (const [i, x] of todo.entries()) {
      if (signal.aborted) break;
      hint.textContent = `${i + 1} of ${todo.length}`;
      try { known.set(x.id, await getOutfit({ signal }, x.id)); } catch (e) { missed++; if ((e as { status?: number }).status === 429) break; }
    }
    inside = null;
    if (ctx.signal.aborted) return;
    lookInside.set({ label: "Search inside outfits" }); draw();
    if (missed && !mine.signal.aborted) hint.textContent = `Not all outfits could be opened. ${known.size} of ${list.length} are searched.`;
  }

  // ── one outfit ──
  /** Where everything around the list is scrolled to: the page, or the body of a window. */
  const scrolled = () => { const out: [Element, number][] = []; for (let e: Element | null = view; e; e = e.parentElement ?? ((e.getRootNode() as Partial<ShadowRoot>).host ?? null)) out.push([e, e.scrollTop]); return out; };
  const back = () => button({ label: "All outfits", icon: iLeft, kind: "quiet", size: "s", onPress: () => {
    open.abort(); one = false;
    if (!loaded) { start(); return; }
    draw();
    void swap(view, whole(), { from: "left" }); for (const [e, top] of places) e.scrollTop = top;
  } }).el;
  function show(id: number, name = ""): void {
    open.abort(); if (!one) places = scrolled(); one = true;
    const mine = open = new AbortController(), life: Ctx = Object.create(ctx, { signal: { value: AbortSignal.any([ctx.signal, mine.signal]) } }) as Ctx;
    const box = h("div", null, skeleton("box", { height: 224 }));
    void swap(view, h("div", null, back(), box), { from: "right" });
    const load = () => getOutfit(life, id).then((x) => { known.set(id, x); void swap(box, opened(life, x), { from: "fade" }); },
      (e: unknown) => { if (!life.signal.aborted) box.replaceChildren(failed(`Couldn't load ${name ? `"${name}"` : "this outfit"}.`, e, () => { box.replaceChildren(skeleton("box", { height: 224 })); void load(); })); });
    void load();
  }
  function opened(life: Ctx, x: Outfit): HTMLElement {
    const l = x.look, groups = itemGroups(life, l.assets), urls = openAllUrls(l.assets), compared = h("div");
    const openAll = button({ label: `Open ${many(urls.length, "item")}`, kind: "quiet", size: "s", disabled: !urls.length, onPress: async () => {
      if (urls.length > 8 && !await confirm({ title: `Open ${urls.length} item pages?`, body: "Each one opens in a new tab.", confirm: "Open them" })) return;
      openAll.set({ busy: true });
      try { await send(openItems, urls); } catch (e) { compared.replaceChildren(h("p", { class: "err", role: "alert" }, (e as Error).message)); } finally { openAll.set({ busy: false }); }
    } });
    const compare = button({ label: "Compare with now", kind: "quiet", size: "s", onPress: () => {
      compare.set({ busy: true });
      worn(life, o.userId, true).then((now) => {
        const d = diffAssets(real(l.assets), real(now.assets)), part = (title: string, a: WAsset[]) => a.length ? h("section", { class: "group" }, h("h3", null, `${title} (${a.length})`), h("div", { class: "grid" }, a.map((y) => itemTile(life, y)))) : null;
        void swap(compared, h("div", null, h("p", null, d.onlyOutfit.length + d.onlyWorn.length ? `${many(d.shared, "item")} in common` : "The same as what they wear now."), part("Only in this outfit", d.onlyOutfit), part("Only worn now", d.onlyWorn)));
      }, (e: unknown) => { if (!life.signal.aborted) compared.replaceChildren(h("p", { class: "err", role: "alert" }, "Couldn't load what they wear now.")); void e; }).finally(() => compare.set({ busy: false }));
    } });
    const copy = o.onCopy ? button({ label: "Copy outfit", kind: "primary", size: "s", onPress: () => o.onCopy?.(x.id) }).el : null;
    return h("div", null, header(life, l, { pic: picture(life, "users/outfits", x.id, "420x420", x.name), title: x.name, prices: o.prices(), groups,
      tools: [copy, compare.el, openAll.el, copyButton("Copy list", () => itemLinksText(l.assets)), copyButton("Copy IDs", () => assetIdList(l.assets))] }), compared, groups.el);
  }
  start();
  return { open: (id) => show(id, list.find((x) => x.id === id)?.name) };
}
