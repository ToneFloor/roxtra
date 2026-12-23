// Roblox's featured collections above the results of the Marketplace's front page, one at a time.
import { h, type Feature, type Start } from "../../../core";
import { passes } from "../../../core/again";
import { robux } from "../../../core/format";
import { item, thumb } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { iconButton, mount } from "../../../ui";
import { badge, card, collapse, shelf, skeleton, swap } from "../../../ui/flow.shared";
import { blockedBy, hiddenList } from "../../discover-chat/public";
import { currentPrice, itemHref, itemKey, parseDetails, remainingText, type ItemRef } from "../../items/public";
import { readFacts } from "./facts";
import { HEROES, parseHeroes, type Hero } from "./heroes";

const RESULTS = ".organic-items-wrapper,.catalog-results", RECENT = '[data-rx-slot="items/landing"]', FILTER = ".catalog-search-options-top-bar .filter-select";
/** Roblox's id of "All". It adds it, and the usual sales type, to the plain address by itself, about a second after the page loads. */
const ALL = "tZsUsd2BqGViQrJ9Vs3Wah";
// One known height per width, so nothing below ever moves: a card is 176 px, and above it on a phone stand the words
const CSS = `:host{display:block;padding:0 0 16px}:host([hidden]){display:none}
.stage{position:relative;height:228px;border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}.view,.view>.k-pane,.hero{position:relative;height:100%}
.hero{box-sizing:border-box;display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;padding:16px}.back{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.words{position:relative;box-sizing:border-box;height:196px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:12px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-1);overflow:hidden}
.words h2,.words p,.one p{margin:0}.words h2,.words p{flex:none;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}.words p{-webkit-line-clamp:4}.many .words p{-webkit-line-clamp:2}
.items{position:relative;min-width:0;align-self:center}.items article{box-sizing:border-box;width:128px;height:176px;padding:8px}.one{display:grid;gap:4px}.one p{height:20px;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pic{height:108px;border-radius:var(--rx-r2);background:var(--rx-surface-2);overflow:hidden}.pic>img{display:block;width:100%;height:100%;object-fit:contain}
.nav{position:absolute;left:24px;top:168px;display:flex;align-items:center;gap:8px}
@media (max-width:700px){.stage{height:392px}.hero{grid-template-columns:minmax(0,1fr);grid-template-rows:168px 176px}.words{height:168px}.nav{top:140px}}`;

type Shown = Omit<Hero, "items"> & { items: { ref: ItemRef; name: string; line: string }[] };

export const feature: Feature = { on: "catalog.heroUnits", pages: ["catalog"], when: "now" };
export const start: Start = async (ctx) => {
  let own = location.search ? ALL : ""; // empty: the plain address. The id Roblox adds to that is "All", also if it is another one by then
  for (const press of ["pointerdown", "keydown"] as const) ctx.on(document, press, () => { own ||= ALL; }, { capture: true, passive: true }); // after a press the address can hold the category the user picked
  if (!await ctx.find(RESULTS, 60_000) || !viewer()) return;
  const host = h("div", { id: "rx-hero" }), view = h("div", { class: "view" }, skeleton("box", { height: 392 })), stage = h("div", { class: "stage" }, view);
  mount(host, { css: CSS, signal: ctx.signal }).box.append(stage);
  /** Any search or filter: then the user wants results. */
  const searching = () => {
    const q = new URLSearchParams(location.search);
    own ||= q.get("taxonomy") ?? "";
    for (const id of [ALL, own]) q.delete("taxonomy", id);
    q.delete("salesTypeFilter", "1");
    return q.size > 0 || !!document.querySelector(`${FILTER}.selected`);
  };
  let wanted = true /* false: nothing to show, or no answer yet */, open = !searching(), asked = false, moved: Promise<unknown> = Promise.resolve(), out: (() => Promise<unknown>) | null = null /* null: not in the page */;
  const put = () => { host.hidden = !open; out = ctx.place(host, { at: () => document.querySelector(RECENT) ?? document.querySelector(RESULTS), where: "before" }); };
  const fold = () => {
    const next = wanted && !searching();
    if (next !== open) { open = next; moved = collapse(host, open); }
    if (open && !asked) { asked = true; void load(); }
  };

  async function collect(): Promise<Shown[]> {
    const theme = document.body.classList.contains("light-theme") ? "light" : "dark";
    const all = await read(ctx, HEROES + crypto.randomUUID(), { parse: (x) => parseHeroes(x, theme), private: true, retry: false });
    const refs = [...new Map(all.flatMap((u) => u.items).map((r) => [itemKey(r), r])).values()];
    // lost details are no "View item": without names and makers the block list can't work either. load() asks for all of it again
    const [rows, rules] = await Promise.all([Promise.all(refs.map((r) => item(ctx, `${r.type}:${r.id}`).catch((e: unknown) => { if (passes(e)) throw e; return null; }))), ctx.get("discover.hide") ? hiddenList().catch(() => null) : null]);
    const makers = readFacts({ data: rows.filter((r) => r) }), ticks = ctx.get("catalog.ownedMarker");
    const known = new Map(refs.flatMap((ref, i) => {
      const d = parseDetails(rows[i]), name = d?.name?.trim() || (typeof rows[i]?.["name"] === "string" ? rows[i]["name"].trim() : ""), price = d && currentPrice(d);
      if (rules && blockedBy(rules, name, makers.get(itemKey(ref))?.maker)) return [];
      return [[itemKey(ref), { ref, name, line: !d ? "" : d.owned && ticks ? "Owned" : price === null ? "Off sale" : price ? robux(price) : "Free" }] as const];
    }));
    return all.map((u) => ({ ...u, items: u.items.flatMap((r) => known.get(itemKey(r)) ?? []) })).filter((u) => u.items.length);
  }
  async function load() {
    let there = false, lost = 0;
    const close = () => { wanted = false; fold(); };
    await ctx.again(async () => {
      let all: Shown[];
      try { all = await collect(); } catch (e) { if (++lost > 1 && !ctx.signal.aborted) close(); throw e; } // one lost answer: the results don't jump up and down for it
      if (ctx.signal.aborted) return;
      there = wanted = all.length > 0;
      if (there) { draw(all); if (!out) { open = false; put(); } } // it was given up and taken away: an answer that comes after all puts it back
      fold();
    });
    if (there || ctx.signal.aborted) return;
    close(); // a clear no comes here at once
    await moved;
    if (!wanted) { void out?.(); out = null; }
  }

  const pictureIn = (box: HTMLElement, cls: string, url: Promise<string | null>) => void url.then((src) => { if (src) box.prepend(h("img", { class: cls, src, alt: "" })); }, () => {});
  function banner(u: Shown): HTMLElement {
    const el = h("section", { class: "hero" },
      h("div", { class: "words" }, h("h2", null, u.title), u.until ? badge(`Ends in ${remainingText(u.until - Date.now())}`) : null, u.text && h("p", { class: "muted" }, u.text)),
      h("div", { class: "items" }, shelf({ label: u.title, items: u.items.map(({ ref, name, line }) => {
        const pic = h("div", { class: "pic" }), said = name || "View item";
        pictureIn(pic, "", thumb(ctx, ref.type === "Bundle" ? "bundles/thumbnails" : "assets", ref.id));
        return card({ label: said, href: itemHref(ref, name), body: h("div", { class: "one" }, pic, h("p", { title: said }, said), h("p", { class: "small muted num" }, line)) });
      }) })));
    if (u.picture) pictureIn(el, "back", thumb(ctx, "assets", u.picture, "768x432"));
    return el;
  }
  function draw(all: readonly Shown[]) {
    let at = 0;
    const count = h("span", { class: "small num", role: "status" }), say = () => { count.textContent = `${at + 1} of ${all.length}`; };
    const step = (by: 1 | -1) => { at = (at + by + all.length) % all.length; say(); void swap(view, banner(all[at]!), { from: by > 0 ? "right" : "left" }); };
    say();
    void swap(view, banner(all[0]!));
    if (all.length < 2) return;
    stage.classList.add("many");
    stage.append(h("div", { class: "nav" }, iconButton({ icon: "M14 7l-5 5 5 5", label: "Previous collection", size: "s", onPress: () => step(-1) }).el, count, iconButton({ icon: "M10 7l5 5-5 5", label: "Next collection", size: "s", onPress: () => step(1) }).el));
  }

  put();
  ctx.url(fold);
  ctx.each(FILTER, () => { fold(); return () => queueMicrotask(() => { if (!ctx.signal.aborted) fold(); }); }, { attrs: ["class"] });
  fold();
};
