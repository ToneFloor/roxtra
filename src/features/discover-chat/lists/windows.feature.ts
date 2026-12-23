// The windows of the saved lists. They arrive when the pointer or the focus reaches anything marked with LISTS (public.ts).
import type { Ctx, Feature, Start } from "../../../core";
import { toast } from "../../../ui/toast.shared";
import { openAdd } from "./add";
import { lists } from "./doors.shared";
import { openBlock, openHidden } from "./hide";
import { openPlaylists } from "./manage";

export const feature: Feature = { on: { any: ["discover.playlists", "discover.hide"] }, pages: "*", when: { hover: "[data-rx-lists]" } };

/** The same `ctx`, but its signal also ends when `id` goes off: an open window closes with its own setting, not only when both are off. */
function during(ctx: Ctx, id: "discover.playlists" | "discover.hide"): () => Ctx {
  let stop = new AbortController();
  ctx.watch([id], () => { if (!ctx.get(id)) { stop.abort(); stop = new AbortController(); } });
  return () => ({ ...ctx, signal: AbortSignal.any([ctx.signal, stop.signal]) });
}

export const start: Start = (ctx) => {
  const play = during(ctx, "discover.playlists"), hide = during(ctx, "discover.hide");
  const go = (p: Promise<unknown>) => void p.catch((e: unknown) => toast({ text: e instanceof Error ? e.message : "Couldn't open this. Try again.", kind: "bad" }));
  const all = () => go(openPlaylists(play()));
  lists.set({ add: (anchor, game) => go(openAdd(play().signal, anchor, game, all)), playlists: all, hidden: (anchor) => go(openHidden(hide(), anchor)), block: () => go(openBlock(hide())) });
  ctx.undo(() => lists.set(null));
};
