// The moving preview for the cards inside one part of the page: the page itself, or a closed box of ours that the page's own listeners can't see into.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { enter, exit, isStill } from "../../../ui";
import { loadViewer, lookToV2, outfitLook, playEmote } from "../../avatar/public";
import { createDwell } from "./dwell";
import { createPreview } from "./show";

/** `on`: asked at each card. */
export function watchCards(ctx: Ctx, root: Document | HTMLElement, cards: string, on: () => boolean = () => true, first?: Element | null): void {
  const preview = createPreview({
    api: (url, ok, signal) => read({ signal }, url, { parse: (v) => { const r = v as Record<string, unknown> | null; if (!r || !ok(r)) throw new Error("Not a full answer"); return r; }, maxAge: 300_000, retry: false }),
    outfit: async (id, signal) => lookToV2((await outfitLook({ signal }, id)).look),
    emote: playEmote,
    viewer: async () => { const v = await loadViewer(); return (box, source, o) => v.mountViewer(ctx, box, source, o); },
    fadeIn: (host) => enter(host, { from: "fade" }),
    leave: (host) => void (host.style.opacity === "1" ? exit(host, { to: "fade" }) : host.remove()),
  });
  const dwell = createDwell(cards, { still: () => isStill() || !on(), run: (card, link, ac) => void preview(card, link, ac) });
  ctx.on(root as EventTarget, "pointerover", dwell.enter);
  ctx.on(root as EventTarget, "focusin", dwell.enter);
  ctx.undo(dwell.stop);
  const type = first?.matches(":hover") ? "pointerover" : first?.matches(":focus-within") ? "focusin" : null;
  if (type) dwell.enter({ type, target: first } as unknown as Event); // the card that loaded this file
}
