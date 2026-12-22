// The categories of the game's own shop, as chips over its developer products. Asked for when that list opens.
// Derived from RoValra (GPL-3.0) src/content/features/games/tab/Shop.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../core";
import { read } from "../../core/net";
import { chip, collapse } from "../../ui/flow.shared";
import { parseShop, type Category } from "./logic/shop";

/** `pick`: null for everything. */
export function shopCategories(ctx: Ctx, universeId: number, pick: (c: Category | null) => void): HTMLElement {
  const row = h("div", { class: "chips", role: "group", "aria-label": "In-game shop", hidden: true });
  const show = (cats: readonly Category[]) => {
    if (!cats.length) return;
    const all = [null, ...cats].map((c) => {
      const el = chip({ label: c?.name ?? "All", ...(c ? { count: c.keys.size } : {}), pressed: !c, onPress: () => { for (const x of all) x.set({ pressed: x === el }); pick(c); } });
      return el;
    });
    row.replaceChildren(...all.map((x) => x.el));
    void collapse(row, true);
  };
  const fit = () => {
    if (!ctx.get("store.shopWidgets")) { if (!row.hidden) { void collapse(row, false); pick(null); } return; }
    void read(ctx, `https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets?universeId=${universeId}&requestId=${crypto.randomUUID()}`, { private: true, maxAge: 0, retry: false, parse: parseShop })
      .then(show, () => { if (ctx.signal.aborted) return; row.replaceChildren(h("span", { class: "muted small", role: "status" }, "The categories of the in-game shop couldn't be loaded.")); void collapse(row, true); });
  };
  ctx.watch(["store.shopWidgets"], fit);
  fit();
  return row;
}
