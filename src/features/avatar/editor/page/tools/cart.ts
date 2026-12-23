// What in this avatar you don't own yet, and what it would cost. It only looks: buying happens on the item's own page.
import { h } from "../../../../../core";
import { passes } from "../../../../../core/again";
import { many, robux } from "../../../../../core/format";
import { button } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { classify, costBreakdown, costLabel, summarizeCost } from "../../../look/cost";
import type { WAsset } from "../../../look/types";
import { ApiError, read, type Life } from "../../../net";
import { failed, picture, pricesOf } from "../../../view.shared";
import type { Screen } from "../app";
import { takeOff } from "../wear";
import { catalogLink, openTab } from "../worn";

/** null: Roblox did not say. Never a guess. Rejects when the answer got lost. */
export const owned = (life: Life, me: number, id: number): Promise<boolean | null> => read(life, `https://inventory.roblox.com/v1/users/${me}/items/Asset/${id}/is-owned`, { private: true, maxAge: 60_000, parse: (raw) => { if (typeof raw !== "boolean") throw new Error("No yes or no in the answer"); return raw; } }).catch((e: unknown) => { if (e instanceof ApiError && passes(e)) throw e; return null; });
export const screen: Screen = (e, ctx) => {
  const el = h("div", { class: "form" });
  let turn = 0;
  async function draw(): Promise<void> {
    const mine = ++turn, d = e.store.doc, all: WAsset[] = [...(d.bg ? [d.bg] : []), ...d.look.assets];
    if (!el.childNodes.length) el.replaceChildren(skeleton("box", { height: 200 }));
    try {
      const have = await Promise.all(all.map((a) => owned(ctx, e.me, a.id))), miss = all.filter((_, i) => have[i] === false), unsure = all.filter((_, i) => have[i] === null);
      let lost: unknown = null;
      const prices = miss.length ? await pricesOf(ctx, miss.map((a) => a.id)).catch((x: unknown) => { lost = x; return new Map(); }) : new Map();
      if (mine !== turn || ctx.signal.aborted) return;
      if (!miss.length && !unsure.length) { el.replaceChildren(emptyState({ title: "You own everything here", text: "Nothing in this avatar has to be bought." })); return; }
      const row = (a: WAsset, line: string) => h("div", null, h("span", { class: "mini" }, picture(ctx, "assets", a.id)), h("span", { class: "what" }, h("div", null, a.name), h("div", { class: "small muted num" }, line)),
        button({ label: "Item page", size: "s", onPress: () => openTab(catalogLink(a.id)) }).el, button({ label: "Take off", size: "s", kind: "quiet", onPress: () => { if (e.store.doc.bg?.id === a.id) e.store.set({ ...e.store.doc, bg: null }); else e.store.edit(takeOff(e.store.look, [a.id])); } }).el);
      const price = (a: WAsset) => { const p = classify(prices.get(a.id)); return p.kind === "free" ? "Free" : p.kind === "unknown" ? "Price unknown" : p.price === null ? "Off sale: it can't be bought right now" : robux(p.price); };
      const sum = summarizeCost(miss, prices);
      el.replaceChildren(...(miss.length ? [h("div", null, h("h3", null, `${many(miss.length, "item")} you don't own`), ...(lost ? [failed("Couldn't load the prices.", lost, () => void draw())] : [h("p", { class: "num" }, costLabel(sum) || "Price unknown"), h("p", { class: "small muted" }, costBreakdown(sum))])), h("div", { class: "order" }, miss.map((a) => row(a, price(a))))] : []),
        ...(unsure.length ? [h("div", null, h("h3", null, "Not sure"), h("p", { class: "small muted" }, "Roblox did not say if you own these.")), h("div", { class: "order" }, unsure.map((a) => row(a, a.assetType.name)))] : []),
        h("p", { class: "small muted" }, "You can try everything on. Roblox only saves what you own."));
    } catch (x) { if (mine === turn && !ctx.signal.aborted) el.replaceChildren(failed("Couldn't load what you own.", x, () => { el.replaceChildren(); void draw(); })); }
  }
  let t = 0;
  e.store.on((_, why) => { if (why === "live") return; clearTimeout(t); t = window.setTimeout(() => void draw(), 300); }, ctx.signal);
  ctx.undo(() => clearTimeout(t));
  void draw();
  return el;
};
