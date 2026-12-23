// What the member list and the audit log share: grey lines or the error while there are no rows, and the buttons below the rows.
import { h } from "../../core";
import { button } from "../../ui";
import { failed, skeleton } from "../../ui/flow.shared";
import { sorry } from "./api";
import type { Pager } from "./pager";

/** `what`: "the members". `all`: the button for up to `pages` at once. `draw` says whether there are rows to show; `locked`: nothing may be loaded now. */
export function loader(list: Pager<unknown>, what: string, all: string, pages: number): { readonly top: HTMLElement; readonly foot: HTMLElement; draw(locked?: boolean): boolean } {
  const load = (label: string, n: number) => button({ label, size: "s", onPress: () => list.load(n) });
  const more = [load("Load more", 1), load(all, pages)], stop = button({ label: "Stop", size: "s", onPress: () => list.stop() });
  const top = h("div"), foot = h("div", { class: "foot" }, ...more.map((b) => b.el), stop.el);
  let was = "";
  return { top, foot, draw(locked = false) {
    const now = list.all.length ? "" : list.busy ? "wait" : list.error ? "lost" : "";
    if (now !== was) { // else it stays: an error may be counting down to its next try
      was = now;
      top.replaceChildren(...(now === "wait" ? [skeleton("text", { count: 6, height: 36 })] : now ? [failed(sorry(list.error, what), list.error, () => { void list.load(1); })] : []));
    }
    foot.hidden = !!now || locked || !list.more;
    for (const b of more) b.set({ busy: list.busy });
    stop.el.hidden = !list.busy;
    return !now;
  } };
}
