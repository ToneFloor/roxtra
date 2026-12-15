# Roxtra: handoff (2026-12-15)

Free, open, fast Roblox website extension. Working name "Roxtra" (name still open: Gilded / Prism / Lumen were floated).
Location: `D:\AI Programs\Roxtra`. Not a git repo. Nothing published anywhere. Do not publish to a store unless the owner says so.

## Rules that apply to this project
- **Clean-room only.** All code is written from scratch against Roblox's public web APIs. RoSeal is AGPL-3.0, RoValra is GPL-3.0, BTRoblox has no license, RoGold is closed source/commercial. Only *feature ideas* were taken.
- **RoGold:** the owner supplied its CRX and offered to translate its code. Declined (proprietary, no permission from its authors). Only its manifest + public strings were read to learn the feature list; the unpacked copy was deleted. Do not read or port its code. Reuse of RoSeal/RoValra code is legitimate *only* if Roxtra is released under AGPL/GPL, and that is an undecided owner call.
- Owner wants: no paywall, efficient/not laggy, customizable, broad feature set (BTRoblox / RoSeal / RoGold / RoValra style).
- Owner is on the PC: use headless Chromium only, no mouse/keyboard/window takeover.

## Build / run / test
```
cd "D:\AI Programs\Roxtra"
npm install            # esbuild may need: npm approve-scripts --allow-scripts-pending
npm run build          # -> dist/chrome and dist/firefox
npm run typecheck
node test/unit/market.test.mjs
node test/e2e.mjs            # profile inspector + hover peek      (live roblox.com)
node test/e2e-settings.mjs   # options page, theming, live updates
node test/e2e-servers.mjs    # server browser
node test/e2e-item.mjs       # item market insights (currently placement is wrong, see below)
```
Set `SHOTS=<dir>` to choose where screenshots go. Playwright Chromium loads the extension (`channel: "chromium"`).
Load in a real browser: `chrome://extensions` -> Developer mode -> Load unpacked -> `dist/chrome`.
Branded Chrome 137+ ignores `--load-extension`, so use the Load unpacked button, not the command line.

## Architecture
- Manifest V3, plain TypeScript, esbuild, no framework. `build.mjs` generates per-browser manifests and icons.
- Each feature is its own content-script bundle scoped by URL in `build.mjs` (global 6 KB, peek 13 KB, profile 15 KB), so pages that don't use a feature pay nothing. No page-wide MutationObservers (only short-lived `waitFor`).
- `src/shared/settings.ts`: single registry of every option. The options page is generated from it. Add a feature = add an entry here + read it in a content script + add the script to `build.mjs`.
- `src/shared/api.ts`: TTL cache, in-flight dedupe, 4-request concurrency cap, CSRF refresh, 429 backoff (`retry429:false` to fail fast), batched thumbnails.
- `src/shared/avatarView.ts`: item grouping, tiles, price badges, body colours. `src/shared/market.ts`: pure price maths.
- Background worker only opens the options page on toolbar click.

## Status
| Feature | State |
|---|---|
| Hover preview on any player link | Done, tested |
| Profile Avatar Inspector (grouped items, prices/Limited, body colours, outfits, copy list) | Done, tested |
| Themes: AMOLED, accent, roundness, font, width, custom CSS | Done, tested |
| Performance toggles, ad/upsell/chat hiding | Done (reduce-motion verified; others are CSS only) |
| Options page (export/import/reset) | Done, tested |
| Server browser (sort, hide full, join smallest, deep-link join) | Done, tested |
| Item market insights panel | **Works, but mounts in the wrong place (see below)** |
| Trade tools | Not started |
| Playtime tracking + transactions/spending | Not started |
| Home/profile customization | Owner said "not yet" |
| Firefox build | Built, **never tested in Firefox** |

### Item panel: the one known bug (fix is ready to apply)
`src/content/item.ts` inserts before Roblox's page has hydrated, so the panel ends up inside the left thumbnail column.
Fix: wait for `#item-average-price` (exists only when hydrated), then `document.getElementById("asset-resale-data-container")?.insertAdjacentElement("afterend", section)`.
Probed hydrated chain: `#item-average-price` -> `.info-content` -> `.price-chart-info-container` -> `.clearfix` -> `.section-content.price-volume-charts-container` -> `.tab-content` -> `.resale-pricechart-tabs` -> `#asset-resale-data-container` (full width, 946px). Then rerun `test/e2e-item.mjs` and view `item-insights.png`. Also add a check that the panel's parent is the full-width column.

## Gotchas learned
- `games.roblox.com/.../servers/Public` is limited to **3 requests / 60 s** (`x-ratelimit-limit: 3;w=60`). Never fetch on page load; keep the lazy IntersectionObserver design; waiting ~45 s between test runs avoids false failures.
- Roblox's own scripts throw "Maximum call stack size exceeded" on game pages (also without the extension). Tests ignore page errors whose stack contains `rbxcdn.com`.
- Roblox theme tokens: `--color-surface-0..300`, `--color-content-default/emphasis/link`, `--color-system-emphasis`, `--color-action-emphasis-*`, `--color-selection-start/end`, set on `body.light-theme` / `body.dark-theme`. Override with `body.rbx-body` (higher specificity).
- Stable selectors: profile `.profile-currently-wearing`, `.user-profile-header`; game `#game-instances`, `#game-detail-meta-data[data-place-id]`; item `#item-details-container`, `#asset-resale-data-container`.
- `catalog.roblox.com/v1/catalog/items/details` is POST and needs the CSRF handshake (403 + `x-csrf-token` header, then retry). Retired off-sale items return no `price`/`priceStatus`, which the UI treats as "Off sale".
- Roblox's thumbnails API can return `Pending`; `thumb()` retries up to 4 times.
- Native Roblox already has a "Currently Wearing" row, a 180-day resale chart, and a Servers tab. Roxtra adds to them rather than replacing them.

## Still needed
**From the owner**
1. Final name (or keep Roxtra) and the license decision (own license vs AGPL/GPL, which would allow borrowing from RoSeal/RoValra).
2. Logged-in testing. Trades, playtime and transactions need their Roblox session, which I can't use. Plan: build with mocked API responses in Playwright, then the owner loads the unpacked extension and sends screenshots/console output. Confirm they are happy to do that.
3. A Firefox check (or confirmation that Chrome/Edge only is fine for now).

**Build next, in this order**
1. Apply the item-panel fix above.
2. **Trade tools** on `/trades`: fairness check (sum of RAP per side, Robux minus 30% tax), highlight lopsided trades. Likely endpoints (UNVERIFIED, check first): `trades.roblox.com/v1/trades/{type}`, `/v1/trades/{id}` (offers include `userAssets[].recentAveragePrice`). `/trades` needs login, so use a self-contained floating panel rather than depending on unknown native DOM.
3. **Playtime**: background worker + `alarms` permission + host permissions, poll `presence.roblox.com/v1/presence/users` (POST, own user id from `users.roblox.com/v1/users/authenticated`) about once a minute, store minutes per universe in `chrome.storage.local`, show totals / a calendar heatmap on an extension page (local data only). Poll only while enabled; make it cheap.
4. **Transactions/spending** on `roblox.com/transactions`: `economy.roblox.com/v2/users/{id}/transactions` and `/transaction-totals` (UNVERIFIED), summarise spend by day/item. Fetch from a content script on roblox.com (same-origin cookies), not from an extension page.
5. Later: home/profile customization (owner deferred), server region detection, friend/presence tools, group tools.

## Housekeeping
- Memory note: the Roxtra project memory note (update its status line, it still says v0.1 only).
- Test screenshots live in the session scratchpad, not the repo. `test/shots` is not used by default.
