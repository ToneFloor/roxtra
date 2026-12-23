// Adapted from RoValra (GPL-3.0) src/content/features/catalog/heroUnits.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Roblox's featured collections above the Marketplace's front page, one at a time. Its height is there before Roblox draws the results, so nothing jumps;
// it folds away while something is searched or filtered. Off by default.
import { h, type Feature, type Start } from "../../../core";
import { item, thumb } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { iconButton, mount, type Child } from "../../../ui";
import { badge, card, collapse, shelf, skeleton, swap } from "../../../ui/flow.shared";
import { blockedBy, hiddenList } from "../../discover-chat/public";
import { currentPrice, itemHref, itemKey, parseDetails, remainingText, type ItemRef } from "../../items/public";
import { robux } from "../buy/words";
import { readFacts } from "./facts";
import { HEROES, parseHeroes, type Hero } from "./heroes";

const RESULTS = ".organic-items-wrapper, .catalog-results", FILTER = ".catalog-search-options-top-bar .filter-select";
const CSS = `
:host{display:block;margin:0 0 16px;container-type:inline-size}:host([hidden]){display:none}
.all{position:relative}.stage{height:228px}.stage .k-pane{height:100%}
.hero{position:relative;display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:16px;box-sizing:border-box;height:228px;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}
.hero>.back{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.info{position:relative;box-sizing:border-box;min-width:0;padding:16px;border-radius:var(--rx-r2);background:var(--rx-surface-1);overflow:hidden}
.info>*{margin:0 0 8px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}.info>.k-bg{display:inline-flex}
.items{min-width:0;align-self:center}
.items .k-cd{box-sizing:border-box;width:132px;height:192px;padding:8px}
.pic{display:block;width:116px;height:116px;margin-bottom:8px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:contain}
.items b,.items .small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.turn{position:absolute;left:28px;bottom:24px;display:flex;align-items:center;gap:4px}
@container (width<640px){.hero,.stage{height:392px}.hero{grid-template-columns:minmax(0,1fr);grid-template-rows:152px 192px}.info>*{-webkit-line-clamp:1}.turn{top:124px;bottom:auto}}`;

export const feature: Feature = { on: "catalog.heroUnits", pages: ["catalog"], when: "now" };
export const start: Start = async (ctx) => {
  if (!await ctx.find(RESULTS, 60_000) || !viewer()) return;
  const front = () => !new URLSearchParams(location.search).size && !document.querySelector(`${FILTER}.selected`);
  const host = h("div", { id: "rx-hero" }), root = mount(host, { signal: ctx.signal, css: CSS }), stage = h("div", { class: "stage" }, skeleton("box", { height: 228 })), all = h("div", { class: "all" }, stage);
  root.box.append(all);
  host.hidden = !front();
  const out = ctx.place(host, { at: () => document.querySelector('[data-rx-slot="items/landing"]') ?? document.querySelector(RESULTS), where: "before" }); // above Recently viewed
  let asked = false, none = false;
  const look = () => { const on = front() && !none; void collapse(host, on); if (on && !asked) { asked = true; void ctx.again(load).then(() => { if (none) out(); }); } }; // still nothing after the last try: the place goes too
  /** No answer: folded away until it is asked again. */
  const load = async () => {
    try { none = !(await fill()).length; } catch (e) { none = true; if (!ctx.signal.aborted) await collapse(host, false); throw e; }
    if (ctx.signal.aborted) return;
    await collapse(host, !none && front());
  };

  type Ready = Omit<Hero, "items"> & { cards: readonly Tile[] };
  type Tile = { ref: ItemRef; name: string; price: string };
  const fill = async (): Promise<Ready[]> => {
    const heroes = await read(ctx, HEROES + crypto.randomUUID(), { parse: (j) => parseHeroes(j, document.body.classList.contains("light-theme") ? "light" : "dark"), private: true, retry: false });
    const rules = ctx.get("discover.hide") ? await hiddenList().catch(() => null) : null; // the block list counts here too
    const tile = async (ref: ItemRef): Promise<Tile | null> => {
      const key = itemKey(ref), r = await item(ctx, key as `Asset:${number}`).catch(() => null), d = parseDetails(r), name = d?.name ?? "View item";
      if (r && rules && blockedBy(rules, name, readFacts({ data: [r] }).get(key)?.maker ?? undefined)) return null;
      const price = d && currentPrice(d);
      return { ref, name, price: d?.owned && ctx.get("catalog.ownedMarker") ? "Owned" : price === 0 ? "Free" : price ? robux(price) : d ? "Off sale" : "" };
    };
    const list = (await Promise.all(heroes.map(async (u) => ({ ...u, cards: (await Promise.all(u.items.map(tile))).filter((x) => x !== null) })))).filter((u) => u.cards.length);
    if (list.length && !ctx.signal.aborted) show(list);
    return list;
  };
  const picture = (el: HTMLElement, kind: "assets" | "bundles/thumbnails", id: number, cls: string, size?: string) => { void thumb(ctx, kind, id, size).then((src) => { if (src) el.replaceWith(h("img", { class: cls, alt: "", src })); }, () => {}); return el; };
  const banner = (u: Ready): Child => h("section", { class: "hero", "aria-label": u.title },
    u.picture ? picture(h("span", { class: "back" }), "assets", u.picture, "back", "768x432") : null,
    h("div", { class: "info" }, h("h2", { title: u.title }, u.title), u.until ? badge(`Ends in ${remainingText(u.until - Date.now())}`) : null, u.text ? h("p", { class: "small", title: u.text }, u.text) : null),
    h("div", { class: "items" }, shelf({ label: u.title, items: u.cards.map(({ ref, name, price }) => card({ label: name, href: itemHref(ref, name),
      body: [picture(h("span", { class: "pic" }), ref.type === "Bundle" ? "bundles/thumbnails" : "assets", ref.id, "pic"), h("b", { title: name }, name), h("span", { class: "small muted" }, price)] })) })));
  const show = (list: readonly Ready[]) => {
    let at = 0;
    const count = h("span", { class: "small num", role: "status" });
    const draw = (from: "left" | "right" | "fade") => { count.textContent = `${at + 1} of ${list.length}`; void swap(stage, banner(list[at]!), { from }); };
    const turn = (d: 1 | -1) => iconButton({ icon: d > 0 ? "M10 7l5 5-5 5" : "M14 7l-5 5 5 5", label: d > 0 ? "Next collection" : "Previous collection", size: "s", onPress: () => { at = (at + d + list.length) % list.length; draw(d > 0 ? "right" : "left"); } }).el;
    draw("fade");
    if (list.length > 1) all.append(h("div", { class: "turn" }, turn(-1), count, turn(1)));
  };
  ctx.url(look);
  ctx.each(FILTER, () => look(), { attrs: ["class"] });
  look();
};
