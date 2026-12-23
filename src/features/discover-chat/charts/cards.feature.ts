// What happens to the cards themselves: hidden ones go before they are painted, and cards near the screen get their exact rating (rate.ts).
import type { Feature, Start } from "../../../core";
import { hiddenList, onHiddenList } from "../lists/store.shared";
import { UNIT } from "./gamecard.shared";
import { clear, HIDDEN, meet, OFF, setHidden, setRated, setView, START } from "./view.shared";

export const feature: Feature = { on: { any: ["discover.playlists", "discover.chartTools", "discover.hide", "discover.likeRatio"] }, pages: ["charts"], when: { appears: UNIT } };

export const start: Start = async (ctx) => {
  // one of the four going on or off does not restart this file: each piece comes and goes by itself
  const hides = () => ctx.get("discover.hide"), asks = () => hides() || ctx.get("discover.likeRatio");
  setRated(ctx.get("discover.likeRatio"));
  ctx.style(`[${HIDDEN}],[${OFF}]{display:none!important}`);
  ctx.undo(clear);
  let off: (() => void) | null = null;
  ctx.undo(() => off?.());
  const hiding = async (glide: boolean) => {
    if (!hides()) { if (off) { off(); off = null; setHidden(null, glide); } return; }
    if (off) return;
    let newer = false;
    const mine = off = onHiddenList((s) => { newer = true; setHidden(s, true); });
    try { const s = await hiddenList(); if (off === mine && !newer && !ctx.signal.aborted) setHidden(s, glide); } catch { /* not readable: nothing is hidden, and the Hidden list says why */ }
  };
  await hiding(false);
  if (ctx.signal.aborted) return;
  let part: Promise<ReturnType<typeof import("./rate").rates> | null> | null = null;
  const rates = () => {
    let r: ReturnType<typeof import("./rate").rates> | null = null;
    return part ??= ctx.again(async () => { const m = await import("./rate"); if (!ctx.signal.aborted) r = m.rates(ctx); }).then(() => r);
  };
  const here = new Map<Element, () => void>(); // every card, and how to start asking about it
  ctx.each(UNIT, (card) => {
    let asked = false, far = () => {};
    const ask = () => {
      if (asked || !asks()) return;
      asked = true;
      far = ctx.near(card, () => void rates().then((r) => { if (here.get(card) === ask) r?.see(card); }));
    };
    here.set(card, ask);
    meet(card); ask();
    return () => { far(); here.delete(card); void part?.then((r) => r?.gone(card)); };
  }, { attrs: ["href", "id"] });
  ctx.watch(["discover.hide", "discover.likeRatio"], () => { setRated(ctx.get("discover.likeRatio")); setView({}); void hiding(true); for (const ask of here.values()) ask(); void part?.then((r) => r?.again()); });
  ctx.watch(["discover.chartTools"], () => { if (!ctx.get("discover.chartTools")) setView(START); }); // nothing left to undo a sort or filter with
};
