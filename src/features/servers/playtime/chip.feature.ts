// "Played 1h 36m this week" under the game's title. Roblox's own 7-day figure first; when it has none, what this computer recorded.
// Neither: nothing is shown. Only for the account that is signed in. Asked again when the user comes back: mostly from playing.
import { h, type Feature, type Start } from "../../../core";
import { read, viewer } from "../../../core/net";
import { send } from "../../../core/messages";
import { mask, mount, oops, real, tip } from "../../../ui";
import { gameMeta, PLAYTIME_SPOT } from "../../games/public";
import type { Local } from "./local";
import { openPlaytime } from "./messages";
import { formatDuration, WEEKLY_SCREENTIME_URL, weeklyMinutesFor } from "./model";

export const feature: Feature = { on: "playtime.chip", pages: ["game"], when: "idle" };
const CSS = `button{display:inline-flex;align-items:center;gap:6px;height:32px;margin:0 -8px;padding:0 8px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-muted);font-size:12px;cursor:pointer;transition:color var(--rx-dur-1) var(--rx-ease)}
button:hover{color:var(--rx-text-strong)}i{width:6px;height:6px;border-radius:50%;background:var(--rx-emph)}`;
/** An answer this old is asked for again. */
const OLD = 600_000;

export const start: Start = async (ctx) => {
  const uid = viewer(), place = ctx.page.id;
  if (!uid || !place) return;
  const universe = (await ctx.find(gameMeta(place)))?.getAttribute("data-universe-id") ?? null;
  const recorded = () => import("./local").then((m) => m.local(uid, universe, place)).catch(() => null);
  let weekly: number | null = null, mine: Local | null = null, write: (() => void) | null = null;

  /** Rejects only while nothing is drawn: the core starts this again later. */
  async function ask(maxAge: number): Promise<void> {
    let lost: unknown = null;
    const week = universe === null ? null : await read(ctx, WEEKLY_SCREENTIME_URL, { private: true, maxAge, retry: false, parse: (v) => weeklyMinutesFor(v, universe) }).catch((e: unknown) => { lost = e; return null; });
    if (lost && write) return; // what is there stays
    const here = week === null ? await recorded() : null;
    if (ctx.signal.aborted) return;
    if (week === null && !here) { if (lost) throw lost; return; }
    weekly = week; mine = here;
    (write ??= make())();
  }

  function make(): () => void {
    const host = h("span", { id: "rx-playtime-chip" }), root = mount(host, { signal: ctx.signal, css: CSS }), words = h("span"), chip = h("button", { type: "button" }, h("i"), words);
    ctx.on(chip, "click", (e) => { if (real(e)) void send(openPlaytime).catch(oops); });
    // plain hover text: the kit's tooltip would cost every game page 10 KB
    const say = (more = "") => {
      tip(chip, "roxtra", [weekly !== null ? "Roblox's own count for the last 7 days." : "", more, "Opens your Playtime page."].filter(Boolean).join(" "));
      if (chip.matches(":hover")) chip.dispatchEvent(new PointerEvent("pointerenter")); // the pointer was faster than the numbers
    };
    let asked = false;
    const hover = () => { if (mine || asked) return; asked = true; void recorded().then((r) => { if (r) say(r.more); }); };
    ctx.on(chip, "pointerenter", hover); ctx.on(chip, "focus", hover);
    root.box.append(mask(chip, "roxtra"));

    // in the overview strip while that is on, else under the title
    let gone: (() => Promise<void>) | null = null;
    const put = async () => { await gone?.(); gone = ctx.place(host, ctx.get("games.overview") ? { at: PLAYTIME_SPOT, where: "last" } : { at: ".game-title-container .game-title-row, .game-title-container", where: "last" }); };
    void put(); ctx.watch(["games.overview"], () => void put());
    return () => {
      host.dataset["source"] = weekly !== null ? "roblox" : "tracker"; words.textContent = weekly !== null ? `Played ${formatDuration(weekly)} this week` : mine!.played;
      asked = false; say(mine?.more);
    };
  }

  ctx.back(OLD, () => { ask(0).catch(() => {}); }); // lost again: at the next return
  await ask(OLD);
};
