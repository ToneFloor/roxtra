// Hide a game from Home and Charts, with Undo. It goes on the local Hidden list; Roblox is not told.
import type { Feature, Start } from "../../../core";
import { tooltip } from "../../../ui/float.shared";
import { reorder } from "../../../ui/flow.shared";
import { iClose } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { setGone } from "./hidden.shared";
import { say } from "./launch";
import { TILE } from "./logic";
import { complete, gameOf, letGo, tileBtn, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileHide"] }, pages: ["home", "charts"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  const el = tileBtn("hide", "Hide from recommendations", iClose, async (_, card) => {
    const g = await complete(ctx, gameOf(card));
    if (ctx.signal.aborted) return;
    if (!g.universeId) return say("Couldn't read this game.");
    letGo();
    const note = toast({ text: `Hidden from recommendations${g.name ? `: ${g.name}` : ""}`, ms: 6000, action: { label: "Undo", onPress: () => {
      setGone(g, false, reorder).catch(() => say("Couldn't undo. Use the Hidden list on Charts."));
    } } });
    setGone(g, true, reorder).catch((e) => { note.close(); say(e instanceof Error && e.message ? e.message : "Couldn't hide this game."); });
  });
  tooltip(el, "Hide from recommendations");
  tilePart(ctx, { row: "top", order: 2, el });
};
