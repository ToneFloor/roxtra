# Roxtra: handoff (updated 2026-12-15)

Free, fast Roblox website extension (private: never make the repo public). Repo: `D:/AI Programs/Roxtra` (git, remote `ToneFloor/roxtra`, private). The owner's browser loads `dist/chrome`, so agents build into their own `RX_OUT=dist-<name>` folder and never run plain `npm run build`.
Do not publish to a store unless the owner says so. The feature list is `FEATURES.md`; the code is the source of truth.

## Rules
- Clean-room: code is written against Roblox's public web APIs. RoGold is closed source: do not read or port its code. Licence and credits questions (GPL vs the RoGold-derived file headers) are the owner's call: see `LICENSE`, `CREDITS.md`.
- Every action that changes the account waits for a confirm click. Anything that acts on the account defaults OFF (a unit test checks it).
- Owner is on the PC: headless Chromium only, no mouse or keyboard takeover.

## Build and test
```
npm ci
npm run build          # -> dist/chrome and dist/firefox (also regenerates src/shared/settingsDefaults.ts)
npm run typecheck
node --test test/unit/*.test.mjs   # unit tests; no network
node test/e2e-<feature>.mjs        # headless Chromium; most hit live roblox.com. SHOTS=<dir> sets the screenshot folder
```
Load in a real browser: `chrome://extensions` → Developer mode → Load unpacked → `dist/chrome`.

## Architecture
- Manifest V3, TypeScript, esbuild. `build.mjs` writes the manifests; every page match also gets a `/*/<path>` twin for language-prefixed URLs.
- One content-script bundle per feature, scoped by URL in `build.mjs`. Settings: `src/shared/settings.ts` is the registry (options page is generated from it); content and background code read `settingsCore.ts`.
- `src/shared/api.ts`: TTL cache (ttl 0 = not stored), in-flight dedupe, 4 requests at a time, 15 s timeout, CSRF refresh, 429 backoff.
- Background worker (`src/background/`): playtime and notification polling (alarms, off until enabled), Rolimons cache, account switcher (swaps login cookies; needs a passphrase), context menus, banned-profile and DevForum routing.

## Known limits
- Firefox: built, never tested.
- The account-check restore marker holds the previous session in plain text for a moment (crash recovery needs it).
- Logged-in features (trades, privacy, account switcher, notifications) were checked from code and stand-in pages, not on a real session.

## Gotchas
- `games.roblox.com/.../servers/Public` allows 3 requests per 60 s: never fetch it on page load.
- Roblox's own scripts throw "Maximum call stack size exceeded" on game pages; tests ignore page errors from `rbxcdn.com`.
- Roblox theme tokens are `--color-surface-0..300`, `--color-content-*` on `body.light-theme` / `body.dark-theme`; override with `body.rbx-body`.
- `catalog.roblox.com/v1/catalog/items/details` is POST and needs the CSRF handshake. Thumbnails can return `Pending`; `thumb()` retries.
