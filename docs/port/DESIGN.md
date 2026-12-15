# ROXTRA visual system

One token set (`src/shared/theme.ts`), injected once per page (`ensureTheme()` from `dom.ts injectStyle`, flag on the shared global). Tokens sit on `body`, derived from Roblox's own theme tokens, so `body.light-theme` / `body.dark-theme` drives everything. Extension pages (`options.css`) define the same token names with a neutral grey scale and follow `prefers-color-scheme`. Guarded by `test/unit/theme.test.mjs`.

## 1. Audit of what was there (before)

| Where | Literal | Use |
|---|---|---|
| 58 places in `src/content/*.ts`, `*Ui.ts` | `var(--color-selection-start,#335fff)` | accent: primary buttons, selected tab/border, meters, links (blue in light, white in dark: white-on-white buttons in dark) |
| 9 | `var(--color-content-link,#335fff / #1446ff)` | links |
| 5+2 | `var(--color-system-emphasis,#5b6cff / #335fff)` | home/playtime accent (indigo fallback) |
| `options.css` | `--acc:#4a58e8` / `#98a3ff`, `--acc-soft:#eceeff / #22243a` | accent, nav selection, switch, buttons (indigo) |
| `options.css` | `.logo` gradient `#7c5cff -> #3ec6ff` | purple to cyan logo |
| `options.css` | `--bgd-bg:#e1efff`, `--bgd-fg:#0a4585` (blue badge), `--card/--bg` blue-tinted greys `#f3f4f8`, `#0e0f12` | |
| `scripts/icons.mjs` | gradient `rgb(124,92,255) -> rgb(62,198,255)` + ring | purple to cyan icon |
| `servers.ts` | `linear-gradient(90deg, rgba(51,95,255,.10), transparent)` | friend row tint |
| `avatar3d/outfit3d/view3d.ts` | radial gradients on the viewer stage | |
| `usertags.ts` (data, not CSS) | Verified `#1f7ae0` (blue), Roblox Plus `#8f5bd6` (purple) | tag chips |
| `friends.ts`, `usertagsUi.ts` | colour-picker default `#2d7dd2` (blue) | |
| `avatareditor.ts` | shimmer gradient skeleton | |
| `settingsUiCss.ts` | `--color-system-emphasis`, `--color-content-link`, `--color-selection-start` | embedded settings tab |

Semantic colours already in use: gain `#2e9e4f`, loss `#d6453d`, warn `#c98a00` (all below 4.5:1 as text on white).

## 2. Palette

Verified live on a logged-out www.roblox.com catalog page (headless Chromium, `body.light-theme` and `body.dark-theme` forced by swapping the class; Roblox's CSS defines both): `--color-surface-0/100/200/300`, `--color-content-default/emphasis/muted`, `--color-stroke-default/emphasis/muted`, `--color-state-hover/press`, `--color-action-sub-emphasis-background/foreground` (near-black on light, near-white on dark: the neutral primary button), `--color-common-scrim`. NOT present (old code only ever hit its fallbacks): `--color-common-divider`, `--color-divider-default`. Present but blue, so not used: `--color-selection-start/end` (blue light, white dark), `--color-system-emphasis`, `--color-action-emphasis-*`, `--color-content-link`.
Roblox `--color-surface-300` equals `surface-100` in light, so `--rx-surface-3` is derived (7% of the emphasis text colour over surface-100).

| Token | Source | Role |
|---|---|---|
| `--rx-surface-0..3` | Roblox surfaces | page, panel, card, inset |
| `--rx-text`, `-strong`, `-muted` | content-default / emphasis / muted | text |
| `--rx-line`, `--rx-line-strong`, `--rx-hover`, `--rx-press` | stroke, state | dividers, hover |
| `--rx-primary` / `--rx-on-primary` | action-sub-emphasis | primary buttons (neutral). The user's own accent (`--rx-accent`, `--rx-accent-on`, set by global.ts) overrides it |
| `--rx-emph` | accent or emphasis text colour | selected borders, meters, icons |
| `--rx-brand` / `--rx-on-brand` | fixed | the only red |
| `--rx-pos`, `--rx-neg`, `--rx-warn` (+ `-soft`, `--rx-on-*`) | fixed | semantic |
| `--rx-r1/r2/r3/pill`, `--rx-s1..5` | | radii 6/8/12, spacing 4/8/12/16/24 (`--rx-r3` follows the user's roundness setting) |
| `--rx-font` | Roblox stack (Builder Sans, Helvetica Neue, ...) | |

Neutral fallbacks (when a Roblox token is missing) are greys (`rgba(0,0,0,.12)`, `#f7f7f8`, ...), dark values under `prefers-color-scheme` when the body has neither theme class.

### Brand red and semantic tones (WCAG 2.x, computed by the unit test)

| Tone | Light | Dark | Contrast on surfaces | On-colour |
|---|---|---|---|---|
| Brand | `#c8161d` | `#ff6b63` | light: 5.85 (#fff), 5.47 (#f7f7f8), 4.78 (surface-3). dark: 6.71 (#121215), 6.23 (#191a1f), 5.71 (#202227), 5.21 (#272930) | `#fff` 5.85 / `#121215` 6.71 |
| Gain | `#17703a` | `#4cc274` | >= 5.2 light, >= 6.4 dark; text on its own 10% soft chip >= 4.5 | white / `#121215` |
| Loss | `#a8231b` | `#ff8a80` | >= 6.1 light, >= 6.3 dark | white / `#121215` |
| Warning | `#8a5a00` | `#e5a823` | >= 5.0 light, >= 6.9 dark | white / `#121215` |

Thresholds: AA 4.5:1 for text, 3:1 for UI graphics; the brand passes 4.5 everywhere, so it works for text, badges and focus rings. One red cannot pass on both themes (the light red is too dark on near-black, and white text on the dark tone fails), hence two tones. The toolbar PNG icon is a fixed asset (white R on `#c8161d`, 5.85:1). The in-page logo uses `--rx-brand` / `--rx-on-brand`.

Brand vs loss: both red, separated by use. Brand appears only on the logo, the ROXTRA wordmark, focus rings of ROXTRA controls and small badges (Power Search mode badge); it is never a number, a status or a fill behind data. Loss is a darker brick (light) or salmon (dark), only used for text, a muted 10% chip or an outline, and always with a sign, a word ("Lopsided", "Poor") or a minus. Never gradients, never glow; shadows are plain 1-2 layer drop shadows.

Left as data, not accent: BrickColor/skin palette in `avatarView.ts`, trade risk-level colours (`tradeRisk.ts`, yellow to dark red), the retro-header setting in `layout.ts` (a deliberate 2016 look, opt in), user-chosen tag colours. Tag kind colours in `usertags.ts` changed: Verified `#0f766e`, Roblox Plus `#9a4d1c` (this file is outside the styling scope, two values only).

## 3. Logo

Flat `#c8161d` rounded square (22% radius) with a heavy white R (stem, two bars, half-ring bowl, round-capped leg; strokes >= 11% of the icon so it is legible at 16 px). `scripts/icons.mjs` draws it with 4x4 supersampling; no external assets. Options header: same mark via CSS (`.logo`), wordmark `ROXTRA` in brand red (uppercase via CSS, markup text unchanged).

## 4. Motion

Spec in `theme.ts` (`MOTION`, `--rx-dur-1/2/3` = 120/180/240 ms, `--rx-ease` = `cubic-bezier(.2,0,0,1)`, `--rx-ease-out` = `cubic-bezier(.4,0,1,1)` for exits). Everything animates only `opacity` and `transform` (plus `height` for the two collapsibles via `interpolate-size`). `prefers-reduced-motion: reduce` sets the durations to 0 and removes keyframes; the `perf.reduceMotion` setting (global.ts) already forces 0.001 ms on everything.

| Element | Technique |
|---|---|
| Power Search overlay + box, item/outfit 3D overlays, hover peek card | `hidden` / `.rx-show` toggles animate with `transition: opacity, transform, display allow-discrete` + `@starting-style`: no JS change, exit uses the faster exit easing |
| Power Search row actions | same (display discrete + opacity) |
| Trade row detail | height (`interpolate-size`) + opacity + `visibility` delay; closed rows are `visibility:hidden` |
| Panels, modals, popovers, toasts (trades, friends, spend, avatar editor, inventory, game extras, group extras, playlists) | entry animation only (`rx-pop-in`, `rx-fade-in`, `rx-toast-in`): these nodes are created on click and removed from the DOM by the logic, so an exit animation would need a JS change (not made) |
| Buttons, links, selects, inputs, chips, cards | generic hover/focus transition (colour, border, shadow, opacity, transform) from `theme.ts` for any `#rx-*` descendant or `.rx-*` control |
| Switches, chevrons, dialogs, toast (options + embedded settings) | transform/opacity, dialog + backdrop via `allow-discrete` |
| Loading | only `rx-spin` / pulse may loop forever |

Not animated on purpose: the profile details collapse (`e2e-profileextras` asserts `display:none` at once; opening would also animate on first render), the options page group collapse (`hidden` must stay instant: `test/e2e-settings.mjs` asserts it and a height transition on load shifted layout, CLS 2.39), list insert/remove, filter hiding, tab content swaps (content is replaced by logic, nothing to transition without JS). Nothing animates on page load.

JS touched: none for behaviour. `dom.ts injectStyle` calls `ensureTheme()`, `shared.ts` gained `theme: { done }`, `global.ts` sets `--rx-accent-on` with the user accent (CSS text only).

## 5. Type and spacing

Roblox's stack through `--rx-font`; text colours from the content tokens; radii 6/8/12 and pill; spacing scale 4/8/12/16/24; no new sizes above the existing 13-17 px panel text.
