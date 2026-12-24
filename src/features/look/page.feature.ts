// The few things every page needs with default settings: no ads, long lists drawn when they come near, the user's theme pack.
// It also starts the menu and top bar layout, but only for someone who saved one. Every page pays for this file: what can wait goes elsewhere.
import { readKeys, watchKeys, type Feature, type Start } from "../../core";
import { door } from "./door.shared";
import { PACK_CSS_KEY as PACK } from "./pack/stored";
import type { Pack } from "./pack/worn";
import { sheet } from "./sheet";

export const feature: Feature = { on: "always", pages: "*", when: "now" };

const CSS = {
  // Guesses, never seen on a live page: the ad boxes' names and the two words in the bell's list. A wrong one hides nothing.
  "ui.hideAds": ".ads-container,.abp,.abp-container,.ad-slot,[id*=-Abp],[class*=-ads-container],.sdk-ad,.rbx-ad,.ad-container," +
    "#notification-stream-popover :is([class*=advertis i],[class*=sponsor i]){display:none!important}",
  // Only a grid of Home that comes after another: the endless last one gains. A box on the first screen that is taller than the guess pushes all below it down.
  // Never the plain `.section`: it wraps whole pages, and this makes it the frame of everything fixed inside it
  "perf.skipOffscreen": "[data-testid=home-page-game-grid]~[data-testid=home-page-game-grid]{content-visibility:auto;contain-intrinsic-size:auto 320px}",
  // the bell sits closer to its neighbours. Roblox puts the footer right under the main box, which is short while a page is empty: the footer stood on the screen,
  // then jumped away. Now a short page gets it by scrolling. The other four fixes: fixes.feature.ts and shop.feature.ts
  "ui.siteFixes": "#navbar-stream.notification-margins{margin-inline:0!important}#container-main{min-height:100vh}",
};
const IDS = Object.keys(CSS) as (keyof typeof CSS)[];

const LAYOUT = "roxtra.layout";
type Layout = Record<string, Record<string, unknown[]> | undefined> | undefined;

export const start: Start = async (ctx) => {
  const own = sheet(ctx, "roxtra-page");
  const draw = () => own(IDS.map((id) => ctx.get(id) ? CSS[id] : "").join(""));
  draw();
  ctx.watch(IDS, draw);

  // The early script has put the pack's CSS on the page. Before the first paint only Roblox's mode class is left; the rest is in pack/worn.ts
  let worn: Pack, was = "", live = false, pack: Promise<(p: Pack) => void> | null = null;
  const now = () => worn ?? { mode: door.look }; // no pack: the look's mode, if there is one
  const wear = (p: Pack) => {
    worn = p;
    if (p || door.look || pack || document.getElementById("roxtra-pack")) void ctx.again(() => (pack ??= import("./pack/worn").then((m) => { live = true; return m.start(ctx, was); }).catch((e) => { pack = null; throw e; })).then((put) => put(now())));
  };
  let nav: Promise<void> | null = null;
  door.nav = () => nav ??= import("./nav/nav").then((m) => m.start(ctx)).catch((e) => { nav = null; throw e; });
  ctx.undo(() => { door.nav = door.wear = null; });
  const arrange = (l: Layout) => {
    if ([l?.["sidebar"], l?.["topbar"]].some((r) => Object.values(r ?? {}).flat().length)) void ctx.again(async () => door.nav?.());
  };
  let newer = false;
  ctx.undo(watchKeys([PACK, LAYOUT], (c) => { if (PACK in c) { newer = true; wear(c[PACK] as Pack); } arrange(c[LAYOUT] as Layout); })); // only what changed is in it
  const got = await readKeys([PACK, LAYOUT]);
  if (ctx.signal.aborted) return;
  if (!newer) worn = got[PACK] as Pack;
  (door.wear = () => wear(worn))();
  arrange(got[LAYOUT] as Layout);
  ctx.each("body", (el) => {
    const to = now().mode, from = ({ dark: "light", light: "dark" } as Record<string, string>)[to as string];
    if (!live && from && el.classList.replace(`${from}-theme`, `${to}-theme`)) was = from;
  });
};
