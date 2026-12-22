// Join a random public server with room.
import type { Feature, Start } from "../../../core";
import { ApiError, read } from "../../../core/net";
import { tooltip } from "../../../ui/float.shared";
import { iDice } from "../../../ui/icons";
import { normalizeServers, pickRandom } from "../../servers/public";
import { launch, NO_PLACE, say } from "./launch";
import { TILE } from "./logic";
import { placeOf, tileBtn, tilePart } from "./overlay.shared";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileRandom"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  let rolling = false;
  const pick = async (card: HTMLElement) => {
    const { placeId } = await placeOf(ctx, card);
    if (!placeId) { say(NO_PLACE); return null; }
    try {
      const list = await read(ctx, `https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=Desc&limit=100&excludeFullGames=true`, { maxAge: 60_000, retry: false, parse: (v) => { const d = (v as { data?: unknown } | null)?.data; if (!Array.isArray(d)) throw new Error("no list"); return normalizeServers(d); } });
      const s = pickRandom(list);
      if (!s) say("No public server with room right now.");
      return s ? { kind: "server" as const, placeId, jobId: s.id } : null;
    } catch (e) { if (!ctx.signal.aborted) say(e instanceof ApiError && e.status === 429 ? "Roblox limits server lookups. Try again in a minute." : "Couldn't load servers."); return null; }
  };
  const el = tileBtn("random", "Join a random server", iDice, (e, card) => {
    if (rolling) return;
    rolling = true; el.setAttribute("aria-busy", "true");
    void launch(ctx, e, card, "server", pick(card)).finally(() => { rolling = false; el.removeAttribute("aria-busy"); });
  });
  tooltip(el, "Join a random server");
  tilePart(ctx, { row: "top", order: 3, el });
};
