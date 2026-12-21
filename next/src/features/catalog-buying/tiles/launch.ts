// Play and Random server on a tile: the shared launcher, with what the tile shows for the notice.
import type { Ctx } from "../../../core";
import { toast } from "../../../ui/toast.shared";
import { join, shownThumb, type JoinTarget } from "../../servers/public";
import { gameOf, pictureOf } from "./overlay.shared";

export const NO_PLACE = "Couldn't find this game's place.";
export const say = (text: string): void => { toast({ text, kind: "bad" }); };
export function launch(ctx: Ctx, e: MouseEvent, card: HTMLElement, kind: "auto" | "server", target: JoinTarget | Promise<JoinTarget | null>): Promise<unknown> {
  const img = pictureOf(card), thumb = img && shownThumb(img);
  return join(target, { press: e, notice: { kind, title: gameOf(card).name, ...(thumb ? { thumb } : {}) } }).catch(() => { if (!ctx.signal.aborted) say("Couldn't start Roblox. Try again."); });
}
