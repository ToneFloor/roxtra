# Roxtra (working name)

A private, fast Roblox website extension for personal use. Not for distribution. No paywall, no accounts, no telemetry, no remote code.
Written from scratch against Roblox's public web APIs (inspired by the feature sets of BTRoblox, RoSeal, RoGold and RoValra, but none of their code is used).

## Features (v0.1)
- **Hover preview**: hover any player's name/avatar anywhere on roblox.com to see what they're wearing, without joining their game.
- **Avatar Inspector** on profiles: all worn items grouped by type, prices + Limited info, body colours, R6/R15, public outfits, copy item list.
- **Themes**: AMOLED black, custom accent colour, corner roundness, font, page width, custom CSS.
- **Performance**: reduce animations, skip rendering off-screen sections (`content-visibility`), async image decoding.
- **Cleanup**: hide ads, upsell banners, chat.
- Options page generated from one registry (`src/shared/settings.ts`), export/import/reset.

## Build & load
```
npm install
npm run build          # -> dist/chrome and dist/firefox
npm run typecheck
node test/e2e.mjs && node test/e2e-settings.mjs   # drives real roblox.com in Chromium
```
- **Chrome/Edge**: `chrome://extensions` → Developer mode → *Load unpacked* → `dist/chrome`
- **Firefox**: `about:debugging` → This Firefox → *Load Temporary Add-on* → `dist/firefox/manifest.json`

## Architecture / efficiency rules
- Manifest V3, plain TypeScript + esbuild, no framework. Bundles: global 6 KB, peek 13 KB, profile 15 KB.
- Each feature is its own content-script bundle scoped by URL in the manifest → pages that don't use a feature pay nothing.
- Theming is pure generated CSS (no observers/timers). Hover preview is one delegated `mouseover` listener, detached when disabled.
- `src/shared/api.ts`: TTL cache, in-flight dedupe, 4-request concurrency cap, CSRF refresh, 429 back-off, batched thumbnails.
- To add a feature: add an entry to `OPTIONS` in `settings.ts`, read it in a content script, add the script to `build.mjs`.

## Roadmap
See the list in the project chat; roughly: server browser (region/ping/smallest server), item pages (sales, resale chart, owned badge),
inventory tools, home layout customisation, friend/presence tools, group tools.
