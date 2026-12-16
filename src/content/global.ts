// Runs on every www.roblox.com page at document_start so theming applies before first paint.
// Everything here is pure CSS generated from settings: no observers, no timers, no network.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { injectStyle } from "../shared/dom";

const ADS = [".ads-container", ".abp", ".abp-container", ".ad-slot", "[id^='Skyscraper-Abp']", "[id^='Leaderboard-Abp']",
  "[id^='Footer-Abp']", ".game-ads-container", ".profile-ads-container", ".sdk-ad", ".rbx-ad", ".ad-container"].join(",");
const UPSELLS = ["#verificationUpsell-container", "#phoneVerificationUpsell-container", "#contactMethodPrompt-container",
  "#top-app-banner", ".premium-upsell"].join(",");
const CHAT = "#chat-container, .chat-container";

const hexOk = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

function buildCss(s: Settings): string {
  const css: string[] = [];
  const BODY = "body.rbx-body";

  if (s["theme.amoled"]) {
    css.push(`
${BODY}.dark-theme{--color-surface-0:#000;--color-surface-100:#0a0a0b;--color-surface-200:#101012;--color-surface-300:#18181b;--color-common-navigation-bar:#000}
${BODY}.dark-theme,${BODY}.dark-theme #wrap,${BODY}.dark-theme .content,${BODY}.dark-theme .container-main{background-color:#000!important}`);
  }

  if (s["theme.accentOn"] && hexOk(s["theme.accent"])) {
    const a = s["theme.accent"];
    css.push(`
${BODY}{--rx-accent:${a};--rx-accent-on:#fff;--color-system-emphasis:${a};--color-action-emphasis-background:${a};--color-action-emphasis-border:${a};
--color-selection-start:${a};--color-selection-end:${a};--color-content-link:${a}}
${BODY} .btn-primary-md,${BODY} .btn-cta-md,${BODY} .btn-growth-md{background-color:${a}!important;border-color:${a}!important}`);
  }

  const round = s["theme.roundness"];
  if (round === "sharp" || round === "round") {
    const r = round === "sharp" ? "2px" : "18px";
    css.push(`${BODY}{--rx-radius:${r}}
${BODY} .btn-primary-md,${BODY} .btn-secondary-md,${BODY} .btn-control-md,${BODY} .btn-cta-md,${BODY} .btn-growth-md,
${BODY} .game-card-thumb-container,${BODY} .thumbnail-2d-container,${BODY} .card,${BODY} .rbx-tab,${BODY} input,${BODY} textarea,${BODY} .modal-content{border-radius:${r}!important}`);
  }

  const font = s["theme.font"];
  if (font === "system") css.push(`${BODY},${BODY} *:not(i):not([class*='icon']){font-family:system-ui,-apple-system,"Segoe UI",sans-serif!important}`);
  if (font === "mono") css.push(`${BODY},${BODY} *:not(i):not([class*='icon']){font-family:ui-monospace,Consolas,monospace!important}`);

  const w = Number(s["layout.width"]);
  if (w && w !== 100) css.push(`${BODY} .content,${BODY} .container-main>.content{max-width:${Math.round(1040 * w / 100)}px!important}`);

  if (s["perf.reduceMotion"]) {
    css.push(`*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}`);
  }
  if (s["perf.skipOffscreen"]) {
    // Long list/carousel sections render lazily. contain-intrinsic-size keeps the scrollbar stable.
    // Never the generic `.section`: it wraps whole pages, and content-visibility makes it the containing block of
    // fixed children (the Communities list then drew on top of the group header).
    css.push(`${BODY} .container-list,${BODY} .game-home-page-container>div,${BODY} [data-testid='home-page-game-grid']{content-visibility:auto;contain-intrinsic-size:auto 320px}`);
  }
  if (s["perf.lowPowerThumbs"]) css.push(`img{content-visibility:auto}`);

  if (s["ui.hideAds"]) css.push(`${ADS}{display:none!important}`);
  if (s["ui.hideUpsells"]) css.push(`${UPSELLS}{display:none!important}`);
  if (s["ui.hideChat"]) css.push(`${CHAT}{display:none!important}`);

  const custom = s["adv.customCss"];
  if (typeof custom === "string" && custom.trim()) css.push(custom);
  return css.join("\n");
}

const apply = (s: Settings) => injectStyle("roxtra-global", buildCss(s));

loadSettings().then(apply);
watchSettings(apply);
