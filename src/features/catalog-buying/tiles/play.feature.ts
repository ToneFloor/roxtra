// Play on the picture of a game tile. The only button that is on by default: then it is one large button in the middle.
import type { Feature, Start } from "../../../core";
import { iPlay } from "../../../ui/icons";
import { launch, NO_PLACE, say } from "./launch";
import { TILE } from "./logic";
import { complete, placeOf, tileBtn, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tilePlay"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  const el = tileBtn("play", "Play", iPlay, (e, card) => {
    const g = placeOf(ctx, card), to = (placeId: number) => { if (!placeId) say(NO_PLACE); return placeId ? { kind: "public" as const, placeId } : null; };
    void launch(ctx, e, card, "auto", "then" in g ? g.then((x) => to(x.placeId)) : { kind: "public", placeId: g.placeId });
  });
  // the start place is looked up on hover, not after the press
  tilePart(ctx, { row: "top", order: 9, el, show: (_, g) => { if (!g.placeId) void complete(ctx, g); } });
};
