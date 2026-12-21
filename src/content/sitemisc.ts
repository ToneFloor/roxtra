// Site-wide extras (lazy content/sitemisc.js, imported by global.ts): scrollbar, favicon, Google font, page background and logo,
// 2016 page, small site fixes, login page warning, your verified badge, headshot backgrounds / frames, rich links, presence.
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/{customScrollbar,customFavicon,customFont,customRobloxBanner,cssfixes}.js,
// scamprevention/loginBanner.js @4c2206d (the login wording and the badge mark are ROXTRA's own)
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { metaViewerId } from "../shared/session";
import { backdropCss, fontCss, googleFamily, PAGE_2016, safeImage, scrollbarCss, SITE_FIXES, wantedPresence } from "../shared/sitemisc";

const lazy = (f: string) => import(/* @vite-ignore */ chrome.runtime.getURL(f)).catch(String);
const path = () => location.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "");

// ── favicon ──
const ICON_LINKS = 'link[rel~="icon" i],link[rel="shortcut icon" i],link[rel="apple-touch-icon" i]';
let stash: Element[] = [];
function favicon(url: string | null): void {
  const mine = document.getElementById("rx-favicon") as HTMLLinkElement | null;
  if (!url) { if (mine) { mine.remove(); document.head.append(...stash.splice(0)); } return; }
  for (const l of document.querySelectorAll(ICON_LINKS)) if (l.id !== "rx-favicon") { stash.push(l); l.remove(); }
  const link = mine ?? h("link", { id: "rx-favicon", rel: "icon" });
  if (link.getAttribute("href") !== url) link.setAttribute("href", url);
  if (!link.isConnected) document.head.append(link);
}

// ── login page warning ──
async function loginNotice(on: boolean): Promise<void> {
  const have = document.getElementById("rx-login-note");
  if (!on) { have?.remove(); return; }
  if (have || !/^\/(login|newlogin)\b/i.test(path()) || location.hostname !== "www.roblox.com") return;
  const host = await waitFor<HTMLElement>(".login-content-wrapper,#login-base .login-container,.login-container", 20_000);
  if (!host || document.getElementById("rx-login-note")) return;
  injectStyle("rx-login-style", `#rx-login-note{margin:0 0 16px;padding:12px 16px;border:2px solid var(--rx-brand);border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text-strong);font:14px/1.45 var(--rx-font);text-align:left}#rx-login-note b{display:block;margin-bottom:4px;font-size:15px}`);
  host.prepend(h("div", { id: "rx-login-note", role: "note" }, h("b", null, "Check before you type your password"),
    "The address bar should read www.roblox.com. ROXTRA adds this box only on that site, so a copy of this page at another address will not have it. Never paste a cookie, code or script that someone sent you."));
}

// ── your verified badge in the menu and top bar ──
const NAME_SPOTS = '#left-navigation-container nav>ul>li:first-child>a[href$="/users/profile"]>div,#header li.age-bracket-label .age-bracket-label-username';
let badgeAsked = false;
function markName(el: Element): void {
  if (el.querySelector(":scope>.rx-vmark")) return;
  const mark = h("span", { class: "rx-vmark", title: "Verified badge", role: "img", "aria-label": "Verified badge" });
  mark.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M4 1h8l3 3v8l-3 3H4l-3-3V4z"/><path fill="none" stroke="var(--rx-surface-0)" stroke-width="2" d="M4.5 8.2l2.3 2.3 4.7-4.8"/></svg>';
  el.append(mark);
}
async function badge(on: boolean): Promise<void> {
  if (!on) { badgeAsked = false; document.querySelectorAll(".rx-vmark").forEach((n) => n.remove()); return; }
  const uid = metaViewerId();
  if (!uid || badgeAsked) return;
  if (!await waitFor(NAME_SPOTS, 15_000) || badgeAsked) return;
  badgeAsked = true;
  const KEY = "rx.verified";
  let c = (await chrome.storage.local.get(KEY))[KEY] as { uid: number; v: boolean; at: number } | undefined;
  if (!c || c.uid !== uid || Date.now() - c.at > 86_400_000) {
    const u = await rbx<{ hasVerifiedBadge?: boolean }>(`https://users.roblox.com/v1/users/${uid}`, { ttl: 600_000, retry429: false }).catch(() => null);
    if (!u) return;
    c = { uid, v: u.hasVerifiedBadge === true, at: Date.now() };
    await chrome.storage.local.set({ [KEY]: c });
  }
  if (!c.v) return;
  injectStyle("rx-vmark-style", `.rx-vmark{display:inline-block;margin-left:4px;vertical-align:-2px;color:var(--rx-text-strong);line-height:0}`);
  document.querySelectorAll(NAME_SPOTS).forEach(markName);
}

// ── headshot backgrounds / profile frames: a page-world script rewrites Roblox's own thumbnail requests ──
let thumbs = "";
function thumbScript(s: Settings): void {
  const bg = s["theme.noThumbBackground"] === true, frame = s["theme.noProfileFrame"] === true;
  const want = bg || frame ? `${+bg}${+frame}` : "";
  if (want === thumbs) return;
  thumbs = want;
  const tag = h("script", { src: chrome.runtime.getURL("content/thumb-main.js"), "data-bg": bg ? "1" : "0", "data-frame": frame ? "1" : "0" });
  tag.onload = () => tag.remove();
  (document.head ?? document.documentElement).append(tag);
}

let links = false, presence = false;
function apply(s: Settings): void {
  const family = s["theme.font"] === "google" ? googleFamily(s["theme.googleFont"]) : null;
  injectStyle("rx-gfont", family ? fontCss(family) : "");
  injectStyle("rx-sitemisc", [scrollbarCss(s), backdropCss(s), s["retro.page2016"] ? PAGE_2016 : "", s["ui.siteFixes"] ? SITE_FIXES : ""].filter(Boolean).join("\n"));
  thumbScript(s);
  const ready = () => {
    favicon(safeImage(s["theme.favicon"]));
    void loginNotice(s["ui.loginNotice"] === true);
    void badge(s["ui.verifiedBadge"] === true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", ready, { once: true }); else ready();
  if (!links && s["ui.richLinks"] === true && /^\/(users|communities|groups|games|catalog|bundles|game-pass|library)\//i.test(path())) { links = true; void lazy("content/richlinks.js"); }
  // the presence module also undoes what it did, so it loads while a switch is on or an earlier approval is still stored
  if (!presence) void chrome.storage.local.get("roxtra.presence").then((g) => {
    if (!presence && (wantedPresence(s) || g["roxtra.presence"])) { presence = true; void lazy("content/presence-ui.js"); }
  });
}

void loadSettings().then(apply);
watchSettings(apply);
