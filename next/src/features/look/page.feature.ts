// The few things every page needs with default settings: no ads, long lists drawn when they come near, the user's theme pack.
// It also starts the menu and top bar layout, but only for someone who saved one.
import { readKeys, report, watchKeys, type Feature, type Start } from "../../core";
import { door } from "./door.shared";
import { isCurrent, PACK_CSS_KEY as PACK } from "./pack/stored";
import { sheet } from "./sheet";

export const feature: Feature = { on: "always", pages: "*", when: "now" };

// Guess: the notification, phone and app-banner names come from other extensions' lists, not from a live page. A wrong one hides nothing.
const ADS = ".ads-container,.abp,.abp-container,.ad-slot,[id^=Skyscraper-Abp],[id^=Leaderboard-Abp],[id^=Footer-Abp],.game-ads-container,.profile-ads-container,.sdk-ad,.rbx-ad,.ad-container," +
  "#notification-stream-popover :is([class*=advertis i],[class*=sponsor i]){display:none!important}";
// Never the plain `.section`: it wraps whole pages, and this makes it the frame of everything fixed inside it
const LATER = "body.rbx-body :is(.container-list,.game-home-page-container>div,[data-testid=home-page-game-grid]){content-visibility:auto;contain-intrinsic-size:auto 320px}";

type Pack = { css?: unknown; mode?: unknown } | undefined;
const LAYOUT = "roxtra.layout";

export const start: Start = async (ctx) => {
  const own = sheet(ctx, "roxtra-page"), theme = sheet(ctx, "roxtra-pack");
  const draw = () => own((ctx.get("ui.hideAds") ? ADS : "") + (ctx.get("perf.skipOffscreen") ? LATER : ""));
  draw();
  ctx.watch(["ui.hideAds", "perf.skipOffscreen"], draw);

  let mode = "", body: HTMLElement | null = null, was = "", ours = "", flips = 0;
  /** A pack made for one mode also switches Roblox's own mode class, so its pictures match. Taking the pack away puts it back.
   *  Some pages write their class again after they start: then it is switched again, but never in an endless fight. */
  const flip = () => {
    if (!body) return;
    const { classList } = body, now = /(?:^|\s)(dark|light)-theme(?!\S)/.exec(classList.value)?.[1];
    if (!now) return;
    if (mode && now !== ours) was = now; // Roblox's own choice, also a newer one
    const want = mode || was || now;
    if (!mode) was = "";
    ours = mode;
    if (want !== now && (!mode || flips++ < 20)) classList.replace(`${now}-theme`, `${want}-theme`);
  };
  const again = new MutationObserver(flip);
  ctx.undo(() => again.disconnect());
  const follow = () => {
    again.disconnect(); flips = 0;
    flip();
    if (mode && body) again.observe(body, { attributes: true, attributeFilter: ["class"] }); // this one element, and only while such a pack is worn
  };
  const wear = (p: Pack) => {
    theme(typeof p?.css === "string" ? p.css : "");
    mode = ["light", "dark"].includes(p?.mode as string) ? p?.mode as string : "";
    follow();
  };
  let nav: Promise<void> | null = null;
  door.nav = () => nav ??= import("./nav/nav").then((m) => m.start(ctx));
  ctx.undo(() => { door.nav = null; });
  const arrange = (raw: unknown) => {
    const l = raw as Record<string, Record<string, unknown[]> | undefined> | undefined;
    if (["sidebar", "topbar"].some((r) => ["order", "hidden", "links"].some((k) => l?.[r]?.[k]?.length))) door.nav?.().catch((e) => { nav = null; report("layout", e); });
  };
  let newer = false;
  ctx.undo(watchKeys([PACK], (c) => { newer = true; wear(c[PACK] as Pack); }));
  ctx.undo(watchKeys([LAYOUT], (c) => arrange(c[LAYOUT])));
  const got = await readKeys([PACK, LAYOUT]), worn = got[PACK] as Pack;
  if (ctx.signal.aborted) return;
  if (!newer) wear(worn);
  arrange(got[LAYOUT]);
  ctx.each("body", (el) => { body = el; follow(); });
  if (typeof worn?.css === "string" && !isCurrent(worn.css)) await (await import("./pack/store")).renew(); // made by an older ROXTRA
};
