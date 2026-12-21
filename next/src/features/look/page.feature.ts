// The few things every page needs with default settings: no ads, long lists drawn when they come near, the user's theme pack.
// It also starts the menu and top bar layout, but only for someone who saved one.
import type { Feature, Start } from "../../core";
import { isCurrent, PACK_CSS_KEY as PACK } from "./pack/stored";
import { sheet } from "./sheet";
import { summon } from "./summon";

export const feature: Feature = { on: "always", pages: "*", when: "now" };

// Guess: the notification, phone and app-banner names come from other extensions' lists, not from a live page. A wrong one hides nothing.
const ADS = ".ads-container,.abp,.abp-container,.ad-slot,[id^=Skyscraper-Abp],[id^=Leaderboard-Abp],[id^=Footer-Abp],.game-ads-container,.profile-ads-container,.sdk-ad,.rbx-ad,.ad-container," +
  "#notification-stream-popover :is([class*=advertis i],[class*=sponsor i],.ad-container){display:none!important}";
// Never the plain `.section`: it wraps whole pages, and this makes it the frame of everything fixed inside it
const LATER = ":is(.container-list,.game-home-page-container>div,[data-testid=home-page-game-grid]){content-visibility:auto;contain-intrinsic-size:auto 320px}";

type Pack = { css?: unknown; mode?: unknown } | undefined;
const LAYOUT = "roxtra.layout";

export const start: Start = async (ctx) => {
  const own = sheet(ctx, "roxtra-page", "roxtra-global"), theme = sheet(ctx, "roxtra-pack");
  const draw = () => own((ctx.get("ui.hideAds") ? ADS : "") + (ctx.get("perf.skipOffscreen") ? "body.rbx-body " + LATER : ""));
  draw();
  ctx.watch(["ui.hideAds", "perf.skipOffscreen"], draw);

  let mode = "", body: HTMLElement | null = null, was = "";
  /** A pack made for one mode also switches Roblox's own mode class, so its pictures match. Taking the pack away puts it back. */
  const flip = () => {
    if (!body) return;
    const { classList } = body, now = classList.contains("dark-theme") ? "dark" : classList.contains("light-theme") ? "light" : "";
    if (!now) return;
    const want = mode || was || now;
    if (mode) was ||= now; else was = "";
    if (want !== now) classList.replace(`${now}-theme`, `${want}-theme`);
  };
  const wear = (p: Pack) => {
    theme(typeof p?.css === "string" ? p.css : "");
    mode = p?.mode === "light" || p?.mode === "dark" ? p.mode : "";
    flip();
  };
  let summoned = false;
  const arrange = (raw: unknown) => {
    const l = raw as Record<string, Record<string, unknown[]> | undefined> | undefined;
    if (summoned || !["sidebar", "topbar"].some((r) => ["order", "hidden", "links"].some((k) => l?.[r]?.[k]?.length))) return;
    summoned = true;
    summon("nav");
  };
  const newer = new Set<string>();
  const changed = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local") return;
    if (c[PACK]) { newer.add(PACK); wear(c[PACK].newValue as Pack); }
    if (c[LAYOUT]) arrange(c[LAYOUT].newValue);
  };
  chrome.storage.onChanged.addListener(changed);
  ctx.undo(() => chrome.storage.onChanged.removeListener(changed));
  const got = await chrome.storage.local.get([PACK, LAYOUT]);
  if (ctx.signal.aborted) return;
  if (!newer.has(PACK)) {
    const worn = got[PACK] as Pack;
    wear(worn);
    if (typeof worn?.css === "string" && !isCurrent(worn.css)) summon("renew"); // made by an older ROXTRA
  }
  arrange(got[LAYOUT]);
  ctx.each("body", (el) => { body = el; flip(); });
};
