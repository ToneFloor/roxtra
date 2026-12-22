// The user's own order of the left menu and the top bar, with their own links. page.feature.ts starts it once such a layout is stored.
// Roblox's rows are never moved: they get a key, and the CSS does the rest. A row that Roblox draws later obeys before anyone sees it.
import { h, type Start } from "../../../core";
import { ICONS, LISTS, tagRows, type Bar } from "../layout/live";
import { emptyLayout, isEmpty, normalizeLayout, type ListCfg } from "../layout/model";
import { orderCss } from "../layout/order";
import { watchLayout } from "../public";
import { iLink } from "../../../ui/icons";
import { sheet } from "../sheet";
import { isRow, rowLike } from "./row";

const BARS = Object.keys(LISTS) as Bar[];
/** Our own buttons: in the saved order among themselves, still in front of Roblox's icons. */
const own = (cfg: ListCfg) => orderCss({ order: cfg.order.filter((k) => k.startsWith("bar:")), hidden: cfg.hidden.filter((k) => k.startsWith("bar:")) }, ICONS);
const css = (bar: Bar, cfg: ListCfg) => isEmpty(cfg) ? "" : `${orderCss(cfg, LISTS[bar])}\n${LISTS[bar]}>[data-rx-key=""]{order:0}${bar === "topbar" ? `\n${own(cfg)}` : ""}`;

export const start: Start = async (ctx) => {
  const put = { sidebar: sheet(ctx, "roxtra-layout-sidebar"), topbar: sheet(ctx, "roxtra-layout-topbar") };
  let cfg = emptyLayout();
  const lists = new Map<Element, Bar>();

  /** Our links go last in the list: in the left menu a copy of a row of Roblox's, in the top bar a word like its own. Only what changed is touched. */
  const links = (ul: Element, bar: Bar) => {
    const want = cfg[bar].links, have = new Map([...ul.children].filter((c) => c.hasAttribute("data-rx-custom")).map((c) => [c.getAttribute("data-rx-key"), c]));
    const model = bar === "sidebar" ? [...ul.children].find((li) => !li.hasAttribute("data-rx-custom") && isRow(li)) : null;
    for (const l of want) {
      const old = have.get(l.key), a = old?.firstElementChild;
      // a plain one, from before Roblox's rows came, is made again
      if (old && a && a.getAttribute("href") === l.url && a.textContent === l.label && (!model || isRow(old))) { have.delete(l.key); continue; }
      const { li, a: to } = model ? rowLike(model, iLink, l.label) : ((a) => ({ li: h("li", null, a), a }))(h("a", { class: ul.querySelector(":scope>li:not([data-rx-custom])>a[class]")?.className }, l.label));
      to.setAttribute("href", l.url); li.setAttribute("data-rx-custom", ""); li.setAttribute("data-rx-key", l.key);
      ul.append(li);
    }
    for (const el of have.values()) el.remove();
  };
  const dress = (ul: Element, bar: Bar) => { tagRows(ul); links(ul, bar); };

  const due = new Set<Element>();
  for (const bar of BARS) ctx.each(`${LISTS[bar]}>li`, (li) => {
    const ul = li.parentElement;
    if (!ul || li.hasAttribute("data-rx-custom")) return;
    lists.set(ul, bar);
    // many rows arrive together: one look at the whole list, still before this frame is painted
    if (!due.size) queueMicrotask(() => { for (const u of due) if (u.isConnected && !ctx.signal.aborted) dress(u, lists.get(u)!); due.clear(); });
    due.add(ul);
  }, { attrs: ["href"] });

  ctx.undo(() => {
    for (const ul of lists.keys()) for (const li of [...ul.children]) if (li.hasAttribute("data-rx-custom")) li.remove(); else li.removeAttribute("data-rx-key");
  });
  await watchLayout(ctx, (raw) => {
    cfg = normalizeLayout(raw);
    for (const b of BARS) put[b](css(b, cfg[b]));
    for (const [ul, bar] of lists) if (ul.isConnected) links(ul, bar); else lists.delete(ul);
  });
};
