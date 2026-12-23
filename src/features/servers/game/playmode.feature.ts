// "What Play does": Play joins a server by the user's rule. When no server can be found it still plays, on a server Roblox picks.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112756-112800 + 145127 (Default Server Join Mode).
import type { Feature, Start } from "../../../core";
import { oops } from "../../../ui";
import { playMode, type JoinOptions, type JoinResult } from "../public";
import { isPlay, PLAY_BOX } from "./buttons";
import type { Quick } from "./plan";
import { quickJoin, serverStore, shout } from "./store.shared";

export const feature: Feature = { on: { all: ["servers.quick", { id: "servers.joinMode", not: "roblox" }] }, pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

export const start: Start = (ctx) => {
  const store = serverStore(ctx);
  if (!store || !document.querySelector('meta[name="user-data"]')) return;
  const play = async (press: JoinOptions["press"]): Promise<JoinResult> => {
    try { return await quickJoin(ctx, store, ctx.get("servers.joinMode") as Quick, 0, press, (text, now) => { if (now === "asks") shout(text); }, true) ? "player" : "none"; }
    catch (e) { oops(e); return "none"; } // the launcher did not load: a plain join needs the same file
  };
  playMode.play = play;
  ctx.undo(() => { if (playMode.play === play) playMode.play = null; });
  ctx.each(PLAY_BOX, (box) => {
    const click = (e: Event) => {
      const m = e as MouseEvent, b = (m.target as Element).closest("button");
      if (!b || !m.isTrusted || m.button !== 0 || m.ctrlKey || m.metaKey || m.shiftKey || m.altKey || b.classList.contains("rx-qb") || !isPlay(b)) return;
      m.preventDefault(); m.stopImmediatePropagation();
      void play(m);
    };
    box.addEventListener("click", click, true);
    return () => box.removeEventListener("click", click, true);
  });
};
