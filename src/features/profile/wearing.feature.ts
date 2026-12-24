// Currently Wearing in one row with category tabs, prices and the price of the whole look, drawn with Roblox's own item cards. Roblox's carousel
// stays in the page, only hidden while ours is there: when our data fails, people see Roblox's.
import { h, type Feature, type Start } from "../../core";
import { number } from "../../core/format";
import { read, viewer } from "../../core/net";
import { thumb } from "../../core/lookups";
import { byCategory, parseWorn, wornRuns, type Worn } from "./looks";
import { enter, HEADING, WORN } from "./page.shared";
import { categories, enterAll, picture, sideways } from "./row.shared";
import { wornUrl } from "./urls";
import { lookCost, offersUrl, parseOffers, priceOf, type Offer } from "./price";

export const feature: Feature = { on: "profile.wearing", pages: ["profile"], when: { near: WORN } }; // ask.feature.ts has asked already

const CSS = `
.profile-currently-wearing:has(>#rx-wear)>.profile-carousel{display:none}
#rx-wear{margin-bottom:24px}
#rx-wear .rx-wr-cost{font:500 13px/20px var(--rx-font);color:var(--rx-text-muted)}
#rx-wear .rx-wr-acts{display:flex;gap:8px;margin:-2px -10px -2px auto}
#rx-wear .rx-cats{margin-bottom:12px}
#rx-wear .item-card{flex:0 0 152px;width:152px;height:auto;margin:0;padding:0;float:none;min-width:0}
#rx-wear :is(.item-card-container,.item-card-thumb-container){width:100%;max-width:none;height:auto;max-height:none;margin:0;padding:0}
#rx-wear .thumbnail-2d-container{position:relative;display:block;width:100%;height:auto;aspect-ratio:1}
#rx-wear .thumbnail-2d-container img{display:block;width:100%;height:100%}
#rx-wear .item-card-price{min-height:20px;padding:0}
#rx-wear .icon-robux-16x16{margin-left:0}
#rx-wear .rx-wr-limited{position:absolute;bottom:0;left:0;display:flex;padding:0 9px 0 4px;border-bottom-left-radius:8px;clip-path:polygon(0 0,calc(100% - 8px) 0,100% 100%,0 100%);background:#008542;color:#fff;font:700 10px/14px var(--rx-font);pointer-events:none}
#rx-wear .rx-wr-limited b{margin:0 -9px 0 1px;padding:0 10px;clip-path:polygon(0 0,100% 0,100% 100%,8px 100%);background:#ffe600;color:#171717}`;

const line = (o: Offer | undefined): (Node | string)[] => {
  const { kind, price } = priceOf(o);
  if (kind === "unknown") return ["Price unknown"];
  if (kind === "free") return [h("span", { class: "text-robux-tile" }, "Free")];
  if (price === null) return [kind === "limited" ? "Price unavailable" : "Off sale"];
  return [h("span", { class: "icon-robux-16x16" }), h("span", { class: "text-robux-tile" }, number(price))];
};

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const worn = () => read(ctx, wornUrl(uid), { parse: parseWorn, maxAge: 300_000 });
  const [host, items] = await Promise.all([ctx.find(WORN), worn()]); // no answer: the core starts this again
  if (!host || !items.length) return;
  ctx.style(CSS);

  const card = (i: Worn) => h("div", { class: "item-card profile-item-card" }, h("div", { class: "item-card-container" },
    h("a", { class: "item-card-link", href: `https://www.roblox.com/catalog/${i.id}` },
      h("div", { class: "item-card-thumb-container" }, h("div", { class: "item-card-thumb-container-inner" }, h("span", { class: "thumbnail-2d-container" }, picture(thumb(ctx, "assets", i.id))))),
      h("div", { class: "item-card-caption" },
        h("div", { class: "item-card-name-link" }, h("div", { class: "item-card-name", title: `${i.name} (${i.typeName})` }, i.name)),
        h("div", { class: "text-overflow item-card-price font-header-2 text-subheader margin-top-none" })))));
  let all: Worn[] = [], cards = new Map<number, HTMLElement>(), offers: Map<number, Offer> | null = null;
  const cost = h("span", { class: "rx-wr-cost" });
  // the last box is for buttons: Copy outfit, and View outfits from the avatar area
  const head = h("div", { class: "rx-wr-head" }, h("h2", { class: HEADING }, "Currently Wearing"), cost, h("div", { class: "rx-wr-acts" })), section = h("section", { id: "rx-wear" }, head);
  const draw = (now: readonly Worn[]) => {
    const groups = byCategory(now), row = h("div"), side = sideways(row);
    all = [...groups.values()].flat(); cards = new Map(all.map((i) => [i.id, card(i)])); offers = null;
    const show = (list: readonly Worn[]) => {
      row.replaceChildren(...list.map((i) => cards.get(i.id)!));
      row.scrollTo({ left: 0, behavior: "instant" }); side.check();
    };
    show(all);
    const tabs = groups.size > 1 ? categories("Item category", ["All", ...groups.keys()], "All", (name) => { const list = groups.get(name) ?? all; show(list); enterAll(list.map((i) => cards.get(i.id)!)); }).el : null;
    cost.textContent = cost.title = "";
    section.replaceChildren(head, ...(tabs ? [tabs] : []), side.el);
  };
  draw(items);
  ctx.place(section, { at: WORN, where: "last" });

  const prices = async (): Promise<void> => {
    if (ctx.get("profile.prices")) {
      const mine = all, got = offers ?? await read(ctx, offersUrl, { body: { items: all.map((i) => ({ itemType: "Asset", id: i.id })) }, parse: parseOffers });
      if (mine !== all) return;
      offers = got;
    }
    if (ctx.signal.aborted) return;
    const on = ctx.get("profile.prices") ? offers : null;
    for (const [id, el] of cards) {
      const o = on?.get(id);
      el.querySelector(".item-card-price")!.replaceChildren(...(on ? line(o) : []));
      el.querySelector(".rx-wr-limited")?.remove();
      if (o?.limited) el.querySelector(".thumbnail-2d-container")!.append(h("span", { class: "rx-wr-limited", role: "img", "aria-label": o.unique ? "Limited Unique" : "Limited" }, "LIMITED", o.unique && h("b", null, "U")));
    }
    const sum = on?.size && ctx.get("outfits.cost") ? lookCost(all, on) : null, text = sum?.label ?? "";
    if (cost.textContent === text) return;
    cost.textContent = text; cost.title = sum?.how ?? "";
    if (text) void enter(cost, { from: "fade" });
  };
  ctx.watch(["profile.prices", "outfits.cost"], () => void ctx.again(prices));
  void ctx.again(prices);
  if (uid !== viewer()) return;
  const changed = () => void worn().then((now) => { draw(now); void ctx.again(prices); }, () => {});
  wornRuns.add(changed); ctx.undo(() => wornRuns.delete(changed));
};
