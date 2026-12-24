// A game with an outfit of its own: Play is held, and a window asks whether to wear it first. Without that press nothing about the avatar changes.
// The outfit is not put back after the game: nobody tells us when it ends.
import { h, report, type Feature, type Start } from "../../../core";
import { again, passes } from "../../../core/again";
import { button } from "../../../ui";
import { skeleton } from "../../../ui/flow.shared";
import { openDialog } from "../../../ui/window.shared";
import { gameMeta } from "../../games/public";
import type { Outcome, Preview } from "../api/avatar.shared";
import type { Wearable } from "../api/wearable.shared";
import { GAME_SLOTS, parseGameStartType, placeIdFromPath, resolveGameOutfit, type GameAvatarType, type GameEntry } from "../look/games";
import { gameStartInfoUrl } from "../look/steps";
import { posInt } from "../look/types";
import { read, whoIs, type Life } from "../net";
import { picked } from "./picked.shared";
import { readGames, watchGames } from "./store.shared";

export const feature: Feature = { on: { all: ["avatar.tools", "avatar.outfitPerGame"] }, pages: ["game"], when: "dom" };

const BOX = "#game-details-play-button-container", PLAY = `${BOX} button`, OURS = '[id^="rx-"],[class^="rx-"],[class*=" rx-"]';
/** A game hardly ever changes its body type. */
const TYPE_MS = 600_000;
const CSS = ".ask,.ask>div{display:flex;flex-direction:column;gap:var(--rx-s3)}.ask p:empty{display:none}.ask li{margin-bottom:var(--rx-s1);overflow-wrap:anywhere}";
/** Roblox's own Play button around `el`. Only inside the box: a theme may put a class of ours on the whole page. */
const playAt = (el: EventTarget | null): HTMLElement | null => (el instanceof Element && !el.closest(OURS)?.closest(`${BOX} *`) ? el.closest<HTMLElement>(PLAY) : null);
/** Gives this button whenever it is asked, also after Roblox drew it anew: then the one in the same place. */
function follow(play: HTMLElement): () => HTMLElement | undefined {
  const all = () => { const found: HTMLElement[] = []; for (const b of document.querySelectorAll<HTMLElement>(PLAY)) if (playAt(b)) found.push(b); return found; };
  const at = all().indexOf(play);
  return () => (play.isConnected ? play : all()[at]);
}
const sameEntry = (a: GameEntry | undefined, b: GameEntry | undefined): boolean => GAME_SLOTS.every((slot) => a?.[slot] === b?.[slot]);
/** Part of the outfit is on, or maybe all of it when nobody could look: then no claim in front of the reason. */
const half = (r: Outcome & { state: "partly" }, name: string): string => `${r.unseen ? `"${name}":` : `Only part of "${name}" is on.`} ${r.why}`;
const toast = (text: string, kind: "good" | "bad" | "info") => { import("../../../ui/toast.shared").then((m) => m.toast({ text, kind })).catch((e: unknown) => report("perGame", e)); };

/** null: Roblox gave a clear no or nothing readable. Rejects on a lost answer: then nobody knows which outfit counts. */
async function bodyType(life: Life, place: number): Promise<GameAvatarType | null> {
  const meta = document.querySelector<HTMLElement>(gameMeta(place)), universe = meta && posInt(Number(meta.dataset["universeId"]));
  if (!universe) return null;
  try { return await read(life, gameStartInfoUrl(universe), { parse: parseGameStartType, maxAge: TYPE_MS, retry: false }); }
  catch (e) { if (life.signal.aborted || passes(e)) throw e; return null; }
}

/** Roblox said a clear no to reading the outfit. */
class Gone extends Error {}
type Plan = Wearable & { first: Preview; change: typeof import("../api/avatar.shared").change };
/** The outfit, and what it would change. Sends nothing. */
async function plan(life: Life, id: number): Promise<Plan> {
  const [avatar, { wearable }] = await Promise.all([import("../api/avatar.shared"), import("../api/wearable.shared")]);
  const outfit = await wearable(life, id).catch((e: unknown) => {
    const signedOut = (e as { status?: number } | null)?.status === 401; // says nothing about the outfit
    throw passes(e) || signedOut ? e : new Gone();
  });
  const first = await avatar.preview(life, () => outfit.look);
  if ("error" in first) throw new Error(first.error);
  return { ...outfit, first, change: avatar.change };
}

export const start: Start = async (ctx) => {
  const place = placeIdFromPath(location.pathname), uid = place && await whoIs(ctx);
  if (!place || !uid || ctx.signal.aborted) return;
  let entry: GameEntry | undefined, known = false, open = false, ownPress = false;

  function ask(play: HTMLElement, wanted: GameEntry): void {
    const current = follow(play), life = new AbortController();
    let shut = false, busy = false, outfit: Plan | null = null, shown: Preview | null = null;
    open = true;
    const status = h("p", { role: "status" }), say = (text: string) => { status.textContent = text; };
    const box = h("div", {}, skeleton("text", { count: 3 }));
    say("Comparing it with what you wear...");
    const wear = button({ label: "Wear and play", kind: "primary", disabled: true, onPress: () => { void put(); } });
    const go = button({ label: "Play as you are", onPress: () => finish() });
    const win = openDialog({ title: "Wear your outfit for this game?", size: "s", closed: true, css: CSS, signal: ctx.signal, body: h("div", { class: "ask" }, box, status), actions: [go.el, wear.el],
      onClose: () => { if (!shut) { shut = true; open = false; life.abort(); } } });

    /** The window goes and the game starts, with a press on Roblox's own button. */
    function finish(): void {
      if (shut) return;
      win.close();
      if (ctx.signal.aborted) return;
      const now = current();
      if (!now) return toast("Roblox's Play button is gone. Reload the page.", "bad");
      ownPress = true;
      try { now.click(); } finally { ownPress = false; }
    }
    function draw(p: Preview): void {
      shown = p;
      box.replaceChildren(h("p", null, "Wear ", h("b", null, outfit?.name), " before you play? This changes your Roblox avatar, and it stays that way after the game."),
        ...(outfit?.note ? [h("p", { class: "muted" }, outfit.note)] : []), h("ul", null, p.diff.noop ? h("li", null, "You already wear all of it.") : p.lines.map((l) => h("li", null, l))));
    }
    /** It didn't work: the reason, and that playing still does. */
    function failed(why: string, retry: boolean): void {
      say(why);
      if (!retry) shown = null;
      wear.set({ busy: false, disabled: !retry }); go.set({ disabled: false, label: "Play anyway" });
    }
    async function check(): Promise<void> {
      try {
        const id = resolveGameOutfit(wanted, wanted.R6 || wanted.R15 ? await bodyType(life, place!) : null);
        const found = id === null ? null : await plan(life, id);
        if (!found || found.first.diff.noop) return finish(); // nothing to wear, or worn already
        if (shut) return;
        outfit = found;
        draw(found.first); say(""); wear.set({ disabled: false });
      } catch (e) {
        if (shut) return;
        box.replaceChildren();
        failed(e instanceof Gone ? 'This outfit can\'t be found any more. Choose another one in the tab "Game outfits". Nothing was changed.'
          : "Couldn't check this outfit, so nothing was changed. To try again, close this and press Play.", false);
      }
    }
    async function put(): Promise<void> {
      if (busy || shut || !shown || !outfit) return;
      const { name, look, change } = outfit;
      busy = true; wear.set({ busy: true }); go.set({ disabled: true }); say("Changing your avatar...");
      // ctx, not the window's life: a request that is out keeps its answer when the window closes
      const r: Outcome | null = await change(ctx, uid!, () => look, { shown, label: `Wear ${name}`, still: async () => !shut && !ctx.signal.aborted }).catch(() => null);
      busy = false;
      if (shut) return after(r, name);
      if (r?.state === "done") { say(`You wear "${name}" now. Starting the game.`); return finish(); }
      if (r?.state === "changed") { draw(r.preview); return failed("Your avatar changed meanwhile, so nothing was sent. This is what would change now.", true); }
      if (!r) return failed("Nothing was changed. Another change to your avatar may still be running. Try again in a moment.", true);
      if (r.state === "partly") return failed(half(r, name), false);
      failed(r.why, r.state === "refused"); // no answer: it may be on, so it is never sent twice
    }
    void check();
  }
  /** The window was closed on the way: the game doesn't start, and one message says what became of the avatar. */
  function after(r: Outcome | null, name: string): void {
    if (r?.state === "done") toast(`"${name}" is on your avatar. You closed the window, so the game did not start.`, "good");
    else if (r?.state === "partly") toast(half(r, name), "bad");
    else if (r?.state === "unknown") toast(`"${name}": ${r.why}`, "bad");
    else toast(`Your avatar was not changed.${r?.state === "refused" ? ` ${r.why}` : ""}`, "info");
  }

  watchGames(ctx, uid, ({ [place]: saved }) => {
    const chosenNow = known && !sameEntry(saved, entry);
    known = true; entry = saved;
    if (chosenNow) picked.place = null; // later than what was put on by hand
  });
  ctx.on(document, "click", (e) => {
    if (ownPress) return;
    const play = playAt(e.target), wanted = picked.place === place ? undefined : entry;
    if (!play || !(open || wanted)) return; // Roblox's own business
    e.stopImmediatePropagation();
    e.preventDefault();
    if (wanted && !open) ask(play, wanted);
  }, { capture: true });
  // The listener is there already: until the list is read, a press goes through. Only the later tries run on their own.
  const first = async () => { const all = await readGames(uid); if (!known) { entry = all[place]; known = true; } };
  await first().catch(() => { void again(ctx, "perGame", first); });
};
