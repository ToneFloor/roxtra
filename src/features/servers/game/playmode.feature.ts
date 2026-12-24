// "What Play does": Roblox's own Play joins a server by the user's rule. When none is found, Play still plays (quickJoin sees to that).
import type { Feature, Start } from "../../../core";
import { oops } from "../../../ui";
import { playMode } from "../public";
import { isPlay, PLAY_BOX } from "./buttons";
import type { Quick } from "./plan";
import { quickJoin, serverStore, shout } from "./store.shared";

export const feature: Feature = { on: { all: ["servers.quick", { id: "servers.joinMode", not: "roblox" }] }, pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

export const start: Start = (ctx) => {
  if (!ctx.page.id || !document.querySelector('meta[name="user-data"]')) return; // signed out: Play is Roblox's
  type Play = NonNullable<typeof playMode.play>;
  const begin = async (press: Parameters<Play>[0]): Promise<boolean> => {
    const rule = ctx.get("servers.joinMode") as Quick | "roblox", store = serverStore(ctx);
    return rule !== "roblox" && !!store && !ctx.signal.aborted && quickJoin(ctx, store, rule, 1, press, (text, now) => { if (now === "asks") shout(text); }, true);
  };
  const ours: Play = (press) => begin(press).then((begun) => begun ? "player" : "none", (e: unknown) => { oops(e); return "none"; });
  playMode.play = ours;
  ctx.undo(() => { if (playMode.play === ours) playMode.play = null; });

  // on the box, on the way down: Roblox redraws the button in it, and must not hear a click that is ours
  ctx.each<HTMLElement>(PLAY_BOX, (box) => ctx.on(box, "click", (e) => {
    if (!e.isTrusted || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || ctx.get("servers.joinMode") === "roblox") return;
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b || b.matches(".rx-qb,.play-on-web-button-container *") || !isPlay(b)) return; // "Play in browser" is another choice than Play
    e.preventDefault(); e.stopImmediatePropagation();
    void ours(e);
  }, { capture: true }));
};
