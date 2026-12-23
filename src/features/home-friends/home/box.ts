// "#rx-home": the one box for our own lines under the friends row (playtime, privacy). It is a section of Home, so the user can move it.
import { h, type Ctx } from "../../../core";
import { enter } from "../../../ui";
import { reorder } from "../../../ui/flow.shared";
import { FRIENDS } from "./dom";

/** Puts `host` in the box. What is below glides down to make room. */
export function homeBox(ctx: Ctx, host: HTMLElement): void {
  const friends = document.querySelector<HTMLElement>(FRIENDS), wrap = friends?.parentElement;
  if (!wrap || ctx.signal.aborted) return;
  void reorder(wrap, () => {
    // each feature places only its own line: the box belongs to none of them, so one that goes off leaves the other's line alone
    ctx.place(host, { where: "last", at: () => {
      let box = document.getElementById("rx-home");
      if (!box) document.querySelector(FRIENDS)?.after(box = h("div", { id: "rx-home", style: "display:grid;gap:8px;margin:8px 0" }));
      return box;
    } });
    ctx.undo(() => { const box = document.getElementById("rx-home"); if (!box?.childElementCount) box?.remove(); });
  });
  void enter(host, { from: "fade" });
}
