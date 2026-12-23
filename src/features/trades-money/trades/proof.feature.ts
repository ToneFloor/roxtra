// "Save proof picture" for the completed trade that is open on Roblox's page. The page shows no trade id, so which one it is comes from Roblox's
// list, and only when exactly one fits.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, mount } from "../../../ui";
import { iDownload } from "../../../ui/icons";
import { sleep } from "../net";
import { putUnder, sameTrades, shownTrade } from "./opened.shared";
import { oneTrade, Said } from "./onetrade";
import { normName, partnerOf } from "./reading";
import { detail, listing, more, sorry, who, type Trade } from "./store.shared";

export const feature: Feature = { on: "trades.proof", pages: ["trades"], when: { near: '#content a[href*="/catalog/"]' } };

const REDRAW = 100; // a trade's items arrive one by one: one look for all of them
const TAB = 500; // Roblox has changed the tab by then
const MOST = 12; // reads for one press: more would run into Roblox's limit for trades

export const start: Start = (ctx) => {
  const host = h("div"), b = button({ label: "Save proof picture", icon: iDownload, size: "s", onPress: () => void save() });
  Object.assign(host.style, { marginTop: "12px", clear: "both" });
  mount(host, { signal: ctx.signal }).box.append(b.el);
  ctx.undo(() => host.remove());

  let off: (() => void) | null = null, busy = false;
  const soon = (ms = REDRAW) => { off?.(); off = ctx.after(ms, () => { off = null; draw(); }); };
  function draw(): void {
    const s = shownTrade(), open = s?.tabs.open;
    if (!s || (open ? open !== "Completed" : !sameTrades(s.trade, ["Completed"]).length)) { host.remove(); return; }
    const was = host.isConnected;
    putUnder(host, s.trade);
    if (!was) void enter(b.el, { from: "fade" });
  }
  ctx.each('#content a[href*="/catalog/"],[data-rx-tn=res]', () => { soon(); return () => soon(); }, { attrs: ["href"] });
  ctx.on(document, "click", () => { soon(); ctx.after(TAB, draw); }, { capture: true, passive: true });
  ctx.watch(["trades.native", "trades.rolimons"], () => soon(TAB));

  async function save(): Promise<void> {
    if (busy) return;
    busy = true; b.set({ busy: true });
    try {
      const t = await which();
      if (!ctx.signal.aborted) await (await import("./proofPicture")).saveProof(ctx, t, b);
    } catch (e) {
      if (ctx.signal.aborted) return;
      const { toast } = await import("../../../ui/toast.shared");
      if (!ctx.signal.aborted) toast({ text: e instanceof Said ? e.message : sorry(e, "this trade"), kind: "bad" });
    } finally { busy = false; b.set({ busy: false }); }
  }
  async function which(): Promise<Trade> {
    const s = shownTrade();
    if (!s) throw new Said("This trade is closed.");
    const page = s.trade; // all of it before anything is awaited: the page can move on
    const names = new Set([...s.app.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p")].flatMap((el) => (el.children.length < 3 ? normName(partnerOf(el.textContent ?? "")) || [] : [])));
    await who(ctx);
    const l = listing("Completed");
    while (l.busy && !ctx.signal.aborted) await sleep(ctx, 100); // the list's own part is reading it
    if (!l.started) await more(ctx, "Completed");
    if (!l.started) throw new Said(l.error || sorry(l.why, "trades"));
    const mates = l.rows.filter((t) => names.has(normName(t.user.name)) || names.has(normName(t.user.displayName)));
    return oneTrade((names.size ? mates : l.rows).slice(0, MOST), (t) => detail(ctx, t), () => sameTrades(page, ["Completed"]));
  }
};
