// The Creator Store says "couldn't find the page" for assets that are not on sale. Under that: what Roblox still tells about the asset.
// Derived from RoValra (GPL-3.0) src/content/features/create.roblox.com/offSaleCreatePage.js @4c2206d, https://github.com/NotValra/RoValra. Written new for
// Roxtra: a card of our own, Roblox's answers are not rewritten.
import { h, type Feature, type Start } from "../../../core";
import { date } from "../../../core/format";
import { text, thumb } from "../../../core/lookups";
import { enter, mount } from "../../../ui";
import { card } from "../../../ui/flow.shared";
import { asker } from "../ask";
import { economyOf } from "../data";
import { assetFacts } from "../parse.shared";
import { MISSING, storeAsset } from "./parse";

export const feature: Feature = { on: "item.offSalePage", pages: ["create"], when: { appears: MISSING } };

export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path), raw = id && await economyOf(asker(ctx), id).catch(() => null); // no such asset: Roblox's page is right
  if (!id || !raw || ctx.signal.aborted) return;
  const o = raw as { Name?: unknown; Description?: unknown; Creator?: { Name?: unknown } | null }, name = text(o.Name), by = text(o.Creator?.Name), { created, updated } = assetFacts(raw);
  if (!name) return;
  const about = typeof o.Description === "string" ? o.Description.trim().slice(0, 2000) : "", pic = h("img", { alt: "", width: 128, height: 128 });
  thumb(ctx, "assets", id).then((src) => { if (src) pic.src = src; else pic.remove(); }, () => { pic.remove(); });
  const host = h("div", { id: "rx-offsale" });
  mount(host, { signal: ctx.signal, css: `:host{display:block;max-width:640px;margin:0 auto 32px}.top{display:flex;gap:var(--rx-s4)}.top>div{flex:1;min-width:0;overflow-wrap:anywhere}
img{flex:none;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:contain}.top p{margin-top:var(--rx-s1)}.about{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:var(--rx-s2)}` })
    .box.append(card({ body: [h("div", { class: "top" }, pic, h("div", null, h("h2", null, name),
      h("p", { class: "muted" }, [by && `By ${by}`, created && `Created ${date(created)}`, updated && `Updated ${date(updated)}`].filter(Boolean).join(" · ")),
      h("p", null, "Roblox has no store page for this asset, usually because it is off sale. These are its public details."), h("slot"))), about ? h("p", { class: "about" }, about) : null] }));
  ctx.place(host, { at: MISSING });
  void enter(host, { from: "up" });
};
