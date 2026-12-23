// The public records of a game Roblox says is "not accessible" (game.feature.ts).
import { h, type Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { number, robux } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { read } from "../../../core/net";
import { date, factsCard, link, maker } from "./facts-card";
import { gamePathPlaceId, normalizeAsset, normalizeGame, playabilityOf } from "./records";

export function show(ctx: Ctx, shell: string): Promise<void> {
  let out = () => {};
  return ctx.again(async () => {
    let lost: unknown = null;
    const no = (e: unknown) => { if (passes(e)) lost = e; return null; };
    const meta = document.querySelector<HTMLElement>("#game-detail-meta-data"), place = Number(meta?.dataset["placeId"]) || gamePathPlaceId(location.pathname), o = { maxAge: 300_000, retry: false };
    const uni = Number(meta?.dataset["universeId"]) || (place ? await read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { ...o, parse: (v) => Number((v as { universeId?: unknown } | null)?.universeId) || 0 }) : 0);
    if (!uni) return;
    const [g, play] = await Promise.all([
      read(ctx, `https://games.roblox.com/v1/games?universeIds=${uni}`, { ...o, parse: (v) => normalizeGame(v, uni) }).catch(no),
      read(ctx, `https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${uni}`, { ...o, private: true, parse: (v) => playabilityOf(v, uni) }).catch(() => playabilityOf(null, uni)),
    ]);
    // the place has a record of its own, which often stays public when the game's is hidden
    const p = !g && place ? await read(ctx, `https://economy.roblox.com/v2/assets/${place}/details`, { ...o, parse: normalizeAsset }).catch(no) : null;
    if (ctx.signal.aborted) return;
    const some = g ?? p, says = document.querySelector(`${shell} [data-testid="play-error"]`) ? null : play.text;
    const note = g ? "Public game details." : lost ? p ? "Couldn't read the game's own record. The place's public record says:" : "Couldn't read its public records." : p ? "Roblox hides this page and its game record. The place's own public record still says:" : "Roblox hides this page and returns no public records for it.";
    const root = g?.rootPlaceId;
    const el = factsCard({
      id: "rx-restricted", name: some?.name ?? "Restricted game", note: note + (says ? ` ${says}` : ""), picture: null,
      facts: [["Creator", maker(some?.creator ?? null)], ["Status", play.status], ["Created", date(some?.created)], ["Updated", date(some?.updated)], ["Visits", g?.visits != null && number(g.visits)], ["Genre", g?.genre],
        ["Paid access", g?.price ? robux(g.price) : null], root ? ["Root place", root === place ? String(root) : link(`/games/${root}`, String(root))] : ["Place ID", place ? String(place) : null], ["Universe ID", String(uni)]],
    });
    if (place) { // the words don't wait for it: a picture that Roblox still draws can take 23 s
      const pic = h("div", { class: "rx-thumb" });
      el.querySelector(".rx-facts-in")?.prepend(pic);
      void thumb(ctx, "places/gameicons", place, "256x256").catch(() => null).then((src) => { if (src) pic.replaceWith(h("img", { class: "rx-thumb", src, alt: "" })); else pic.remove(); });
    }
    out(); out = ctx.place(el, { at: () => document.querySelector(`${shell} .flex.flex-col.items-center`) ?? document.querySelector(shell), where: "last" });
    if (lost) throw lost;
  });
};
