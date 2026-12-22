// The Robux in the top bar with more digits, and the tips on Robux amounts. One small feature for every page: the tips, and the kit they
// need, load at the first hover that has something to say.
import type { Feature, Start } from "../../../core";
import { barBalance } from "./balance";

// Named pages instead of "*": the same bytes per page, but outside the core's own file, which is full (see Needs in the area file). "always":
// each part looks at its own setting, and most people have one of the three on
export const feature: Feature = { on: "always", when: { near: "#header" },
  pages: ["home", "game", "item", "bundle", "catalog", "profile", "friends", "inventory", "communities", "avatar", "account", "messages", "charts", "trades", "transactions", "pass", "privateServer", "search", "banned", "tradeWith", "plus", "other"] };
export const start: Start = (ctx) => {
  barBalance(ctx);
  let asked = false;
  const first = (e: Event) => {
    const t = e.target, money = ctx.get("money.mode") !== "off";
    if (asked || !(t instanceof Element) || !(t.closest("[id*=-robux]") ? money || ctx.get("ui.robuxExact") : money && t.closest("[class*=-robux]"))) return;
    asked = true;
    void import("./tips").then((m) => m.amountTips(ctx, t)).catch(() => { asked = false; });
  };
  ctx.on(document, "pointerover", first, { passive: true });
  ctx.on(document, "focusin", first);
};
