// Add the game to a playlist. The menu belongs to discover-chat.
import type { Feature, Start } from "../../../core";
import { tooltip } from "../../../ui/float.shared";
import { iPlus } from "../../../ui/icons";
import { LISTS, openAddToPlaylist } from "../../discover-chat/public";
import { say } from "./launch";
import { TILE } from "./logic";
import { complete, gameOf, hold, tileBtn, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tilePlaylist"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  const el = tileBtn("playlist", "Add to playlist", iPlus, async (_, card) => {
    const g = await complete(ctx, gameOf(card));
    if (ctx.signal.aborted || !card.contains(el)) return; // the buttons went on to another tile while this one was looked up
    if (!g.universeId || !g.placeId) return say("Couldn't read this game.");
    const free = hold();
    try { await openAddToPlaylist(el, g); } catch (e) { say(e instanceof Error && e.message ? e.message : "Couldn't open your playlists."); }
    // the menu is a float on this button: the buttons stay as long as it is open
    const open = new MutationObserver(() => { if (el.getAttribute("aria-expanded") !== "true") done(); });
    const done = () => { open.disconnect(); free(); };
    if (el.getAttribute("aria-expanded") === "true") { open.observe(el, { attributes: true, attributeFilter: ["aria-expanded"] }); ctx.undo(done); } else done();
  });
  el.setAttribute(LISTS, "");
  tooltip(el, "Add to playlist");
  tilePart(ctx, { row: "top", order: 1, el });
};
