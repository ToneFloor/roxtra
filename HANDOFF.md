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
Vivaldi loads `dist/chrome`. The local hourly updater checks published GitHub releases and stores backups in `dist/chrome.roxtra-updates`.
When that folder exists, builds default to `dist-dev` to protect the live install. Set `RX_OUT=dist-dev` for browser tests.
For parallel work, use the same unique `RX_OUT=dist-<name>` for both build and tests.
After a manual install, reload Roxtra in `vivaldi://extensions` and reopen the popup to check MCP status.

## MCP bridge (local-only, owner-requested)
- `scripts/mcp.mjs` is two programs in one file: MCP server on stdio (newline JSON-RPC 2.0; 3 report tools + 28 live tools = 31; since 2026-12-18 also 12 developer/exile tools and `roxtra_help` = 44) and the native messaging host `com.roxtra.roles` (`--native <origin>`), which only accepts origins listed in `scripts/native-host.json`.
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
- Approvals, dry runs, log, dev tools (2026-12-18, added on top of foodcel's bridge; every earlier tool and output kept):
  - `src/background/mcpApproval.ts`: state-changing ops (`needsApproval`: group writes incl. the new `group.exile`, `apikeys.create/update/revoke`, `accounts.switch/saveCurrent/recovery`, `accounts.export` with cookies, non-GET `roblox.fetch`, batches with a write) wait in `handleRpc` for a click before any deadline starts. Modes in `chrome.storage.session["mcp.approval"]` (since 2026-12-19; never storage.local, which content scripts can write; resets to `ask` on browser restart; the old local key is deleted on first read): `ask` (default), `session` (once per tool and target class until the port closes), `never`. Deliberately loose: any target present (even `"7"`) asks; `dryRun` skips the prompt only for ops that honour it. 90 s timeout then `approval_timeout`; deny gives `approval_denied`; disconnect or port loss denies everything waiting and clears session grants.
  - The prompt is `options/mcpApprove.html` (popup window + toolbar badge count; previews from `previewAction` in `mcpDev.ts`, read-only GETs, best effort, 8 s cap). Only ROXTRA pages under `options/` may list, answer, change the mode or clear the log (`pending`/`decide`/`mode`/`clearLog` runtime ops check `sender.url`); content scripts are refused.
  - The worker has no `storage.onChanged` or `windows.onRemoved` listener (`worker-wakes.test.mjs`): the mode is read once and changed through the `mode` op.
  - Activity log `chrome.storage.local["mcp.log"]`: last 100 calls `{t, tool, target, result, code, approval, undo, ms}`, buffered in memory, written at most every 500 ms. Targets are IDs and host+path only: never params, passphrases, cookies, query strings or tokens.
  - Read cache in `handleRpc`: identical read ops (`group.info/members`, `users.*`, `universes.*`, `apikeys.scopes/list/get`, `dev.*` except transactions) share one in-flight request and a 15 s cache keyed by login mark + op + stable args. Successes only; any approved write and any login change empties it. Batches and `roblox.fetch` are never cached.
  - Dry run: `dryRun:true` on group writes, exile, `roblox.fetch` (non-GET), `apikeys.revoke`, `account_switch` and `batch` returns `{dryRun, tool, title, target, changes:[{field,from,to}], request, notes, undo}` from `previewAction`; `apikeys.create/update` keep their own dry run.
  - New tools (`DEV_DEFS` in `mcp.mjs`, appended after foodcel's so the order is unchanged; `dev.*` ops in `src/background/mcpDev.ts`): `roxtra_group_exile`, `roxtra_my_experiences`, `roxtra_game_stats`, `roxtra_universe_places`, `roxtra_asset_info` (+ published/saved versions), `roxtra_monetization`, `roxtra_group_revenue`, `roxtra_group_transactions`, `roxtra_group_audit_log`, `roxtra_group_member_lookup`, `roxtra_badges`, `roxtra_user_lookup`, `roxtra_help` (local; asks the worker for the mode via `meta.capabilities`). 31 -> 44 tools. Throttled endpoints (transaction-records, audit log, revenue) use `getPatient`: extra 429 backoff that never waits less than Retry-After, gives up past 8 s, and returns partial rows with `rateLimited` + `nextCursor`.
  - `mcp.mjs`: failures now carry `code` (`not_connected`, `bad_params`, `no_report`, `unknown_tool`, plus the worker's codes). `RPC_TIMEOUT` 120 -> 210 s (90 s approval + 105 s job). `bridge.json` is cached and re-read once only when nothing was sent (refused connect or `unauthorized`); live tools no longer read `report.json`.
  - Security report 2026-12-19 fixes (H2, M3, M4, M5 and the MCP lows):
    - Every approval carries the chat's exact parameters in full (`preview.params`, scrollable in the window; vault passphrase shown as "(hidden)") and `preview.complete`. Over 256 KB the window shows a stub, `complete:false`, and `decide` refuses Approve (Deny only). A preview that fails or passes 8 s falls back to the raw parameters.
    - `apikeys.create` preview is the handler's own dry run: owner (community id, or the signed-in user id via users/authenticated), name, description, enabled, expiry, CIDRs, each scope with targets/operations/allowAllOperations, unknown fields, and where the secret goes (`savePath` is now forwarded by `mcp.mjs` for display; `handleRpc` strips it before dispatch). `rawBody` combined with any other field (other than `dryRun`/`savePath`) is refused in `mcp.mjs`, before the prompt (`callProblem`) and in `mcpCloud.ts`.
    - `accounts.switch`: more than one of id/userId/name is refused everywhere. The preview resolves the account through `mcpAccounts.resolve` (same picker `mcpPick` as `switchTo`) and shows force and reloadTabs.
    - Batch previews list every step in full; `$ref`s to earlier read steps (group.info/members, max 10) are resolved by running those reads now; refs to writes say "known only at run time". `roblox.fetch` previews show method, full URL with query, caller headers, full body, csrf, all.
    - `accounts.export` with cookies asks in every mode and is never granted for the session (`alwaysAsk`). Session grants are keyed by `grantKey`: tool + method + host + path class for fetch, community for group writes, owner for key creation, key id, account selector, recovery action, batch op/community set.
    - `accounts.unlock` needs approval; `handleRpc` allows 5 failed unlocks per 10 min (then `rate_limited`), each logged. `mcpAccounts` respects `accounts.enabled` (list returns `enabled:false` and no accounts; recovery status still answers).
    - Authenticated GETs (documented choice): no prompt on public read hosts (groups, users, games, catalog, economy, develop, badges, thumbnails, inventory, friends, presence, avatar, itemconfiguration, gamepasses, followings, points, clientsettings) and listed apis.roblox.com prefixes (`READ_HOSTS`/`READ_APIS` in `mcpApproval.ts`); every other host asks (account settings, billing, messages, www pages ...).
    - `mcp.mjs`: `roxtra_accounts_export` is `readOnlyHint:false`; results with Roblox-user text (`UNTRUSTED` set: report tools, group info/members, batch, fetch, lookups, audit log ...) get a leading `untrustedContent` note; other fields unchanged.
    - The popup reads the mode from the worker (`pending` reply now includes `mode`).
  - Tests: `test/unit/mcp-approval.test.mjs` (modes, deny, timeout, content-script refusal, dry runs, cache, log cap, loose IDs), `test/unit/mcp-dev.test.mjs` (new tools and previews on fake responses), new checks in `mcp.test.mjs`; `mcp-bg.test.mjs` stubs `./mcpDev`. Security-report tests: the "Security report 2026-12-19" sections of `mcp-approval`, `mcp-dev`, `mcp-cloud` and `mcp.test.mjs`, plus `test/unit/mcp-accounts.test.mjs` (switcher-off gate, resolve order). `test/mcp-bench.mjs` runs trusted mode and adds a repeated-read row.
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
- Launching Roblox: every ROXTRA Play/Join goes through `joinGame()` in `src/shared/launch.ts` (lazy `content/roblox-launch.js`): auth ticket (POST auth.roblox.com/v1/authentication-ticket, CSRF handshake, HBA bound token) -> `roblox-player:` URI -> hidden anchor click. Call it synchronously in the trusted click and pass lookups as a promise target (Chromium's user activation lasts 5 s). Never use `roblox://experiences/start` directly: the owner's `roblox:` protocol key went stale after a Roblox update (2026-12-19); it is only the no-ticket fallback. E2E: `test/launch-mock.mjs`.
- `games.roblox.com/.../servers/Public` allows 3 requests per 60 s: never fetch it on page load.
- Roblox's own scripts throw "Maximum call stack size exceeded" on game pages; tests ignore page errors from `rbxcdn.com`.
- Roblox theme tokens are `--color-surface-0..300`, `--color-content-*` on `body.light-theme` / `body.dark-theme`; override with `body.rbx-body`.
- `catalog.roblox.com/v1/catalog/items/details` is POST and needs the CSRF handshake. Thumbnails can return `Pending`; `thumb()` retries.
