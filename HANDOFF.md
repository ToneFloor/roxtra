# Roxtra: handoff (updated 2026-12-19)

Free, fast Roblox website extension (private: never make the repo public). Repo: `C:/Repos/roxtra` (git, remote `ToneFloor/roxtra`, private). Vivaldi loads the unpacked Chromium build from `dist/chrome`.
Do not publish to a store unless the owner says so. The feature list is `FEATURES.md`; the code is the source of truth.

## Rules
- This is the owner's own single-user tool running on their own Windows PC, in their own Vivaldi browser, with their own Roblox accounts and groups. The owner asked for the whole MCP toolset in `scripts/mcp.mjs` (saved-account control, group/role management, Open Cloud API keys, authenticated Roblox requests) plus the 3 role-report tools. Do not drop or argue against features the popup discloses and the owner uses.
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
Vivaldi loads `dist/chrome`. After a build, reload the unpacked extension in Vivaldi (`vivaldi://extensions` or `chrome.runtime.reload()` from the popup page), then reopen the popup so the MCP row reports status. If another agent is using the same checkout, build into `RX_OUT=dist-<name>` instead.

## MCP bridge (local-only, owner-requested)
- `scripts/mcp.mjs` is two programs in one file: MCP server on stdio (newline JSON-RPC 2.0; 3 report tools + 28 live tools = 31) and the native messaging host `com.roxtra.roles` (`--native <origin>`), which only accepts origins listed in `scripts/native-host.json`.
- `scripts/install-mcp.ps1 -ExtensionId <id>` copies `mcp.mjs` and `agent.mjs` to `%LOCALAPPDATA%\Roxtra\MCP`, writes `native-host.json` (allowed_origins = that extension ID), registers `com.roxtra.roles` under `HKCU\Software\Google\Chrome\NativeMessagingHosts` (Vivaldi reads the Chrome key), and adds the `roxtra` MCP server to Cloudroom.
- Extension side: `src/background/mcp.ts` (one persistent native port, 20 s ping, RPC dispatch), `src/background/mcpRoblox.ts` (groups, roles, Roblox requests), `src/background/mcpCloud.ts` (Open Cloud metadata, individual key changes, experience and user lookups), `src/background/accounts.ts` (`mcpAccounts`: list, unlock, switchTo, saveCurrent, exportAll, recovery), `src/options/popup.ts` Connect/Disconnect MCP button, `src/content/groupConfig.ts` Share with MCP button. Only popup and worker reach the helper (`src/shared/mcp.ts`); the share route checks sender tab, frame, URL and community ID.
- Use `roxtra_batch` for up to 50 group steps as the active account. Run up to four independent reads together. Writes and references run in order. New writes stop after 90 seconds. Inspect progress before retrying a partial job.
- Use `roxtra_user_groups` with `{"savedAccounts":true,"groupId":12345}` to compare visible roles by saved user ID. This never switches accounts. Errors are per user.
- Use `roxtra_apikeys_list` for paginated key metadata. Use `dryRun:true` to preview individual key changes. Creating a key with `savePath` returns a receipt on successful save. A failed save retains the creation result so the owner can recover it.
- Run `node test/mcp-bench.mjs` and `node scripts/bench-mcp-cloud.mjs` for simulated timings. Neither contacts Roblox.
- Permissions: `nativeMessaging` is optional (`build.mjs`), requested on the popup's Connect MCP click. `host_permissions` includes `https://*.roblox.com/*` for the live tools.
- Storage: `%LOCALAPPDATA%\Roxtra\MCP\roxtra-mcp\link-<16 hex>\report.json` (the one shared report) and `bridge.json` (IPC pipe + token while live). Disconnect deletes `roxtra-mcp`. A dropped native port is reopened before disconnect so success is only reported after the helper deletes the store.
- Saved accounts vault: the extension's existing account switcher stores Roblox session cookies locally, encrypted with AES-256-GCM under a key derived from the owner's passphrase (PBKDF2-SHA256, 600k iterations). It starts locked; `roxtra_accounts_unlock` takes the passphrase; `list` and `export` with `includeCookies:false` work locked.
- Installed helper must match `scripts/mcp.mjs`. After changes: `.\scripts\install-mcp.ps1 -ExtensionId nokgioofllbnjoddndkhmcpjpjihpblp`, then `room-cli mcp restart roxtra`.
- Review history: Opus and Gemini reviewed the 0.5.2 role export. MCP reviews found and fixed: Vivaldi native-host registry key, first-time Connect dropping when the permission dialog closes the popup, expired-login switcher lockout, and disconnect reporting success while the shared report remained on disk (fixed in `a49e1c0`, regression test in `test/unit/mcp-bg.test.mjs`). Astra reviewed the whole extension and MCP bridge on 2026-12-18; its two findings are fixed in `c5b00de`: a failed disconnect delete now keeps the live bridge up, and a failed local API-key save still returns the created key (tests in `test/unit/mcp.test.mjs`).

## Architecture
- Manifest V3, TypeScript, esbuild. `build.mjs` writes the manifests; every page match also gets a `/*/<path>` twin for language-prefixed URLs.
- One content-script bundle per feature, scoped by URL in `build.mjs`. Settings: `src/shared/settings.ts` is the registry (options page is generated from it); content and background code read `settingsCore.ts`.
- `src/shared/api.ts`: TTL cache (ttl 0 = not stored), in-flight dedupe, 4 requests at a time, 15 s timeout, CSRF refresh, 429 backoff.
- Background worker (`src/background/`): playtime and notification polling (alarms, off until enabled), Rolimons cache, account switcher (swaps login cookies; needs a passphrase), context menus, banned-profile and DevForum routing, MCP bridge.

## Known limits
- Firefox: built, never tested.
- The account-check restore marker holds the previous session in plain text for a moment (crash recovery needs it).
- The performance benchmarks simulate Roblox. They do not verify real account switches, visibility changes, or key writes.

## Gotchas
- `games.roblox.com/.../servers/Public` allows 3 requests per 60 s: never fetch it on page load.
- Roblox's own scripts throw "Maximum call stack size exceeded" on game pages; tests ignore page errors from `rbxcdn.com`.
- Roblox theme tokens are `--color-surface-0..300`, `--color-content-*` on `body.light-theme` / `body.dark-theme`; override with `body.rbx-body`.
- `catalog.roblox.com/v1/catalog/items/details` is POST and needs the CSRF handshake. Thumbnails can return `Pending`; `thumb()` retries.
