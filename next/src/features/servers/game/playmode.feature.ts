// "What Play does": Play joins a server by the user's rule. When no server can be found it still plays, on a server Roblox picks.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112756-112800 + 145127 (Default Server Join Mode).
import type { Feature, Start } from "../../../core";
import { provide, want } from "../late.shared";
import type { JoinOptions, JoinResult } from "../launch/guard";
import { isPlay, PLAY_BOX } from "./buttons";
import type { Quick } from "./plan";
import { quickJoin, serverStore } from "./store.shared";

export const feature: Feature = { on: { all: ["servers.quick", { id: "servers.joinMode", not: "roblox" }] }, pages: ["game"], when: { appears: `${PLAY_BOX} > button` } };

export const start: Start = (ctx) => {
  const store = serverStore(ctx);
  if (!store || !document.querySelector('meta[name="user-data"]')) return;
  const play = async (press: JoinOptions["press"]): Promise<JoinResult> => {
    const mode = ctx.get("servers.joinMode");
    if (mode !== "roblox" && await quickJoin(ctx, store, mode as Quick, 0, press, () => {})) return "player";
    if (ctx.signal.aborted) return "none";
    const { join } = await want("join");
    return join({ kind: "public", placeId: store.placeId }, { press, notice: { kind: "auto", title: document.querySelector(".game-title-container h1")?.textContent ?? "" } });
  };
  provide(ctx, "play", { play });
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
