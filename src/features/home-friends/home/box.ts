// "#rx-home": the one box for our own lines under the friends row (playtime, privacy). It is a section of Home, so the user can move it.
import { h, type Ctx } from "../../../core";
import { enter } from "../../../ui";
import { reorder } from "../../../ui/flow.shared";
import { FRIENDS } from "./dom";

/** Puts `host` in the box. Before Roblox has drawn the row: in the same frame as the row, so nothing moves. After that: what is below glides down to make room. */
export async function homeBox(ctx: Ctx, host: HTMLElement): Promise<void> {
  if (ctx.signal.aborted) return;
  const put = () => {
    // each feature places only its own line: the box belongs to none of them, so one that goes off leaves the other's line alone
    ctx.place(host, { where: "last", at: () => {
      let box = document.getElementById("rx-home");
      // named at once (look/home/sections.ts): the order of the sections goes by it, and would put it elsewhere for one frame
      if (!box) document.querySelector(FRIENDS)?.after(box = h("div", { id: "rx-home", "data-rx-hs": "roxtra", style: "display:grid;gap:8px;margin:8px 0" }));
      return box;
    } });
    ctx.undo(() => { const box = document.getElementById("rx-home"); if (!box?.childElementCount) box?.remove(); });
  };
  const wrap = document.querySelector(FRIENDS)?.parentElement;
  if (wrap) void reorder(wrap, put);
  else if (await ctx.find(FRIENDS)) put();
  else return;
  void enter(host, { from: "fade" });
}
