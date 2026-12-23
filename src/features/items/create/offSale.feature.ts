// Under the Creator Store's "We couldn't find the page": what Roblox still tells about that asset, which is usually off sale.
import { h, type Feature, type Start } from "../../../core";
import { date } from "../../../core/format";
import { text, thumb } from "../../../core/lookups";
import { enter, mount } from "../../../ui";
import { card } from "../../../ui/flow.shared";
import { asker } from "../ask";
import { economyOf } from "../data";
import { assetFacts } from "../parse.shared";
import { MISSING, storeAsset } from "./parse";

const CSS = `:host{display:block;max-width:720px;margin:0 auto 24px}.k-cd{display:grid;gap:12px}p{margin:0}h2,p{overflow-wrap:anywhere}
.head{display:flex;gap:16px;align-items:center}.head>:last-child{flex:1;min-width:0}.pic{flex:none;width:128px;height:128px;border-radius:var(--rx-r2);background:var(--rx-surface-2);overflow:hidden}
.pic>img{display:block;width:100%;height:100%;object-fit:contain}.words{white-space:pre-wrap}`;
export const feature: Feature = { on: "item.offSalePage", pages: ["create"], when: { appears: MISSING } };
export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path);
  if (!id) return;
  const raw = await economyOf(asker(ctx), id) as { Name?: unknown; Description?: unknown; Creator?: { Name?: unknown } | null }; // a clear no (400) ends it here; after a lost answer the core starts this again
  const name = text(raw.Name), maker = text(raw.Creator?.Name), { created, updated } = assetFacts(raw);
  if (!name || ctx.signal.aborted) return;
  const words = typeof raw.Description === "string" ? raw.Description.trim().slice(0, 2000) : ""; // not text(): that takes the line breaks out
  const picture = h("div", { class: "pic" }), host = h("div", { id: "rx-offsale" });
  const line = [maker && `By ${maker}`, created && `Created ${date(created)}`, updated && `Updated ${date(updated)}`].filter(Boolean).join(" · ");
  // the slot: Download, from files/createStore.feature.ts
  mount(host, { css: CSS, signal: ctx.signal }).box.append(card({ body: [
    h("div", { class: "head" }, picture, h("div", null, h("h2", null, name), line && h("p", { class: "small muted" }, line))),
    h("p", null, "Roblox has no store page for this asset, usually because it is off sale. These are its public details."),
    h("slot"), words && h("p", { class: "words" }, words)] }));
  ctx.place(host, { at: MISSING });
  void enter(host, { from: "down" });
  const url = await thumb(ctx, "assets", id, "150x150").catch(() => null);
  if (url) picture.append(h("img", { src: url, alt: "" })); // without one the square stays: the text beside it must not jump
};
