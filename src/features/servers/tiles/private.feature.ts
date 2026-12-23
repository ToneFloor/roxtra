// Quick play's second half: a small lock on the picture of a game tile. It lists the private servers you can join there, without opening the game's page.
// One of the tile buttons (catalog-buying keeps that set), so nothing else sits in its corner. While those are off it stands beside Quick play's Play
// (play.feature.ts). Nothing is asked before the press.
// Derived from RoValra (GPL-3.0) src/content/features/games/quickplay.js (private servers menu) @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import type { Feature, Start } from "../../../core";
import { oops } from "../../../ui";
import { viewer } from "../../../core/net";
import { tooltip } from "../../../ui/float.shared";
import { iLock } from "../../../ui/icons";
import { TILE, tileButtons } from "../../catalog-buying/public";

export const feature: Feature = { on: { all: ["discover.quickPlay", "discover.quickPlayPrivate", "discover.tileButtons"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = async (ctx) => {
  if (!viewer()) return;
  const { gameOf, hold, pictureOf, placeOf, tileBtn, tilePart } = await tileButtons();
  if (ctx.signal.aborted) return;
  let open = false;
  const el = tileBtn("private", "Private servers", iLock, async (_, card) => {
    if (open) return;
    open = true;
    const free = hold();
    try { await (await import("./privateMenu")).privateMenu(ctx, el, gameOf(card).name, async () => (await placeOf(ctx, card)).placeId, pictureOf(card)); } catch (x) { oops(x); } finally { open = false; free(); }
  });
  el.style.setProperty("margin-left", "auto", "important"); // the free end of the row
  tooltip(el, "Private servers");
  tilePart(ctx, { row: "bottom", order: 9, corner: true, el });
};
