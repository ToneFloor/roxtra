// Currently Wearing in one row with category tabs, prices and the price of the whole look, drawn with Roblox's own item cards. Roblox's carousel
// stays in the page, only hidden while ours is there: when our data fails, people see Roblox's.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { byCategory, parseWorn, wornRuns, type Worn } from "./looks";
import { enter, HEADING, WORN } from "./page.shared";
import { askOffers, itemCard, showPrices, type Cards } from "./cards.shared";
import { lookCost, type Offer } from "./price";
import { categories, enterAll, sideways } from "./row.shared";
import { wornUrl } from "./urls";

export const feature: Feature = { on: "profile.wearing", pages: ["profile"], when: { near: WORN } }; // ask.feature.ts has asked already

const CSS = `
.profile-currently-wearing:has(>#rx-wear)>.profile-carousel{display:none}
#rx-wear{margin-bottom:24px}
#rx-wear .rx-wr-cost{font:500 13px/20px var(--rx-font);color:var(--rx-text-muted)}
#rx-wear .rx-wr-acts{display:flex;gap:8px;margin:-2px -10px -2px auto}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const worn = () => read(ctx, wornUrl(uid), { parse: parseWorn, maxAge: 300_000 });
  const [host, items] = await Promise.all([ctx.find(WORN), worn()]); // no answer: the core starts this again
  if (!host || !items.length) return;
  ctx.style(CSS);

  let all: Worn[] = [], cards: Cards = new Map(), offers: Map<number, Offer> | null = null;
  const cost = h("span", { class: "rx-wr-cost" });
  // the last box is for buttons: Copy outfit, and View outfits from the avatar area
  const head = h("div", { class: "rx-wr-head" }, h("h2", { class: HEADING }, "Currently Wearing"), cost, h("div", { class: "rx-wr-acts" })), section = h("section", { id: "rx-wear" }, head);
  const draw = (now: readonly Worn[]) => {
    const groups = byCategory(now), row = h("div"), side = sideways(row);
    all = [...groups.values()].flat(); cards = new Map(all.map((i) => [i.id, itemCard(ctx, i, `${i.name} (${i.typeName})`)])); offers = null;
    const show = (list: readonly Worn[]) => {
      row.replaceChildren(...list.map((i) => cards.get(i.id)!));
      side.first();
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
      const mine = all, got = offers ?? await askOffers(ctx, all.map((i) => i.id));
      if (mine !== all) return;
      offers = got;
    }
    if (ctx.signal.aborted) return;
    const on = ctx.get("profile.prices") ? offers : null;
    showPrices(cards, on);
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
