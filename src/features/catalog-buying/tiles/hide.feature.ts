// Hide a game from Home and Charts, with Undo. It goes on the local Hidden list; Roblox is not told.
import type { Feature, Start } from "../../../core";
import { enter, exit } from "../../../ui";
import { tooltip } from "../../../ui/float.shared";
import { reorder } from "../../../ui/flow.shared";
import { iClose } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { GONE, setGone, type Move } from "./gone.shared";
import { say } from "./launch";
import { TILE } from "./logic";
import { complete, gameOf, letGo, tileBtn, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileHide"] }, pages: ["home", "charts"], when: { hover: TILE } };
/** The tile fades out, then the row closes the gap. Undo: the row opens and the tile fades in. */
const move: Move = async (row, change, leaving) => {
  await Promise.all(leaving.map((t) => exit(t, { to: "scale", remove: false })));
  for (const t of leaving) t.hidden = false; // the kit hides what has left, but its place must still be there when the row is measured
  void reorder(row, change);
  for (const t of leaving) if (!t.hasAttribute(GONE)) void enter(t, { from: "fade" }); // Undo was pressed meanwhile
};
export const start: Start = (ctx) => {
  const el = tileBtn("hide", "Hide from recommendations", iClose, async (_, card) => {
    const g = await complete(ctx, gameOf(card));
    if (ctx.signal.aborted) return;
    if (!g.universeId) return say("Couldn't read this game.");
    letGo();
    const note = toast({ text: `Hidden from recommendations${g.name ? `: ${g.name}` : ""}`, ms: 6000, action: { label: "Undo", onPress: () => {
      setGone(g, false, move).catch(() => say("Couldn't undo. Use the Hidden list on Charts."));
    } } });
    setGone(g, true, move).catch((e) => { note.close(); say(e instanceof Error && e.message ? e.message : "Couldn't hide this game."); });
  });
  tooltip(el, "Hide from recommendations");
  tilePart(ctx, { row: "top", order: 2, el });
};
