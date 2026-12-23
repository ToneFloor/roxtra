// The lock in the corner of a game tile: the private servers you can join there. Asks Roblox nothing before the press.
import type { Feature, Start } from "../../../core";
import { viewer } from "../../../core/net";
import { oops } from "../../../ui";
import { tooltip } from "../../../ui/float.shared";
import { iLock } from "../../../ui/icons";
import { TILE, tileButtons } from "../../catalog-buying/public";

// without the tile buttons, play.feature.ts shows this lock beside its own Play
export const feature: Feature = { on: { all: ["discover.quickPlay", "discover.quickPlayPrivate", "discover.tileButtons"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };

export const start: Start = async (ctx) => {
  if (!viewer()) return;
  const t = await tileButtons();
  if (ctx.signal.aborted) return;
  /** Another press on the lock comes here too, and closes the list. */
  const list = async (card: HTMLElement) => {
    const release = t.hold(); // the pointer leaves the tile to reach the list
    try {
      const g = t.gameOf(card), picture = t.pictureOf(card), place = async () => g.placeId || (await t.complete(ctx, g)).placeId; // the game of the press: the tile may get another one
      await (await import("./privateMenu")).privateMenu(ctx, el, g.name, place, picture);
    } finally { release(); }
  };
  const el = t.tileBtn("private", "Private servers", iLock, (_, card) => { list(card).catch(oops); });
  el.style.setProperty("margin-inline-start", "auto", "important"); // the free end of the row; the set gives its buttons no margin
  tooltip(el, "Private servers");
  t.tilePart(ctx, { row: "bottom", order: 9, corner: true, el });
};
