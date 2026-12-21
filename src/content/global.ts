// Runs on every www.roblox.com page at document_start so theming applies before first paint.
// Everything here is pure CSS generated from settings: no observers, no timers, no network.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { injectStyle } from "../shared/dom";

// Guess: the notification-tray, phone-number and desktop-app selectors below come from the RoSeal feature list, not from a live page check.
// Each is an exact id/class or a narrow name match, so a wrong one hides nothing. Re-check them on the live site when Roblox changes the markup.
// (Same selectors as before, written shorter for core's byte budget: :is() of classes/attributes keeps the specificity.)
const ADS = `.ads-container,.abp,.abp-container,.ad-slot,[id^=Skyscraper-Abp],[id^=Leaderboard-Abp],[id^=Footer-Abp],.game-ads-container,.profile-ads-container,.sdk-ad,.rbx-ad,.ad-container,` +
  `#notification-stream-popover :is([class*=advertis i],[class*=sponsor i],.ad-container)`;
const UPSELLS = `#verificationUpsell-container,#phoneVerificationUpsell-container,#contactMethodPrompt-container,#top-app-banner,.premium-upsell,` +
  `[id*=phoneUpsell i],[id*=phone-upsell i],[class*=phone-upsell i],[class*=phoneUpsell i],[data-testid*=phone-upsell i],` +
  `#desktop-app-banner,.desktop-app-banner,[id*=app-banner i],[class*=app-banner i],[data-testid*=desktop-app-banner i]`;
const CHAT = "#chat-container,.chat-container";
// Sidebar promo (Roblox's Navigation bundle, 2026-12-17): the last item of the left menu is
// <li><a href=<campaign> class="flex"><img class="width-full radius-medium" alt="Giftsplosion"></a></li>. The bare class "flex"
// is unique to it (menu links carry several utility classes). No :has(): the empty <li> stays (one list gap).
const PROMO = `#left-navigation-container li>a[class="flex"],#left-navigation-container li>a>img.width-full.radius-medium`;

const hexOk = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

function buildCss(s: Settings): string {
  const css: string[] = [];
  const BODY = "body.rbx-body";

  if (s["theme.amoled"]) {
    css.push(`${BODY}.dark-theme{--color-surface-0:#000;--color-surface-100:#0a0a0b;--color-surface-200:#101012;--color-surface-300:#18181b;--color-common-navigation-bar:#000}
${BODY}.dark-theme,${BODY}.dark-theme #wrap,${BODY}.dark-theme .content,${BODY}.dark-theme .container-main{background-color:#000!important}`);
  }

  if (s["theme.accentOn"] && hexOk(s["theme.accent"])) {
    const a = s["theme.accent"];
    css.push(`${BODY}{--rx-accent:${a};--rx-accent-on:#fff;--color-system-emphasis:${a};--color-action-emphasis-background:${a};--color-action-emphasis-border:${a};--color-selection-start:${a};--color-selection-end:${a};--color-content-link:${a}}
${BODY} :is(.btn-primary-md,.btn-cta-md,.btn-growth-md){background-color:${a}!important;border-color:${a}!important}`);
  }

  const round = s["theme.roundness"];
  if (round === "square" || round === "sharp" || round === "round") {
    const r = round === "square" ? "0" : round === "sharp" ? "2px" : "18px";
    css.push(`${BODY}{--rx-radius:${r}}
${BODY} :is(.btn-primary-md,.btn-secondary-md,.btn-control-md,.btn-cta-md,.btn-growth-md,.game-card-thumb-container,.thumbnail-2d-container,.card,.rbx-tab,.modal-content),${BODY} input,${BODY} textarea{border-radius:${r}!important}`);
    // "Square" is the old retro look: it also squares the controls the milder shapes leave alone
    if (round === "square") css.push(`${BODY} :is(.input-field,.form-control,select,.dropdown-menu,.popover,.navbar-search,.section-content,.game-card-thumb,img.game-card-thumb,.rx-lay-panel,[class*='radius-']){border-radius:0!important}`);
  }

  const font = s["theme.font"];
  const family = font === "system" ? 'system-ui,-apple-system,"Segoe UI",sans-serif'
    : font === "verdana" ? 'Verdana,Tahoma,"Segoe UI",sans-serif'
    : font === "mono" ? "ui-monospace,Consolas,monospace" : "";
  if (family) css.push(`${BODY},${BODY} *:not(i):not([class*='icon']){font-family:${family}!important}`);

  const w = Number(s["layout.width"]);
  if (w && w !== 100) css.push(`${BODY} .content,${BODY} .container-main>.content{max-width:${Math.round(1040 * w / 100)}px!important}`);

  if (s["perf.reduceMotion"]) {
    css.push(`*,::before,::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}`);
  }
  // Setting-gated stylesheets (src/content/css/*.css, build.mjs lazyCss), pulled in only while on. @import must come first in the sheet, hence unshift.
  // "Smoother animations" (motion.css) is off while "Reduce animations" is on. classicicons/lighter/robuxbonus: RoGold ports (docs/port/ROGOLD-PORT-LOG.md).
  // hide.* (RoValra ports): one sheet keyed on html[data-rx-hide~=<name>]
  const hide = Object.keys(s).filter((k) => k.startsWith("hide.") && s[k]).map((k) => k.slice(5)).join(" ");
  document.documentElement.dataset.rxHide = hide;
  for (const [on, f] of [[!s["perf.reduceMotion"] && s["ui.smoothMotion"], "motion"], [s["ui.classicPlaceIcons"], "classicicons"], [s["perf.lighter"], "lighter"], [s["ui.hideRobuxBonus"], "robuxbonus"], [hide, "hide"]]) {
    if (on) css.unshift(`@import"${chrome.runtime.getURL(`content/${f}.css`)}";`);
  }
  if (s["perf.skipOffscreen"]) {
    // Long list/carousel sections render lazily. contain-intrinsic-size keeps the scrollbar stable.
    // Never the generic `.section`: it wraps whole pages, and content-visibility makes it the containing block of
    // fixed children (the Communities list then drew on top of the group header).
    css.push(`${BODY} .container-list,${BODY} .game-home-page-container>div,${BODY} [data-testid=home-page-game-grid]{content-visibility:auto;contain-intrinsic-size:auto 320px}`);
  }

  if (s["ui.hideAds"]) css.push(`${ADS}{display:none!important}`);
  if (s["ui.hideUpsells"]) css.push(`${UPSELLS}{display:none!important}`);
  if (s["ui.hideChat"]) css.push(`${CHAT}{display:none!important}`);
  if (s["ui.hideSidebarPromo"]) css.push(`${PROMO}{display:none!important}`);

  const custom = s["adv.customCss"];
  if (typeof custom === "string" && custom.trim()) css.push(custom);
  return css.join("\n");
}

// Sidebar modes, top-bar extras and game-list options (RoGold ports): the lazy module content/bars.js (src/content/bars.ts), imported only
// while one of the bar.* / list.* settings is on (all default off). It reads and watches the settings itself; a second import is a no-op.
const apply = (s: Settings) => {
  injectStyle("roxtra-global", buildCss(s));
  if (Object.keys(s).some((k) => /^(bar|list)\./.test(k) && s[k])) import(chrome.runtime.getURL("content/bars.js")).catch(String);
  if (s["look.style"] !== "off") import(chrome.runtime.getURL("content/looks.js")).catch(String); // full restyle (content/looks.ts)
  // site-wide extras (content/sitemisc.ts): a local file, it reads and watches the settings itself; a second import is a no-op
  import(chrome.runtime.getURL("content/sitemisc.js")).catch(String);
};

loadSettings().then(apply);
watchSettings(apply);



// Theme pack: CSS compiled and checked by the settings UI (shared/themePack.ts), stored under roxtra.themeCss, injected as is.
// Its style element follows roxtra-global (its read is queued after the settings read), so a pack wins over the accent/font/corner
// settings on equal specificity; AMOLED (more specific) and !important custom CSS still win. A light-only or dark-only pack also
// swaps Roblox's body theme classes, so Roblox's own light/dark images match it (a reload restores them after removal).
type Pack = { css: string; mode: string } | undefined;
const PACK = "roxtra.themeCss";
function pack(v: Pack) {
  const m = v?.mode;
  injectStyle("roxtra-pack", v?.css ?? "");
  // only light-theme/dark-theme: Roblox's mode rules hang off those (color-mode-* is earlier in its CSS and loses to them)
  const flip = () => document.body.classList.replace((m == "dark" ? "light" : "dark") + "-theme", m + "-theme");
  if (m) document.body ? flip() : addEventListener("DOMContentLoaded", flip);
}
chrome.storage.local.get(PACK).then((g) => pack(g[PACK] as Pack));
chrome.storage.onChanged.addListener((c) => { if (c[PACK]) pack(c[PACK].newValue as Pack); });
