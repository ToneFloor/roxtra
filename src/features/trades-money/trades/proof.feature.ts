// "Save proof picture" for a completed trade that is open on Roblox's page, in our result card when that is there. Which trade it is comes from Roblox's list, never from the page alone.
// Adapted from RoValra (GPL-3.0) src/content/features/trading/tradeProof.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, mount } from "../../../ui";
import { iDownload } from "../../../ui/icons";
import { putUnder, sameTrades, shownTrade } from "./opened.shared";
import { normName, partnerOf } from "./reading";
import { detail, listing, more, sorry, who, type Trade } from "./store.shared";

export const feature: Feature = { on: "trades.proof", pages: ["trades"], when: { near: "#content a[href*='/catalog/']" } };
export const start: Start = (ctx) => {
  const host = h("div", { style: "clear:both;margin-top:12px" });
  const save = button({ label: "Save proof picture", icon: iDownload, size: "s", onPress: () => void press() });
  mount(host, { signal: ctx.signal }).box.append(save.el);
  let planned = false;
  const draw = () => {
    const s = shownTrade();
    if (!s || !(s.tabs.open === "Completed" || (!s.tabs.open && sameTrades(s.trade, ["Completed"]).length))) return host.remove();
    const fresh = !host.isConnected;
    putUnder(host, s.trade);
    if (fresh) void enter(host, { from: "fade" });
  };
  const plan = () => { if (planned) return; planned = true; ctx.after(80, () => { planned = false; draw(); }); };

  /** The newest completed trades with the partner in the title. Two with the same items: which one is open can't be known. */
  async function find(): Promise<Trade | string> {
    const s = shownTrade();
    if (!s) return "This trade is closed.";
    await who(ctx);
    const l = listing("Completed"), title = [...s.app.querySelectorAll("h1,h2,h3,h4,span,div,p")].map((e) => partnerOf(e.textContent ?? "")).find((n) => n);
    if (!l.started) await more(ctx, "Completed");
    if (l.error) return l.error;
    for (const t of l.rows.filter((r) => !title || [r.user.name, r.user.displayName].some((n) => normName(n) === normName(title))).slice(0, 12)) if (!t.shown) await detail(ctx, t);
    const hits = sameTrades(s.trade, ["Completed"]);
    return hits.length === 1 ? hits[0]! : hits.length ? "Two of your trades have these items. Point at the right row in the list and save it there." : "This trade is not among your latest completed trades.";
  }
  async function press(): Promise<void> {
    save.set({ busy: true });
    const t = await find().catch((e: unknown) => sorry(e, "this trade"));
    save.set({ busy: false });
    if (ctx.signal.aborted) return;
    if (typeof t === "string") (await import("../../../ui/toast.shared")).toast({ text: t, kind: "bad" });
    else await (await import("./proofPicture")).saveProof(ctx, t, save);
  }
  ctx.each("#content a[href*='/catalog/'],#content img,[data-rx-tn=res]", () => { plan(); return plan; }, { attrs: ["href", "src"] });
  ctx.on(document, "click", () => { plan(); ctx.after(500, plan); }, { capture: true, passive: true });
  ctx.watch(["trades.native", "trades.rolimons"], () => ctx.after(200, plan)); // the card may leave, and take the button along
  ctx.undo(() => host.remove());
};
