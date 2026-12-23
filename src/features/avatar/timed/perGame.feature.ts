// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 127046-127160, 172629-172789.
// An outfit for this game. RoGold changes you silently on Play; we hold the press, show what would change and ask. Only "Wear it and play" sends
// anything. A game without an outfit is never touched.
import { h, type Feature, type Start } from "../../../core";
import { passes } from "../../../core/again";
import { button } from "../../../ui";
import { skeleton } from "../../../ui/flow.shared";
import { openDialog } from "../../../ui/window.shared";
import { gameMeta } from "../../games/public";
import { gameStartInfoUrl } from "../look/steps";
import { placeIdFromPath, parseGameStartType, resolveGameOutfit, type GameAvatarType, type GameEntry } from "../look/games";
import { posInt } from "../look/types";
import { read, whoIs, type Life } from "../net";
import { picked } from "./picked.shared";
import { readGames, watchGames } from "./store.shared";

export const feature: Feature = { on: { all: ["avatar.tools", "avatar.outfitPerGame"] }, pages: ["game"], when: "dom" }; // the page says who is signed in by then, and Play is not there yet
const PLAY = "#game-details-play-button-container button", OURS = "[id^='rx-'],[class*='rx-']";

export const start: Start = async (ctx) => {
  const uid = await whoIs(ctx), place = placeIdFromPath(location.pathname);
  if (!uid || !place) return;
  let entry: GameEntry | undefined, through = false, open: { close(): void } | null = null;
  watchGames(ctx, uid, (g) => { const next = g[String(place)]; if (JSON.stringify(next) !== JSON.stringify(entry)) picked.place = null; entry = next; }); // chosen after a pick by hand: that one counts
  // before Roblox's own handler
  ctx.on(document, "click", (e) => {
    if (through || !entry || picked.place === place) return;
    const b = (e.target as Element | null)?.closest?.<HTMLElement>(PLAY);
    if (!b || b.closest(OURS)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!open) void ask(b);
  }, { capture: true });
  ctx.undo(() => open?.close());

  /** The type only matters when there is an outfit for one of them. */
  async function bodyType(life: Life): Promise<GameAvatarType | null> {
    const u = posInt(Number(document.querySelector<HTMLElement>(gameMeta(place))?.dataset["universeId"]));
    if (!u || !(entry?.R6 || entry?.R15)) return null;
    return read(life, gameStartInfoUrl(u), { parse: parseGameStartType, maxAge: 600_000, retry: false }).catch((e: unknown) => { if (passes(e)) throw e; return null; });
  }
  async function ask(target: HTMLElement): Promise<void> {
    const over = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, over.signal]) }, body = h("div", null, skeleton("text", { count: 3 })), status = h("p", { role: "status" });
    const buttons = () => [...document.querySelectorAll<HTMLElement>(PLAY)].filter((b) => !b.closest(OURS)), nth = buttons().indexOf(target); // Roblox may draw it anew meanwhile
    const play = () => { d.close(); if (ctx.signal.aborted) return; through = true; try { (target.isConnected ? target : buttons()[nth])?.click(); } finally { through = false; } };
    const skip = button({ label: "Play without changing", onPress: play });
    let go = () => {};
    const wearNow = button({ label: "Wear it and play", kind: "primary", disabled: true, onPress: () => go() });
    /** Closed while the outfit was on its way: nothing starts any more, but it says what happened to the avatar. */
    const after = (text: string) => { void import("../../../ui/toast.shared").then((m) => m.toast({ text })); };
    const d = openDialog({ title: "Outfit for this game", size: "s", closed: true, body: h("div", null, body, status), actions: [skip.el, wearNow.el], onClose: () => { over.abort(); open = null; } });
    open = d;
    try {
      const [{ wearable }, { change, preview }] = await Promise.all([import("../api/wearable.shared"), import("../api/avatar.shared")]);
      const id = resolveGameOutfit(entry, await bodyType(life));
      if (life.signal.aborted) return;
      if (!id) { play(); return; }
      const o = await wearable(life, id), p = await preview(life, () => o.look);
      if (life.signal.aborted) return;
      if ("error" in p) throw new Error(p.error);
      if (p.diff.noop) { play(); return; } // you already wear it
      let shown = p;
      const draw = (first: string) => body.replaceChildren(h("p", null, first), o.note ? h("p", null, o.note) : "", h("ul", null, shown.lines.map((l) => h("li", null, l))));
      draw(`Wear "${o.name}" for this game? This changes your Roblox avatar:`);
      go = () => {
        wearNow.set({ busy: true }); skip.set({ disabled: true });
        void change(ctx, uid!, () => o.look, { shown, still: async () => !over.signal.aborted }).then((r) => {
          if (over.signal.aborted) return after(r.state === "done" ? `You're wearing "${o.name}" now. The game was not started.` : r.state === "partly" ? `Only part of the outfit is on. ${r.why}` : r.state === "changed" ? "Your avatar was not changed." : r.why);
          if (r.state === "done") { status.textContent = "Done. Starting the game."; play(); return; }
          if (r.state === "changed") { shown = r.preview; draw("Your avatar changed somewhere else in the meantime. Look again:"); }
          else { status.textContent = r.state === "partly" ? `Only part of the outfit is on. ${r.why}` : r.why; if (r.state !== "refused") wearNow.set({ disabled: true }); skip.set({ label: "Play anyway" }); }
        }, () => { if (over.signal.aborted) return after("Nothing was changed."); status.textContent = "Nothing was changed. Try again."; }).finally(() => { wearNow.set({ busy: false }); skip.set({ disabled: false }); });
      };
      wearNow.set({ disabled: false });
    } catch {
      if (!life.signal.aborted) { body.replaceChildren(h("p", null, "Your outfit couldn't be checked, so nothing was changed.")); skip.set({ label: "Play anyway" }); }
    }
  }
  entry = (await readGames(uid).catch(() => ({} as Record<string, GameEntry>)))[String(place)] ?? entry;
};
