// ROXTRA visual tokens: ONE small set of CSS custom properties for every in-page panel, derived from Roblox's own theme
// tokens so light/dark follows the user's Roblox theme (`body.light-theme` / `body.dark-theme`) with no JS.
// Shipped once as content/theme.css (build.mjs): the manifest injects it with core on every roblox.com page, and the extension pages
// that draw ROXTRA UI link it. No bundle imports this file at run time.
// Tokens sit on `body` (specificity 0,0,1) so the user's own accent (global.ts sets `--rx-accent` on `body.rbx-body`) still wins.
// Design notes and the contrast numbers: docs/port/DESIGN.md (checked by test/unit/theme.test.mjs).

/** Brand red (logo, wordmark, focus ring of ROXTRA actions, small badges). Two tones because no single red passes AA on both themes. */
export const BRAND = { light: "#c8161d", dark: "#ff6b63", onLight: "#ffffff", onDark: "#121215" } as const;
/** Semantic tones: text-safe (>= 4.5:1 on every Roblox surface of the theme). gain / loss / warning. */
export const SEMANTIC = {
  pos: { light: "#17703a", dark: "#4cc274" },
  neg: { light: "#a8231b", dark: "#ff8a80" },
  warn: { light: "#8a5a00", dark: "#e5a823" },
} as const;
/** Roblox surfaces the tokens sit on (values measured on the live site, both themes). */
export const SURFACES = { light: ["#ffffff", "#f7f7f8"], dark: ["#121215", "#191a1f", "#202227", "#272930"] } as const;

/** Motion spec. Durations in ms, easings as CSS. The same values are exposed to CSS as --rx-dur-1/2/3, --rx-ease, --rx-ease-out. */
export const MOTION = { fast: 120, base: 180, slow: 240, ease: "cubic-bezier(.2,0,0,1)", easeOut: "cubic-bezier(.4,0,1,1)" } as const;

const FONT = `"Builder Sans","Helvetica Neue",Helvetica,Arial,"Segoe UI",sans-serif`;

export const THEME_CSS = `
body{
--rx-font:${FONT};
--rx-surface-0:var(--color-surface-0,#fff);--rx-surface-1:var(--color-surface-100,#f7f7f8);--rx-surface-2:var(--color-surface-200,#fff);--rx-surface-3:color-mix(in srgb,var(--color-content-emphasis,#202227) 7%,var(--color-surface-100,#f7f7f8));/* Roblox surface-300 equals surface-100 in light, so derive a visible inset tone */
--rx-text:var(--color-content-default,#494d5a);--rx-text-strong:var(--color-content-emphasis,#202227);--rx-text-muted:var(--color-content-muted,#5d6275);
--rx-line:var(--color-stroke-default,rgba(0,0,0,.12));--rx-line-strong:var(--color-stroke-emphasis,rgba(0,0,0,.2));
--rx-hover:var(--color-state-hover,rgba(0,0,0,.06));--rx-press:var(--color-state-press,rgba(0,0,0,.1));
--rx-emph:var(--rx-accent,var(--rx-text-strong));--rx-link:var(--rx-text-strong);
--rx-primary:var(--rx-accent,var(--color-action-sub-emphasis-background,#202227));--rx-on-primary:var(--rx-accent-on,var(--color-action-sub-emphasis-foreground,#f7f7f8));
--rx-brand:${BRAND.light};--rx-on-brand:${BRAND.onLight};
--rx-pos:${SEMANTIC.pos.light};--rx-neg:${SEMANTIC.neg.light};--rx-warn:${SEMANTIC.warn.light};
--rx-on-pos:#fff;--rx-on-neg:#fff;--rx-on-warn:#fff;
--rx-pos-soft:color-mix(in srgb,var(--rx-pos) 10%,transparent);--rx-neg-soft:color-mix(in srgb,var(--rx-neg) 10%,transparent);--rx-warn-soft:color-mix(in srgb,var(--rx-warn) 12%,transparent);
--rx-shadow-1:0 1px 2px rgba(0,0,0,.1);--rx-shadow-2:0 8px 24px rgba(0,0,0,.16);--rx-scrim:var(--color-common-scrim,rgba(10,10,14,.5));
--rx-r1:6px;--rx-r2:8px;--rx-r3:var(--rx-radius,12px);--rx-pill:999px;
--rx-s1:4px;--rx-s2:8px;--rx-s3:12px;--rx-s4:16px;--rx-s5:24px;
--rx-dur-1:${MOTION.fast}ms;--rx-dur-2:${MOTION.base}ms;--rx-dur-3:${MOTION.slow}ms;--rx-ease:${MOTION.ease};--rx-ease-out:${MOTION.easeOut};
}
body.dark-theme{
--rx-surface-0:var(--color-surface-0,#121215);--rx-surface-1:var(--color-surface-100,#191a1f);--rx-surface-2:var(--color-surface-200,#202227);
--rx-surface-3:color-mix(in srgb,var(--rx-text-strong) 7%,var(--rx-surface-1));
--rx-text:var(--color-content-default,#d5d7dd);--rx-text-strong:var(--color-content-emphasis,#f7f7f8);--rx-text-muted:var(--color-content-muted,#bcbec8);
--rx-line:var(--color-stroke-default,rgba(255,255,255,.12));--rx-line-strong:var(--color-stroke-emphasis,rgba(255,255,255,.2));
--rx-hover:var(--color-state-hover,rgba(255,255,255,.08));--rx-press:var(--color-state-press,rgba(255,255,255,.12));
--rx-on-pos:#121215;--rx-on-neg:#121215;--rx-on-warn:#121215;--rx-brand:${BRAND.dark};--rx-on-brand:${BRAND.onDark};--rx-pos:${SEMANTIC.pos.dark};--rx-neg:${SEMANTIC.neg.dark};--rx-warn:${SEMANTIC.warn.dark};--rx-shadow-1:0 1px 2px rgba(0,0,0,.5);--rx-shadow-2:0 8px 24px rgba(0,0,0,.55)}
@media (prefers-color-scheme:dark){body:not(.light-theme):not(.dark-theme){
--rx-surface-0:#121215;--rx-surface-1:#191a1f;--rx-surface-2:#202227;--rx-surface-3:#272930;--rx-text:#d5d7dd;--rx-text-strong:#f7f7f8;--rx-text-muted:#bcbec8;
--rx-line:rgba(255,255,255,.12);--rx-line-strong:rgba(255,255,255,.2);--rx-hover:rgba(255,255,255,.08);--rx-press:rgba(255,255,255,.12);
--rx-primary:#f7f7f8;--rx-on-primary:#202227;--rx-on-pos:#121215;--rx-on-neg:#121215;--rx-on-warn:#121215;--rx-brand:${BRAND.dark};--rx-on-brand:${BRAND.onDark};--rx-pos:${SEMANTIC.pos.dark};--rx-neg:${SEMANTIC.neg.dark};--rx-warn:${SEMANTIC.warn.dark}}}
@media (prefers-reduced-motion:reduce){body{--rx-dur-1:0ms;--rx-dur-2:0ms;--rx-dur-3:0ms}}
@keyframes rx-spin{to{transform:rotate(360deg)}}
@keyframes rx-fade-in{from{opacity:0}}
@keyframes rx-pop-in{from{opacity:0;transform:translateY(6px) scale(.98)}}
@keyframes rx-toast-in{from{opacity:0;transform:translateX(-50%) translateY(8px)}}
@media (prefers-reduced-motion:reduce){[id^="rx-"] *,[class*="rx-"]{animation:none!important}}
/* exit (dom.ts closeAnimated): fade + small slide/scale on the exit easing; the individual translate/scale properties compose with a transform the element already has (centred toasts) */
.rx-closing{animation:none!important;pointer-events:none!important;opacity:0!important;translate:0 6px!important;scale:.98!important;transition:opacity var(--rx-dur-2,180ms) var(--rx-ease-out,cubic-bezier(.4,0,1,1)),translate var(--rx-dur-2,180ms) var(--rx-ease-out,cubic-bezier(.4,0,1,1)),scale var(--rx-dur-2,180ms) var(--rx-ease-out,cubic-bezier(.4,0,1,1))!important}
.rx-closing.rx-closing-bd{translate:none!important;scale:none!important}
/* collapsible (grid-template-rows 0fr to 1fr): <div class="rx-co"><div class="rx-co-in">content</div></div>. Closed = [hidden], .rx-shut, or inside a .rx-min parent. Only this box changes height: build it already closed and nothing animates on load. */
.rx-co{display:grid;grid-template-rows:1fr;transition:grid-template-rows var(--rx-dur-3) var(--rx-ease),visibility 0s}
.rx-co>.rx-co-in{min-height:0;overflow:hidden}
.rx-co[hidden],.rx-co.rx-shut,.rx-min>.rx-co{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows var(--rx-dur-2) var(--rx-ease-out),visibility 0s linear var(--rx-dur-2)}
/* Section header (shared/sectionHead.ts), one for every ROXTRA section in a Roblox page: Roblox's own section title
   (20px/700, measured on the profile's container-header h2), the ROXTRA mark, actions right, a quiet settings button. */
.rx-sec-head{display:flex;align-items:center;gap:var(--rx-s2);flex-wrap:wrap;min-height:32px;margin:0 0 var(--rx-s3)}
.rx-sec-head>h2{margin:0;font:700 20px/1.2 var(--rx-font);color:var(--rx-text-strong);letter-spacing:0;text-transform:none}
.rx-sec-sp{flex:1 1 auto}
/* !important: section stylesheets style every button under their id (#rx-servers button ...), which must not reach this one */
.rx-sec-head>.rx-sec-icon{display:inline-grid!important;place-items:center;flex:none;width:32px!important;height:32px!important;padding:0!important;border:0!important;border-radius:var(--rx-r2)!important;background:none!important;color:var(--rx-text-muted)!important;cursor:pointer}
.rx-sec-head>.rx-sec-icon:hover{background:var(--rx-hover)!important;color:var(--rx-text-strong)!important}
/* Tags, chips and pills: one geometry everywhere. Sentence case, normal weight, no letter-spacing (the shouty
   uppercase style read as machine-made). line-height 1 + flex centring puts the letters exactly mid-tag: Builder Sans
   has the same space above its capitals as below its baseline (measured live 2026-12-16: 5px/5px in an 18px tag, was
   2px/3.5px). Colours stay per tag. */
:is(.rx-chip,.rx-pill,.rx-gx-chip,.rx-gx-pill,.rx-rv-chip,.rx-gs-chip,.rx-ev-chip,.rx-utag,.rx-playtime-chip,.rx-chip-new,.rx-banned-tag,.rx-tg,.rx-tag){display:inline-flex!important;align-items:center!important;justify-content:center;gap:4px;box-sizing:border-box;min-height:calc(1em + 8px);padding-top:0!important;padding-bottom:0!important;line-height:1!important;letter-spacing:0!important;text-transform:none!important;font-weight:600!important;vertical-align:middle;white-space:nowrap}
/* <details> in ROXTRA panels: the content box slides open and shut where ::details-content is supported (otherwise it just toggles) */
[id^="rx-"] details{interpolate-size:allow-keywords}
[id^="rx-"] details::details-content{height:0;overflow:hidden;transition:height var(--rx-dur-3) var(--rx-ease),content-visibility var(--rx-dur-3) allow-discrete}
[id^="rx-"] details[open]::details-content{height:auto}
.rx-closing-bd>*{translate:0 8px;scale:.98;transition:translate var(--rx-dur-2,180ms) var(--rx-ease-out,cubic-bezier(.4,0,1,1)),scale var(--rx-dur-2,180ms) var(--rx-ease-out,cubic-bezier(.4,0,1,1))}
[id^="rx-"] :is(button,a,select,input,textarea,summary,label),:is(button,a,select,input,summary)[class*="rx-"]{transition:background-color var(--rx-dur-1) var(--rx-ease),border-color var(--rx-dur-1) var(--rx-ease),color var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease),box-shadow var(--rx-dur-1) var(--rx-ease),transform var(--rx-dur-1) var(--rx-ease)}
[id^="rx-"] :is(button,a,select,input,textarea,summary,[tabindex]):focus-visible,:is(button,a,input,select,summary)[class*="rx-"]:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
`;

