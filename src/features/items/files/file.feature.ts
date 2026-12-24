// The File row of the card, and the same main download and Explorer as icons next to the cart. A file is fetched only after a press.
import { h, type Feature, type Start } from "../../../core";
import { enter, mount } from "../../../ui";
import { viewer } from "../../../core/net";
import { asker } from "../ask";
import { economyOf } from "../data";
import { itemOf } from "../page.shared";
import { assetCreator, assetFacts, mayEdit } from "../parse.shared";
import { itemRow } from "../card.shared";
import { iSave, iTree, jobButton, jobIcon, jobs, note } from "./buttons";
import { VERSIONS_CSS, versions } from "./versions";

const CART = ".item-name-container > .right";
export const feature: Feature = { on: "item.assetTools", pages: ["item"], when: { near: "#item-details .item-info-row-container" } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item) return;
  const facts = await economyOf(ask, item.id), { typeId } = assetFacts(facts), creator = assetCreator(facts), given = (facts as { Name?: unknown }).Name;
  if (!typeId || ctx.signal.aborted) return;
  const name = typeof given === "string" && given.trim() ? given.trim() : `asset-${item.id}`, all = jobs(ctx, { id: item.id, name, typeId }), { el: line, say } = note();

  const row = itemRow(ctx, "file"), buttons = h("div", { class: "files" }, all.map((j) => jobButton(ctx, j, say))), box = h("div", null, buttons, line);
  mount(row, { signal: ctx.signal, css: `.files{display:flex;flex-wrap:wrap;gap:8px}${VERSIONS_CSS}` }).box.append(box);

  const [main] = all, tree = all.find((j) => j.label === "Explorer"), icons = h("span", { id: "rx-item-tools" });
  const set = mount(icons, { signal: ctx.signal, css: `:host{flex:none;margin-right:4px}.set{display:inline-flex}.set .k-ic{width:26px;height:26px}` }); // drawn as big as the cart beside them
  set.box.append(h("span", { class: "set" }, main ? jobIcon(ctx, main, iSave, main.label === "Download" ? main.title : `${main.label}: ${main.title.replace(/^Save /, "save ")}`, say) : null, tree ? jobIcon(ctx, tree, iTree, "Explorer: see what is inside this item's file", say) : null));
  ctx.style(`${CART}:has(#rx-item-tools){display:flex!important;flex-flow:row nowrap!important;align-items:center;width:auto!important;max-width:none!important}`);
  ctx.place(icons, { at: CART, where: "first" });

  // who may see versions is asked only when the row is on screen, and only for an item of a community
  let has: { button: HTMLElement; list: HTMLElement } | null = null;
  const own = () => ctx.near(row, () => void ctx.again(async () => {
    if (has || !ctx.get("item.versions") || !creator) return;
    const me = viewer();
    if (!me) return;
    const roles = creator.type === "Group" ? await ask(`https://groups.roblox.com/v1/users/${me}/groups/roles?includeLocked=true`, { parse: (x) => { if (!Array.isArray((x as { data?: unknown } | null)?.data)) throw new Error("No list of communities"); return x; }, private: true, maxAge: 600_000 }) : null;
    if (ctx.signal.aborted || has || !ctx.get("item.versions") || !mayEdit(creator, me, roles)) return;
    has = versions(ctx, item.id, name, say);
    buttons.append(has.button); box.append(has.list);
    void enter(has.button, { from: "fade" });
  }));
  own();
  ctx.watch(["item.versions"], () => { if (ctx.get("item.versions")) return own(); has?.button.remove(); has?.list.remove(); has = null; });
};
