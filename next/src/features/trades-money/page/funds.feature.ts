// The Robux of my communities, beside my own in the top bar. The number is kept in this tab for five minutes, so a page change asks nothing.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/groupfunds.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { enter, icon, mask, pageCss, real } from "../../../ui";
import { iPeople } from "../../../ui/icons";
import { robux, short } from "../money/format";
import { whoIs } from "../net";
import { fundsOf, kept, sumOf, type Fund } from "./fundsRead";

export const feature: Feature = { on: "bar.groupFunds", when: { near: "#navbar-robux" },
  pages: ["home", "game", "item", "bundle", "catalog", "profile", "friends", "inventory", "communities", "avatar", "account", "messages", "charts", "trades", "transactions", "pass", "privateServer", "search", "banned", "tradeWith", "plus", "other"] };
// Roblox's own size and colour, so it follows the page's theme and the old header colours
const CSS = `#rx-funds>button{display:flex;align-items:center;gap:4px;height:28px;margin:6px 4px;padding:0 6px;border:0;border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}
#rx-funds svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}#rx-funds>button:hover,#rx-funds>button[aria-expanded=true]{background:var(--rx-hover)}#rx-funds>button:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}`;

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return;
  pageCss(CSS);
  const text = mask(h("span", { class: "text-header" }), "robux"), b = h("button", { type: "button", "aria-label": "Community funds" }, icon(iPeople, 20), text), li = h("li", { id: "rx-funds", class: "navbar-icon-item" }, b);
  let list: Fund[] | null = null, turn = 0;
  const load = async () => {
    const mine = ++turn, ids = ctx.get("bar.groupFundsIds"), old = kept(me, ids);
    if (old) paint(old);
    if (!li.isConnected) { ctx.place(li, { at: "#navbar-robux", where: "after" }); void enter(li, { from: "fade" }); }
    if (old) return;
    const now = await fundsOf(ctx, me, ids).catch(() => null);
    if (mine === turn && !ctx.signal.aborted) paint(now);
  };
  function paint(now: Fund[] | null): void {
    list = now;
    const { total, unread } = sumOf(now ?? []), next = !now?.length || unread === now.length ? "" : `R$ ${short(total)}${unread ? "+" : ""}`;
    if (text.textContent === next) return;
    text.textContent = next;
    b.title = next ? `Community funds: ${unread ? "at least " : ""}${robux(total)}` : "Community funds";
    if (next) void enter(text, { from: "fade" });
  }
  b.addEventListener("click", (e) => { if (real(e)) void import("./fundsPanel").then((m) => m.openFunds(ctx, b, me, list)); });
  ctx.watch(["bar.groupFundsIds"], () => void load());
  await load();
};
