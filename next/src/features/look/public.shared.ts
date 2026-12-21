// What other areas may use from themes, layout and streamer mode. Small on purpose: Home loads it at the start.
//
// STREAMER MODE. Everything private carries one of the ten parts. In the page or in the kit: `mask(el, "friends" satisfies Part)`, from "../../ui".
// Nothing else is needed: the masks switch by themselves. In code (a tooltip, a notification, a document title): `hides(ctx.get, "friends")`,
// in the worker `hides((await readSettings()).get, "friends")`. If settings can't be read, treat it as hidden. Which part:
//   robux     the viewer's balance, also "balance after"; money they earned, community funds they can see
//   amounts   what they spent or sold for, transaction rows           trades    trade partners, items and values
//   friends   any other player's name, picture or status, also notes  chat      chats and private messages, names in them included
//   ownName   the viewer's own name and picture                       groups    communities
//   servers   server ids, private servers, invite links               personal  e-mail, phone, birthday
//   roxtra    everything else only the viewer should see: playtime, saved outfits, codes, lists
// Public prices of items are not private.
//
// LAYOUT. Tag the children of a box, then `ctx.style(orderCss(plan, box))`. Our own Home boxes keep their ids (#rx-motd, #rx-home, #rx-dev).
import type { Ctx } from "../../core";

export { hiddenParts, hides, PARTS, togglePreset, type Get, type Part } from "./streamer/parts";
export { keepUnseen, numberKeys, orderCss, type OrderOptions, type Plan } from "./layout/order";
export { homeCss, homeFrom, homePlan, sectionWrap, tagSections } from "./home/sections";

/** chrome.storage.local. Only `look` writes it. */
export const LAYOUT_KEY = "roxtra.layout";

let now: unknown, read: Promise<void> | null = null, turn = 0, stop = () => {};
const runs = new Set<(raw: unknown) => void>();
/** Look only: show a layout at once, before it is stored. */
export function showLayout(raw: unknown): void { now = raw; turn++; read = Promise.resolve(); for (const run of [...runs]) run(raw); }

/** `run` with what is stored, now and after every change (`homeFrom(raw)` gives the Home part). One read and one listener for the whole page.
 *  Rejects when it can't be read: leave Roblox's own order then. The editor calls `run` inside the kit's `reorder`, so change your CSS right
 *  away in it and the rows glide. */
export async function watchLayout(ctx: Pick<Ctx, "undo" | "signal">, run: (raw: unknown) => void): Promise<void> {
  if (!runs.size) {
    const changed = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      const next = area === "local" ? c[LAYOUT_KEY] : undefined;
      if (next && JSON.stringify(next.newValue) !== JSON.stringify(now)) showLayout(next.newValue);
    };
    chrome.storage.onChanged.addListener(changed);
    stop = () => { chrome.storage.onChanged.removeListener(changed); read = null; now = undefined; };
  }
  let told = false;
  const go = (raw: unknown) => { told = true; run(raw); };
  runs.add(go);
  ctx.undo(() => { runs.delete(go); if (!runs.size) stop(); });
  if (!read) {
    const mine = turn;
    read = chrome.storage.local.get(LAYOUT_KEY).then((g) => { if (turn === mine) now = g[LAYOUT_KEY]; }); // a change during the read is newer
    read.catch(() => { read = null; });
  }
  await read;
  if (!told && !ctx.signal.aborted) go(now);
}

/** Our lazy parts start when their marker appears in the page. A page script can add one too: it only opens a panel, which saves nothing by itself. */
export function summon(part: "nav" | "editor", detail = ""): void {
  const mark = document.createElement("i");
  mark.hidden = true;
  mark.setAttribute("data-rx-want", part); mark.setAttribute("data-rx-detail", detail);
  document.documentElement.append(mark);
}
export type LayoutTab = "sidebar" | "topbar" | "home" | "more";
/** Open the Layout editor (gear menu "Layout", "Customize Home"). Call it from a real press. Does nothing while `layout.editor` is off. */
export const openLayout = (tab: LayoutTab = "sidebar"): void => summon("editor", tab);

/** The retro greeting's messages. Loaded on the first call, so the 30 KB list costs nothing while the greeting is off. */
export const greetings = (): Promise<typeof import("./home/messages")> => import(chrome.runtime.getURL("f/look-messages.js"));
