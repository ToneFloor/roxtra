// Pure logic for the site-wide extras (content/sitemisc.ts, thumbMain.ts, richLinks.ts, presenceUi.ts). No DOM, no network.
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/{customScrollbar,customFavicon,customFont,cssfixes,richRobloxLinks}.js
// and src/content/core/xhr/intercept.js (thumbnail parameters) @4c2206d

/** A picture address ROXTRA will use in CSS: a raster/SVG data: URL, or https on rbxcdn.com / roblox.com. Never another server. */
export function safeImage(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(s)) return s;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || !/(^|\.)(rbxcdn\.com|roblox\.com)$/i.test(u.hostname)) return null;
  return u.href.replace(/["\\()]/g, (c) => encodeURIComponent(c));
}

/** A Google Fonts family from a plain name, a fonts.google.com/specimen link or a fonts.googleapis.com CSS link. */
export function googleFamily(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim();
  const link = /fonts\.google\.com\/specimen\/([^?&#/'")]+)/.exec(s) ?? /fonts\.googleapis\.com\/css2?\?(?:[^'")\s]*&)?family=([^&:;'")]+)/.exec(s);
  if (link) { try { s = decodeURIComponent(link[1]).replace(/\+/g, " "); } catch { return null; } }
  return /^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/.test(s) ? s : null;
}

export function fontCss(family: string): string {
  return `@import url("https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}&display=swap");
body.rbx-body,body.rbx-body *:not(i):not([class*='icon']){font-family:"${family}",sans-serif!important}`;
}

export type S = Record<string, boolean | string | number>;
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const hex = (v: unknown, d: string) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d;

export function scrollbarCss(s: S): string {
  const mode = s["theme.scrollbar"];
  if (mode === "theme") return `html:has(>body.dark-theme){color-scheme:dark;scrollbar-color:rgba(208,217,251,.3) transparent}html:has(>body.light-theme){color-scheme:light;scrollbar-color:rgba(27,37,75,.3) transparent}`;
  if (mode === "hidden") return `*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}`;
  if (mode !== "custom") return "";
  const w = clamp(s["theme.scrollbarWidth"], 1, 24, 8), r = clamp(s["theme.scrollbarRadius"], 0, 12, 8);
  const thumb = hex(s["theme.scrollbarThumb"], "#4f545c"), track = hex(s["theme.scrollbarTrack"], "#202124");
  // Chrome ignores ::-webkit-scrollbar once the standard properties are set, so those are for browsers without it (Firefox).
  return `@supports selector(::-webkit-scrollbar){*::-webkit-scrollbar{width:${w}px!important;height:${w}px!important}*::-webkit-scrollbar-track{background:${track}!important}*::-webkit-scrollbar-thumb{background:${thumb}!important;border-radius:${r}px!important}*::-webkit-scrollbar-corner{background:${track}}}
@supports not selector(::-webkit-scrollbar){*{scrollbar-color:${thumb} ${track}!important;scrollbar-width:${w < 10 ? "thin" : "auto"}!important}}`;
}

export function backdropCss(s: S): string {
  const css: string[] = [];
  const bg = safeImage(s["theme.background"]);
  if (bg) {
    const dim = clamp(s["theme.backgroundDim"], 0, 90, 30) / 100, blur = clamp(s["theme.backgroundBlur"], 0, 20, 0);
    css.push(`html{background:var(--color-surface-0,#fff)}html:has(>body.dark-theme){background:var(--color-surface-0,#121215)}
html body.rbx-body.rbx-body{background:transparent!important}html body.rbx-body.rbx-body :is(#wrap,.container-main,#content,.content){background-color:transparent!important}
body.rbx-body::before{content:"";position:fixed;inset:-${blur * 2}px;z-index:-1;pointer-events:none;background:linear-gradient(color-mix(in srgb,var(--color-surface-0,#121215) ${Math.round(dim * 100)}%,transparent) 0 0),url("${bg}") center/cover no-repeat${blur ? `;filter:blur(${blur}px)` : ""}}`);
  }
  const logo = safeImage(s["theme.logo"]);
  if (logo) css.push(`:is(#header,.rbx-header) :is(.icon-logo,.icon-logo-r){background:url("${logo}") center/contain no-repeat!important;-webkit-mask:none!important;mask:none!important}`);
  return css.join("\n");
}

/** The 2016-style page: grey page, white boxes (light theme only; 2016 had no dark mode). Header and buttons: retro.header / retro.flat. */
export const PAGE_2016 = `body.rbx-body.light-theme,body.rbx-body.light-theme :is(#wrap,.container-main,.content){background-color:#e3e3e3!important}
body.rbx-body.light-theme :is(.section-content,.game-home-page-container>div,.profile-about,.group-details .section){background-color:#fff!important;border-radius:0!important;box-shadow:0 1px 4px rgba(25,25,25,.3)}
body.rbx-body.light-theme{font-family:"Source Sans Pro","Segoe UI",Helvetica,Arial,sans-serif}`;

export const SITE_FIXES = `a[data-testid="section-header-title-subtitle-container"]{width:fit-content!important;max-width:100%}
.slide-item-name.games.font-title{line-height:normal!important}
.cart-item-container .rm-item-btn-container.icon-actions-clear-sm button{width:18px;height:18px}
#navbar-stream.navbar-stream.notification-margins{margin-left:0!important;margin-right:0!important}
:is(.profile-favorite-experiences,.profile-experiences) .css-1jynqc0-carouselContainer{height:250px!important}
:is(.profile-favorite-experiences,.profile-experiences) .css-1i465w8-carousel{height:250px!important;box-sizing:content-box!important;padding-block:8px!important;margin-block:-8px!important}`;

// ── thumbnail backgrounds / profile frames ──
const THUMB_HOST = "thumbnails.roblox.com";
export function isThumbUrl(url: string, base = "https://www.roblox.com"): boolean {
  try { return new URL(url, base).hostname === THUMB_HOST; } catch { return false; }
}
export function thumbUrl(url: string, noBg: boolean, noFrame: boolean): string {
  if ((!noBg && !noFrame) || !isThumbUrl(url)) return url;
  const u = new URL(url, "https://www.roblox.com");
  if (noBg) u.searchParams.set("includeBackground", "false");
  if (noFrame) u.searchParams.set("includeProfileFrame", "false");
  return u.href;
}
export function thumbBody(body: unknown, noBg: boolean, noFrame: boolean): unknown {
  if (typeof body !== "string" || (!noBg && !noFrame)) return body;
  try {
    const data = JSON.parse(body) as unknown;
    for (const r of Array.isArray(data) ? data : [data]) {
      if (!r || typeof r !== "object") continue;
      if (noBg) (r as Record<string, unknown>).includeBackground = false;
      if (noFrame) (r as Record<string, unknown>).includeProfileFrame = false;
    }
    return JSON.stringify(data);
  } catch { return body; }
}

// ── rich Roblox links ──
export type LinkType = "group" | "user" | "place" | "asset" | "bundle";
const TYPES: Record<string, LinkType> = { groups: "group", communities: "group", users: "user", games: "place", catalog: "asset", bundles: "bundle" };
/** Only a link whose visible text IS the address (a pasted link) becomes a pill; a named link keeps its words. */
export function richLink(text: string, href: string, rawHref: string): { type: LinkType; id: number } | null {
  const t = text.trim();
  if (!t || (t !== href && t !== rawHref)) return null;
  let u: URL;
  try { u = new URL(href); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname !== "roblox.com" && !u.hostname.endsWith(".roblox.com")) return null;
  const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(groups|communities|users|games|catalog|bundles)\/(\d{1,19})(?:\/|$)/i.exec(u.pathname);
  const id = m ? Number(m[2]) : 0;
  return m && Number.isSafeInteger(id) && id > 0 ? { type: TYPES[m[1].toLowerCase()], id } : null;
}

// ── presence ──
export type Presence = "" | "offline" | "studio";
export const wantedPresence = (s: S): Presence => s["presence.offline"] === true ? "offline" : s["presence.studio"] === true ? "studio" : "";
/** What to do given the switch and what the user approved in the page (approval is per account). */
export function presenceStep(wanted: Presence, ok: { mode?: string; uid?: number } | undefined, uid: number | null): "clear" | "ask" | "run" | "none" {
  if (!wanted) return ok ? "clear" : "none";
  if (!uid) return "none";
  if (ok && ok.uid !== uid) return "clear"; // another account signed in: stop, then ask again on the next load
  return ok?.mode === wanted ? "run" : "ask";
}
