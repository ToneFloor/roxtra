// Rest the pointer on an item card and it moves. Not for touch, and not with reduced motion. The 3D viewer loads with the first preview.
import type { Feature, Start } from "../../../core";
import { read } from "../../../core/net";
import { enter, exit, isStill } from "../../../ui";
import { loadViewer, lookToV2, outfitLook, playEmote } from "../../avatar/public";
import { createDwell } from "./dwell";
import { createPreview } from "./show";

const CARDS = ".catalog-item-container .item-card-container, .current-items .item-card:not(.recommended-item) .item-card-container, .rx-pi-card, #rx-inv .rx-card";
export const feature: Feature = { on: "items.hover", pages: ["catalog", "profile", "inventory"], when: { hover: CARDS } };

export const start: Start = (ctx) => {
  const preview = createPreview({
    api: (url) => read(ctx, url, { parse: (v) => v, maxAge: 300_000, retry: false }),
    outfit: async (id) => lookToV2((await outfitLook(ctx, id)).look),
    emote: playEmote,
    viewer: async () => { const v = await loadViewer(); return (box, source, o) => v.mountViewer(ctx, box, source, o); },
    fadeIn: (host) => enter(host, { from: "fade" }),
    leave: (host) => void (host.style.opacity === "1" ? exit(host, { to: "fade" }) : host.remove()),
  });
  const dwell = createDwell(CARDS, { still: isStill, run: (card, link, ac) => void preview(card, link, ac) });
  ctx.on(document, "pointerover", dwell.enter);
  ctx.on(document, "focusin", dwell.enter);
  ctx.undo(dwell.stop);
};
