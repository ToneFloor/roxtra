// The --rx-* variables: Roblox's own colours, spacing and motion values under one name each. They sit on <body> without any
// weight (:where), so a theme pack or the user's accent wins whatever loads first, and they inherit into every shadow root. The names are public: theme packs use them.

/** What appears by itself fades in like this (motion/layout.ts), in the page and in our roots: keyframes don't cross into a root. */
const NEW = "@keyframes rx-fade{from{opacity:0}}.k-new{animation:rx-fade var(--rx-dur-2) var(--rx-ease) backwards}";
export const TOKENS = `:where(body){
--rx-font:"Builder Sans","Helvetica Neue",Helvetica,Arial,"Segoe UI",sans-serif;--rx-scheme:light;
--rx-surface-0:var(--color-surface-0,#fff);--rx-surface-1:var(--color-surface-100,#f7f7f8);--rx-surface-2:var(--color-surface-200,#fff);--rx-surface-3:color-mix(in srgb,var(--rx-text-strong) 7%,var(--rx-surface-1));
--rx-text:var(--color-content-default,#494d5a);--rx-text-strong:var(--color-content-emphasis,#202227);--rx-text-muted:var(--color-content-muted,#5d6275);
--rx-line:var(--color-stroke-default,rgba(27,37,75,.12));--rx-line-strong:var(--color-stroke-emphasis,rgba(27,37,75,.2));
--rx-hover:var(--color-state-hover,rgba(27,37,75,.08));--rx-press:var(--color-state-press,rgba(27,37,75,.12));
--rx-emph:var(--rx-accent,var(--rx-text-strong));--rx-link:var(--rx-text-strong);--rx-focus:var(--rx-text-strong);
--rx-primary:var(--rx-accent,var(--color-action-sub-emphasis-background,var(--rx-text-strong)));--rx-on-primary:var(--rx-accent-on,var(--color-action-sub-emphasis-foreground,var(--rx-surface-0)));
--rx-knob:var(--rx-surface-2);--rx-pos:#17703a;--rx-neg:#a8231b;--rx-warn:#8a5a00;--rx-brand:#c8161d;--rx-on-pos:#fff;--rx-on-neg:#fff;--rx-on-warn:#fff;--rx-on-brand:#fff;
--rx-pos-soft:color-mix(in srgb,var(--rx-pos) 11%,transparent);--rx-neg-soft:color-mix(in srgb,var(--rx-neg) 11%,transparent);--rx-warn-soft:color-mix(in srgb,var(--rx-warn) 13%,transparent);
--rx-shadow-1:0 1px 2px rgba(0,0,0,.08);--rx-shadow-2:0 0 0 1px var(--rx-line),0 12px 32px rgba(0,0,0,.16);--rx-scrim:var(--color-common-scrim,rgba(10,10,14,.5));
--rx-top:40px;--rx-r1:6px;--rx-r2:8px;--rx-r3:var(--rx-radius,12px);--rx-rp:min(var(--rx-r2),25%);--rx-pill:999px;--rx-s1:4px;--rx-s2:8px;--rx-s3:12px;--rx-s4:16px;--rx-s5:24px;--rx-s6:32px;
--rx-dur-1:120ms;--rx-dur-2:180ms;--rx-dur-3:240ms;--rx-steps:9s;--rx-ease:cubic-bezier(.2,0,0,1);--rx-ease-in:cubic-bezier(.16,1,.3,1);--rx-ease-out:cubic-bezier(.4,0,1,1)}
:where(body.dark-theme){
--rx-surface-0:var(--color-surface-0,#121215);--rx-surface-1:var(--color-surface-100,#191a1f);--rx-surface-2:var(--color-surface-200,#202227);
--rx-text:var(--color-content-default,#d5d7dd);--rx-text-strong:var(--color-content-emphasis,#f7f7f8);--rx-text-muted:var(--color-content-muted,#bcbec8);
--rx-line:var(--color-stroke-default,rgba(208,217,251,.12));--rx-line-strong:var(--color-stroke-emphasis,rgba(208,217,251,.2));
--rx-hover:var(--color-state-hover,rgba(208,217,251,.08));--rx-press:var(--color-state-press,rgba(208,217,251,.12));--rx-knob:color-mix(in srgb,var(--rx-text-strong) 14%,var(--rx-surface-2));--rx-scheme:dark;--rx-pos:#4cc274;--rx-neg:#ff8a80;--rx-warn:#e5a823;--rx-brand:#ff6b63;--rx-on-pos:#121215;--rx-on-neg:#121215;--rx-on-warn:#121215;--rx-on-brand:#121215;
--rx-shadow-1:0 1px 2px rgba(0,0,0,.4);--rx-shadow-2:0 0 0 1px var(--rx-line),0 12px 32px rgba(0,0,0,.5);}
html[data-rx-still] body{--rx-dur-1:0ms;--rx-dur-2:0ms;--rx-dur-3:0ms;--rx-steps:0s}
@media (max-width:991px){:where(body){--rx-top:82px}}
@media (prefers-reduced-motion:reduce){body{--rx-dur-1:0ms!important;--rx-dur-2:0ms!important;--rx-dur-3:0ms!important;--rx-steps:0s!important}}
${NEW}`;

/** Inside every shadow root. `all:initial` keeps the page's inherited styles out, except `visibility`: a part in a hidden tab, or one that streamer mode hides, is hidden too. */
export const BASE = `
.rx{all:initial;visibility:inherit;display:block;font:400 14px/20px var(--rx-font);color:var(--rx-text);color-scheme:var(--rx-scheme);-webkit-font-smoothing:antialiased;text-size-adjust:none}
.rx *,.rx ::before,.rx ::after{box-sizing:border-box}
.rx :where(button,input){font:inherit;color:inherit;margin:0;letter-spacing:inherit}
.rx :where(h1,h2,h3,p,ul,ol){margin:0;padding:0;font:inherit;list-style:none}
.rx :where(h1){font:700 28px/34px var(--rx-font);color:var(--rx-text-strong);letter-spacing:-.01em}
.rx :where(h2){font:700 20px/26px var(--rx-font);color:var(--rx-text-strong)}
.rx :where(h3){font:600 16px/22px var(--rx-font);color:var(--rx-text-strong)}
.rx :where(a){color:var(--rx-link)}
.rx :where(b,strong){font-weight:600;color:var(--rx-text-strong)}
.rx [hidden]{display:none!important}
.rx :focus{outline:none}
.rx :focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx .muted{color:var(--rx-text-muted)}
.rx :where(small){font-size:12px;line-height:16px}
.rx .small{font-size:12px;line-height:16px}
.rx .num{font-variant-numeric:tabular-nums}
.rx .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
${NEW}
.rx .k-ic{display:block;flex:none}
.tint{position:relative;isolation:isolate;-webkit-tap-highlight-color:transparent}
.tint::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--tint,var(--rx-hover));opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease);pointer-events:none}
@media (hover:hover){.tint:hover::before{opacity:1}}
.tint:active::before{background:var(--tint-press,var(--rx-press));opacity:1}
.tint:is(:disabled,[aria-disabled=true])::before{opacity:0}`;
