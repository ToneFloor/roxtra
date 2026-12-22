// What other areas may use from themes, layout and streamer mode. Small on purpose: Home loads it at the start.
//
// STREAMER MODE. Everything private carries one of the ten parts. In the page or in the kit: `mask(el, "friends" satisfies Part)`, from "../../ui".
// Nothing else is needed: the masks switch by themselves. In code (a tooltip, a notification, a document title): `hides("friends")` from the
// core, in the worker `hides("friends", (await readSettings()).get)`. If settings can't be read, treat it as hidden.
// Our own pages and frames: call `maskOwnPage()` once, then `mask` works in them too. Never `mask` the frame itself: it may ask for a confirm.
// Which part:
//   robux     the viewer's balance, also "balance after"; money they earned, community funds they can see
//   amounts   what they spent or sold for, transaction rows           trades    trade partners, items and values
//   friends   any other player's name, picture or status, also notes  chat      chats and private messages, names in them included
//   ownName   the viewer's own name and picture                       groups    communities
//   servers   server ids, private servers, invite links               personal  e-mail, phone, birthday
//   roxtra    everything else only the viewer should see: playtime, saved outfits, codes, lists
// Public prices of items are not private.
//
// THEME PACKS. `root.box.append((await themes()).themePacks({ get, signal, embedded }))` in the Appearance settings, once the user opens it.
//
// LAYOUT. Tag the children of a box, then `ctx.style(orderCss(plan, box))`. Our own Home boxes keep their ids (#rx-motd, #rx-home).
import { readKeys, report, setting, watchKeys, type Ctx } from "../../core";

import { PACK_CSS_KEY } from "./pack/stored";
import { lookMode } from "./shapes";

export { maskOwnPage } from "./streamer/css";
export { hiddenParts, PARTS, togglePreset, type Get, type Part } from "./streamer/parts";
export { keepUnseen, numberKeys, orderCss, type OrderOptions, type Plan } from "./layout/order";
export { homeCss, homeFrom, homePlan, sectionWrap, tagSections } from "./home/sections";

/** chrome.storage.local. Only `look` writes it. */
export const LAYOUT_KEY = "roxtra.layout";

let now: unknown, read: Promise<void> | null = null, turn = 0, stop = () => {};
const runs = new Set<(raw: unknown) => void>();
/** Look only: show a layout at once, before it is stored. */
export function showLayout(raw: unknown): void { now = raw; turn++; read = Promise.resolve(); for (const run of [...runs]) run(raw); }

/** `run` with what is stored, now and after every change (`homeFrom(raw)` gives the Home part). One read for the whole page.
 *  Rejects when it can't be read: leave Roblox's own order then. The editor calls `run` inside the kit's `reorder`, so change your CSS right
 *  away in it and the rows glide. */
export async function watchLayout(ctx: Pick<Ctx, "undo" | "signal">, run: (raw: unknown) => void): Promise<void> {
  if (!runs.size) {
    const off = watchKeys([LAYOUT_KEY], (c) => { if (JSON.stringify(c[LAYOUT_KEY]) !== JSON.stringify(now)) showLayout(c[LAYOUT_KEY]); });
    stop = () => { off(); read = null; now = undefined; };
  }
  let told = false;
  const go = (raw: unknown) => { told = true; run(raw); };
  runs.add(go);
  ctx.undo(() => { runs.delete(go); if (!runs.size) stop(); });
  if (!read) {
    const mine = turn;
    read = readKeys([LAYOUT_KEY]).then((g) => { if (turn === mine) now = g[LAYOUT_KEY]; }); // a change during the read is newer
    read.catch(() => { read = null; });
  }
  await read;
  if (!told && !ctx.signal.aborted) go(now);
}

/** The mode a worn theme pack, or else the chosen look, keeps Roblox in. "": neither does. */
export const packMode = (): Promise<"" | "light" | "dark"> => readKeys([PACK_CSS_KEY]).then((g) => { const m = (g[PACK_CSS_KEY] as { mode?: unknown } | undefined)?.mode; return m === "light" || m === "dark" ? m : g[PACK_CSS_KEY] ? "" : lookMode(setting("look.style")); }, () => "");
/** A button of yours in the top bar, in ROXTRA's group there: `(await topBar()).topBarButton(ctx, { id: "funds", label, icon, open })`. */
export const topBar = (): Promise<typeof import("./nav/button.shared")> => import("./nav/button.shared");

export type LayoutTab = "sidebar" | "topbar" | "home" | "more";
/** Open the Layout editor (gear menu "Layout", "Customize Home"). Call it from a real press. Does nothing while `layout.editor` is off. */
export function openLayout(tab: LayoutTab = "sidebar"): void { if (setting("layout.editor")) import("./editor/editor").then((m) => m.open(tab)).catch(async (e) => { report("layout", e); (await import("../../ui/toast.shared")).toast({ text: "Couldn't open this. Try again.", kind: "bad" }); }).catch(() => {}); }

/** The theme pack block for the settings. It carries the pack format, so ask for it when it is opened. */
export const themes = (): Promise<typeof import("./pack/panel")> => import("./pack/panel");
/** The retro greeting's messages. Loaded on the first call, so the 30 KB list costs nothing while the greeting is off. */
export const greetings = (): Promise<typeof import("./home/messages")> => import(chrome.runtime.getURL("f/look-messages.js"));
