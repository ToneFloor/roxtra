// A game Roblox says is "not accessible": its public records, under Roblox's own message.
import type { Feature, Start } from "../../../core";
import { passes } from "../../../core/again";
import { read } from "../../../core/net";
import { robux } from "../buy/words";
import { date, factsCard, link, maker } from "./facts-card";
import { gamePathPlaceId, normalizeAsset, normalizeGame, playabilityOf, thumbState } from "./records";

const SHELL = "#game-details-unavailable-container"; // seen live 2026-12-15, with HTTP 200. Not `near`: that waits for this one element to be on screen, and Roblox may draw it again
export const feature: Feature = { on: "games.restricted", pages: ["game"], when: { appears: SHELL } };

export const start: Start = (ctx) => {
  let out = () => {};
  return ctx.again(async () => {
    let lost: unknown = null;
    const no = (e: unknown) => { if (passes(e)) lost = e; return null; };
    const meta = document.querySelector<HTMLElement>("#game-detail-meta-data"), place = Number(meta?.dataset["placeId"]) || gamePathPlaceId(location.pathname), o = { maxAge: 300_000, retry: false };
    const uni = Number(meta?.dataset["universeId"]) || (place ? await read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { ...o, parse: (v) => Number((v as { universeId?: unknown } | null)?.universeId) || 0 }) : 0);
    if (!uni) return;
    const [g, play, icon] = await Promise.all([
      read(ctx, `https://games.roblox.com/v1/games?universeIds=${uni}`, { ...o, parse: (v) => normalizeGame(v, uni) }).catch(no),
      read(ctx, `https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${uni}`, { ...o, private: true, parse: (v) => playabilityOf(v, uni) }).catch(() => playabilityOf(null, uni)),
      place ? read(ctx, `https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${place}&size=256x256&format=Webp`, { ...o, parse: (v) => thumbState((v as { data?: unknown[] } | null)?.data?.[0]) }).catch(() => null) : null,
    ]);
    // the place has a record of its own, which often stays public when the game's is hidden
    const p = !g && place ? await read(ctx, `https://economy.roblox.com/v2/assets/${place}/details`, { ...o, parse: normalizeAsset }).catch(no) : null;
    if (ctx.signal.aborted) return;
    const some = g ?? p, says = document.querySelector(`${SHELL} [data-testid="play-error"]`) ? null : play.text;
    const note = g ? "Public game details." : lost ? p ? "Couldn't read the game's own record. The place's public record says:" : "Couldn't read its public records." : p ? "Roblox hides this page and its game record. The place's own public record still says:" : "Roblox hides this page and returns no public records for it.";
    const root = g?.rootPlaceId;
    const el = factsCard({
      id: "rx-restricted", name: some?.name ?? "Restricted game", note: note + (says ? ` ${says}` : ""), picture: icon?.url ?? null,
      facts: [["Creator", maker(some?.creator ?? null)], ["Status", play.status], ["Created", date(some?.created)], ["Updated", date(some?.updated)], ["Visits", g?.visits != null && g.visits.toLocaleString("en-US")], ["Genre", g?.genre],
        ["Paid access", g?.price ? robux(g.price) : null], root ? ["Root place", root === place ? String(root) : link(`/games/${root}`, String(root))] : ["Place ID", place ? String(place) : null], ["Universe ID", String(uni)]],
    });
    out(); out = ctx.place(el, { at: () => document.querySelector(`${SHELL} .flex.flex-col.items-center`) ?? document.querySelector(SHELL), where: "last" });
    if (lost) throw lost;
  });
};
