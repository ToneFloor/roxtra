// The few things every page needs with default settings: no ads, long lists drawn when they come near, the user's theme pack.
// It also starts the menu and top bar layout, but only for someone who saved one. Every page pays for this file: what can wait goes elsewhere.
import { readKeys, report, watchKeys, type Feature, type Start } from "../../core";
import { door } from "./door.shared";
import { PACK_CSS_KEY as PACK } from "./pack/stored";
import type { Pack } from "./pack/worn";
import { sheet } from "./sheet";

export const feature: Feature = { on: "always", pages: "*", when: "now" };

// Guess: the notification, phone and app-banner names come from other extensions' lists, not from a live page. A wrong one hides nothing.
const ADS = ".ads-container,.abp,.abp-container,.ad-slot,[id^=Skyscraper-Abp],[id^=Leaderboard-Abp],[id^=Footer-Abp],.game-ads-container,.profile-ads-container,.sdk-ad,.rbx-ad,.ad-container," +
  "#notification-stream-popover :is([class*=advertis i],[class*=sponsor i]){display:none!important}";
// Never the plain `.section`: it wraps whole pages, and this makes it the frame of everything fixed inside it
const LATER = "body.rbx-body :is(.container-list,.game-home-page-container>div,[data-testid=home-page-game-grid]){content-visibility:auto;contain-intrinsic-size:auto 320px}";

const BELL = "#navbar-stream.notification-margins{margin-inline:0!important}"; // the rest of ui.siteFixes: fixes.feature.ts

const LAYOUT = "roxtra.layout";

export const start: Start = async (ctx) => {
  const own = sheet(ctx, "roxtra-page");
  const draw = () => own((ctx.get("ui.hideAds") ? ADS : "") + (ctx.get("perf.skipOffscreen") ? LATER : "") + (ctx.get("ui.siteFixes") ? BELL : ""));
  draw();
  ctx.watch(["ui.hideAds", "perf.skipOffscreen", "ui.siteFixes"], draw);

  // The early script has put the pack's CSS on the page. Before the first paint only Roblox's mode class is left; the rest is in pack/worn.ts
  let worn: Pack, was = "", live = false, pack: Promise<(p: Pack) => void> | null = null;
  const now = () => worn ?? { mode: door.look }; // no pack: the look's mode, if there is one
  const wear = (p: Pack) => {
    worn = p;
    if (p || door.look || pack || document.getElementById("roxtra-pack")) (pack ??= import("./pack/worn").then((m) => { live = true; return m.start(ctx, was); })).then((put) => put(now())).catch((e) => { pack = null; report("theme pack", e); });
  };
  let nav: Promise<void> | null = null;
  door.nav = () => nav ??= import("./nav/nav").then((m) => m.start(ctx));
  ctx.undo(() => { door.nav = door.wear = null; });
  const arrange = (raw: unknown) => {
    const l = raw as Record<string, Record<string, unknown[]> | undefined> | undefined;
    if (["sidebar", "topbar"].some((r) => ["order", "hidden", "links"].some((k) => l?.[r]?.[k]?.length))) door.nav?.().catch((e) => { nav = null; report("layout", e); });
  };
  let newer = false;
  ctx.undo(watchKeys([PACK], (c) => { newer = true; wear(c[PACK] as Pack); }));
  ctx.undo(watchKeys([LAYOUT], (c) => arrange(c[LAYOUT])));
  const got = await readKeys([PACK, LAYOUT]);
  if (ctx.signal.aborted) return;
  if (!newer) worn = got[PACK] as Pack;
  (door.wear = () => wear(worn))();
  arrange(got[LAYOUT]);
  ctx.each("body", (el) => {
    const to = now().mode, from = to === "dark" ? "light" : "dark";
    if (!live && (to === "dark" || to === "light") && el.classList.replace(`${from}-theme`, `${to}-theme`)) was = from;
  });
};
