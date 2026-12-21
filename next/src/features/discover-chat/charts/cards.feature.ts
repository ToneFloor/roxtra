// What happens to the cards themselves: hidden ones go before they are painted, and cards near the screen get their exact rating (rate.ts).
import type { Feature, Start } from "../../../core";
import { hiddenList, onHiddenList } from "../lists/store.shared";
import { UNIT } from "./gamecard.shared";
import { clear, HIDDEN, meet, OFF, setHidden } from "./view.shared";

export const feature: Feature = { on: { any: ["discover.playlists", "discover.chartTools", "discover.hide", "discover.likeRatio"] }, pages: ["charts"], when: { appears: UNIT } };

export const start: Start = async (ctx) => {
  const hides = ctx.get("discover.hide");
  ctx.style(`[${HIDDEN}],[${OFF}]{display:none!important}`);
  ctx.undo(clear);
  if (hides) {
    try { setHidden(await hiddenList()); } catch { /* not readable: nothing is hidden, and the Hidden list says why */ }
    if (ctx.signal.aborted) return;
    ctx.undo(onHiddenList((s) => setHidden(s, true)));
  }
  const asks = hides || ctx.get("discover.likeRatio");
  let part: Promise<ReturnType<typeof import("./rate").rates> | null> | null = null;
  const rates = () => part ??= import("./rate").then((m) => ctx.signal.aborted ? null : m.rates(ctx)).catch(() => (part = null)); // not loaded: the next card tries again
  ctx.each(UNIT, (card) => {
    let here = true;
    meet(card);
    if (asks) ctx.near(card, () => void rates().then((r) => { if (here) r?.see(card); }));
    return () => { here = false; void part?.then((r) => r?.gone(card)); };
  }, { attrs: ["href", "id"] });
};
