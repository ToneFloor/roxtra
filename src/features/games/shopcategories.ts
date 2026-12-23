// The categories of the game's own shop as chips over its developer products.
import { h, type Ctx } from "../../core";
import { read } from "../../core/net";
import { chip, collapse, failed } from "../../ui/flow.shared";
import { parseShop, type Category } from "./logic/shop";

export function shopCategories(ctx: Ctx, universeId: number, pick: (c: Category | null) => void): HTMLElement {
  const row = h("div", { class: "chips", role: "group", "aria-label": "In-game shop", hidden: true });
  let turn = 0;
  const show = (...parts: HTMLElement[]) => { row.replaceChildren(...parts); void collapse(row, true); };
  async function ask(): Promise<void> {
    const mine = ++turn;
    if (!ctx.get("store.shopWidgets")) { void collapse(row, false); return; }
    try {
      const list = await read(ctx, `https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets?universeId=${universeId}&requestId=${crypto.randomUUID()}`, { private: true, retry: false, parse: parseShop });
      if (mine !== turn) return; // switched off or asked again meanwhile: this answer is late
      if (!list.length) { void collapse(row, false); return; }
      const chips = [null, ...list].map((c) => ({ c, chip: chip({ label: c?.name ?? "All", ...(c ? { count: c.keys.size } : {}), pressed: !c, onPress: () => { for (const x of chips) x.chip.set({ pressed: x.c === c }); pick(c); } }) }));
      show(...chips.map((x) => x.chip.el));
    } catch (e) { if (mine === turn && !ctx.signal.aborted) show(failed("Couldn't load the categories of the in-game shop.", e, () => void ask())); }
  }
  ctx.watch(["store.shopWidgets"], () => { pick(null); void ask(); });
  void ask();
  return row;
}
