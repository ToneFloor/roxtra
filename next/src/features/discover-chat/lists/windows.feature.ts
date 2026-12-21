// The windows of the saved lists. They arrive when the pointer or the focus reaches anything marked with LISTS (public.shared.ts).
import type { Feature, Start } from "../../../core";
import { toast } from "../../../ui/toast.shared";
import { openAdd } from "./add";
import { lists } from "./doors.shared";
import { openBlock, openHidden } from "./hide";
import { openPlaylists } from "./manage";

export const feature: Feature = { on: { any: ["discover.playlists", "discover.hide"] }, pages: "*", when: { hover: "[data-rx-lists]" } };

export const start: Start = (ctx) => {
  const go = (p: Promise<unknown>) => void p.catch((e: unknown) => toast({ text: e instanceof Error ? e.message : "That did not work.", kind: "bad" }));
  const all = () => go(openPlaylists(ctx));
  lists.set({ add: (anchor, game) => go(openAdd(anchor, game, all)), playlists: all, hidden: (anchor) => go(openHidden(ctx, anchor)), block: () => go(openBlock(ctx)) });
  ctx.undo(() => lists.set(null));
};
