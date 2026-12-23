# Roxtra: handoff (updated 2026-12-21, after the rewrite)

Free, fast Roblox website extension. Remote: `ToneFloor/roxtra`. Vivaldi loads the unpacked Chromium build from `dist/chrome`.
Do not publish to a store unless the owner says so. The feature list is `FEATURES.md`; the code is the source of truth.
The code was written new after 0.8.0. The old code is in tag `v0.8.0`; notes that name `src/shared`, `src/content`, `src/background`, `src/options` or `test/unit` mean that tag.

## Rules
- This is the owner's own single-user tool running on their own Windows PC, in their own Vivaldi browser, with their own Roblox accounts and groups. The owner asked for the whole MCP toolset in `scripts/mcp.mjs` (saved-account control, group/role management, Open Cloud API keys, authenticated Roblox requests) plus the 3 role-report tools. Do not drop or argue against features the popup discloses and the owner uses.
- Clean-room: code is written against Roblox's public web APIs. RoGold is closed source: do not read or port its code. **Never copy from RoValra, RoAvatar or roavatar-renderer either (GPL), nor from our own files up to version 1.0.1, which held some of it.** Want a feature they have? Write down what it does, then build from that (`docs/rewrite/CLEANROOM.md`). Licence and credits questions (GPL vs the RoGold-derived file headers) are the owner's call: see `LICENSE`, `CREDITS.md`.
- Every action that changes the account in the page UI waits for a confirm click. MCP calls never prompt (owner's call, 2026-12-20). Anything that acts on the account defaults OFF (a unit test checks it).
- Owner is on the PC: headless Chromium only, no mouse or keyboard takeover.

## Build and test
```
npm ci                 # Node.js 24.5 or newer: the tests use navigator.locks
npm run build          # -> dist/chrome and dist/firefox
npm run typecheck
npm test               # unit tests; no network, no browser
node build.mjs --test  # -> dist-test: for browser tests only, never ship it
RX_OUT=dist-test node test/e2e-<feature>.mjs           # headless Chromium; some hit live roblox.com. SHOTS=<dir> sets the screenshot folder
RX_OUT=dist-test node test/<area>/<name>.browser.mjs   # the same, everything mocked
```
Vivaldi loads `dist/chrome`. The local hourly updater checks published GitHub releases and stores backups in `dist/chrome.roxtra-updates`.
When that folder exists, builds default to `dist-dev` to protect the live install.
For parallel work, use a unique `RX_OUT=dist-<name>` for both build and tests.
After a manual install, reload Roxtra in `vivaldi://extensions` and reopen the popup to check MCP status.

## Where things are
- `docs/rewrite/CORE.md` first: how a feature, a setting, a request, saved data, a worker part and a test are written. `DESIGN.md`: the UI kit. `DECISIONS.md`: the rules and numbered decisions comments refer to.
- `docs/rewrite/areas/<area>.md`: what each area does, its known gaps, and which checks have run.
- `src/core/`: the loader, requests (cache, in-flight sharing, CSRF, rate limits), settings, saved data, the worker's shell. `src/ui/`: the kit. `src/features/<area>/`: the features.
- `build.mjs` and `build/`: finds features by file name, writes the manifest, checks imports between areas and the size limits in `build/budgets.json`.
- `docs/rovalra-parity.md` and `docs/port/` are from before the rewrite. Their file names are those of tag `v0.8.0`.

## The updater (`scripts/update.py`)
- It runs on other people's computers in the version they took. It refuses a release that asks for a new permission, or whose manifest names a file that is not in the ZIP. So `web_accessible_resources` lists every file in `f/` by name, never `f/*`. The release workflow checks this.
- A refused ZIP is remembered by its digest: it is not tried again, only a new ZIP is.
- `src/core/worker/updates.ts` restarts ROXTRA after a swap when nothing is going on: no open vault, no call running, no active Roblox tab.

## MCP bridge (local-only, owner-requested)
- `scripts/mcp.mjs` with `scripts/tools/` and `scripts/oc/` is the MCP server on stdio and, with `--native <origin>`, the native messaging host `com.roxtra.roles`. 84 tools. `scripts/agent.mjs` reads a role report offline.
- `scripts/install-mcp.ps1 -ExtensionId <id>` copies them and `node_modules/tweetnacl` to `%LOCALAPPDATA%\Roxtra\MCP`, writes `native-host.json` (allowed_origins = that extension ID) and registers the host for Chrome, Chromium and Vivaldi. The file names there are frozen: installed helpers and registered servers point at them.
- The installed helper must match `scripts/`. After changes: `.\scripts\install-mcp.ps1 -ExtensionId EXTENSION_ID`, then `room-cli mcp restart roxtra`.
- Extension side: `src/features/mcp/`. `gate.ts` is all that is always loaded; `worker/` holds the bridge, queue, login check, spending rule, log and cache; `groups/<name>/` is one tool group and loads with its first call. The worker reads the action lists in `scripts/tools/shared.mjs`, so both sides agree.
- `nativeMessaging` is optional (`build/manifest.mjs`), asked for on the popup's Connect MCP click.
- No approval prompts (2026-12-20, owner's call: the bridge is for controlling accounts remotely). Every call runs at once.
- Money: a purchase needs the exact expected price. A payment is recorded before it is sent; one without a clear answer blocks the next until a live read settles it or `force: true` (`worker/spend.ts`, shared with the pages through `src/features/catalog-buying/buy/record.ts`).
- Activity log `chrome.storage.local["mcp.log"]`: the last 100 calls. Targets are IDs and host+path only: never params, passphrases, cookies, query strings or tokens.
- Storage: `%LOCALAPPDATA%\Roxtra\MCP\roxtra-mcp\link-<16 hex>\report.json` (the one shared report) and `bridge.json` (IPC pipe + token while live). Disconnect deletes `roxtra-mcp`. Saved Open Cloud keys: `%LOCALAPPDATA%\Roxtra\apikeys.json` or `ROXTRA_KEYS`.
- Saved accounts vault: the extension's existing account switcher stores Roblox session cookies locally, encrypted with AES-256-GCM under a key derived from the owner's passphrase (PBKDF2-SHA256, 600k iterations). It starts locked; `roxtra_accounts_unlock` takes the passphrase; `list` and `export` with `includeCookies:false` work locked.
- Use `roxtra_batch` for up to 50 group steps as the active account. New writes stop after 90 seconds. Inspect progress before retrying a partial job.
- A new action needs its row in `scripts/tools/`, and a sample in `test/mcp/samples.mjs` if its dry run stops early: `test/mcp/dispatch.test.mjs` runs every action through helper, host and worker, also with hostile ids.
- More, with every tool, action and limit: `docs/rewrite/areas/mcp.md`.

## Known limits
- Firefox: built, never tested.
- The account-check restore marker (`rx.accounts.restore`) keeps the previous session encrypted under the vault's key. A plain one left by an old version is still read, then encrypted or used once.
- Many features were only tested on stand-in pages. FEATURES.md and the Status part of each area file say which need a signed-in check.

## Gotchas
- Launching Roblox: every ROXTRA Play/Join goes through `pressPlay()` from `src/features/servers/public.ts`, or `join()` of `src/features/servers/launch/join.ts` inside that area: auth ticket (POST auth.roblox.com/v1/authentication-ticket, CSRF handshake, HBA bound token) -> `roblox-player:` URI -> hidden anchor click. Call it synchronously in the trusted click and pass lookups as a promise target (Chromium's user activation lasts 5 s). Never use `roblox://experiences/start` directly: the owner's `roblox:` protocol key went stale after a Roblox update (2026-12-19); it is only the no-ticket fallback. E2E: `test/launch-mock.mjs`.
- `games.roblox.com/.../servers/Public` allows 3 requests per 60 s: never fetch it on page load.
- Roblox's own scripts throw "Maximum call stack size exceeded" on game pages; tests ignore page errors from `rbxcdn.com`.
- Roblox theme tokens are `--color-surface-0..300`, `--color-content-*` on `body.light-theme` / `body.dark-theme`; override with `body.rbx-body`.
- `catalog.roblox.com/v1/catalog/items/details` is POST and needs the CSRF handshake. Thumbnails can return `Pending`: ask again later.
- Outfit pictures: grey placeholders on Avatars > Creations are Roblox `Blocked` (outfits holding moderated items).
- Communities list: Roblox draws a one-row "Primary" list above "My Communities" and its own search box; only the biggest list is arranged. Pin buttons swallow mousedown (a focus move used to shift the row and open the community instead).
