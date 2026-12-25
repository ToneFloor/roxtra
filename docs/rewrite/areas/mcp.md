# Remote control (MCP): area spec

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1. No feature code exists yet. Source read: every file listed for `mcp` in `owners.json`, at commit `8921a19`.

Checks behind this page:

- `node --test test/unit/mcp*.test.mjs`: 296 pass, 0 fail, 12.7 s. This is the baseline.
- A throwaway probe against fake Roblox replies. Findings marked **reproduced** come from it. Findings marked **read** come from reading only.
- A bare two-file test extension in Chromium 156, for section 5. It contacted nothing.
- Not checked: a live Roblox call, a real account, Windows, Vivaldi, the installer, the popup in a browser.

## 0. Before building: is the brief right?

- **The bytes are in one place.** MCP is 227,165 of the background worker's 324,745 minified bytes (70%). Every ROXTRA user parses it on each worker start, and it is off by default. Not loading it is the biggest win in this area, and nothing else comes close.
- **A smaller build gives the same speed.** Lazy loading, a read/write queue and one identity cache are the speed gain. About 8,000 lines are endpoint tables with Roblox quirks. Retyping them makes nothing faster, and every money path retyped is a new chance to charge twice. My advice: write the runtime, queue, request use, spend rule and tables new, and port the old unit tests with their assertions unchanged before each area is switched on. If time runs short, cut the retyping, not the tests.
- **"Twice as light" is true for what loads, not for the total.** Total MCP bytes should fall by about a third (Guess, from the duplicate helpers and tables in section 4). Loaded bytes fall by over 90% when MCP is off.
- **"TypeScript strict" does not fit the helper.** The installer copies plain `.mjs` files that Node runs as they are. The installed files are frozen. See section 5.

## 1. Features

There is no setting id. The gate is the optional browser permission `nativeMessaging` plus `mcp.connected` in storage. Both are off by default. Chromium only: Firefox gets no MCP code path and no UI. Account tools also need the account switcher (`accounts.enabled`).

| Feature | Gate, default | Where |
|---|---|---|
| Connect MCP / Disconnect + revoke | click plus permission prompt, off | toolbar popup |
| Activity log: last 100 calls, Clear activity | shown with the MCP row | toolbar popup |
| Share with MCP: sends a two-role report | trusted click each time | community Configure page, Roles tab |
| 3 report tools (`roxtra_status`, `inspect_roles`, `compare_roles`) | work from the last shared report, even if live is down | chat |
| 6 account tools | Connect plus account switcher on | chat |
| 9 community and raw request tools, 1 batch tool | Connect | chat |
| 12 cloud tools: API keys, universes, users, groups | Connect | chat |
| 11 developer reads, plus `group_exile` (a write) | Connect | chat |
| 6 create tools: upload, listing, creations, badge, cloud assets, Creator Store | Connect or saved key | chat |
| 8 experience tools | Connect or saved key | chat |
| 10 operations tools: data stores, servers, Luau, bans, configs, analytics, webhooks, ads, secrets | Connect or saved key | chat |
| 8 economy tools: wallet, trades, buy, inventory, private servers, payouts, watch, favorites | Connect | chat |
| 8 social tools: friends, messages, play, avatar, outfits, profile, group settings, group moderation | Connect | chat |
| 1 live tool: publish a private test build and play it in the Roblox app (`scripts/tools/live.mjs`) | Windows and the program `live`; no browser needed | chat |
| `roxtra_help` | always | chat |
| Dry run on every write that has the argument | per call | chat |
| Offline report reader (`agent.mjs`) | command line | any computer |
| Installer (`install-mcp.ps1`) | command line | Windows |
| Installer (`install-mcp.mjs`) | command line | Linux, macOS |

Total: 85 tools. The 41 area tools hold 467 actions, 273 of them writes. Appendix A lists every tool, action and argument.

**Missing elsewhere:**

- `FEATURES.md` has no MCP entry at all: not the tools, the popup row, the log or Share with MCP. Rule 6 of the plan protects features "in `FEATURES.md`", so MCP is protected only by rule 3. The lead should add it.
- `docs/rovalra-parity.md` has no MCP row. Correct: RoValra has nothing like it.
- `README.md` covers MCP and the offline reader.
- `test/mcp-bench.mjs` has no owner in `owners.json`. It tests this area. I plan to take it.

**No approval prompt.** A connected chat runs every call at once, including spending. That was the owner's decision on 2026-12-20 (`HANDOFF.md`). The plan's safety rule says account actions wait for "a confirm click". For MCP, the one click is Connect. I keep that and flag the conflict.

## 2. Data

### Storage (`chrome.storage.local`, shapes frozen)

- `mcp.connected`: boolean.
- `mcp.log`: up to 100 of `{t, tool, target, result: "ok"|"error"|"dry-run", code?, undo?, ms}`. Written at most every 500 ms.
- `mcp.jobs`: `{[id]: {id, kind, at, state, creator: "user:N", fileHash?, quote?, token?, ids?}}`. Kept 7 days, at most 200. Open spends (`sending`, `unknown`) sort first and outlive the 7 days.
- `eco.watches`: up to 50 of `{id, kind, itemType?, targetId?, at, last}`.
- `mcp.approval`: old key, deleted from local and session storage on install or update. Keep the deletion.

### Files on the user's computer (names and shapes frozen)

- Next to the installed helper: `mcp.mjs`, `agent.mjs`, `tools/`, `oc/`, `node_modules/tweetnacl`, `native-host.json`, `roles.cmd`.
- `roxtra-mcp/link-<16 hex>/report.json` (the shared report) and `bridge.json` `{pipe, token, pid, startedAt}`.
- `apikeys.json` (moved by `ROXTRA_KEYS`): `{updatedAt, keys: [{savedAt, name, creatorType, creatorId, cloudAuthInfo, apikeySecret}]}`. Secrets stay here and are never returned.
- `open-uploads/<sha256>.json`: marks a key upload with a fee and no known outcome.
- Registry entries for Chrome, Chromium and Vivaldi. The installer refuses to replace another host or extension.
- Linux and macOS: everything is in `~/.local/share/Roxtra/MCP`, with `roles.sh` instead of `roles.cmd`. Each browser's own folder gets `NativeMessagingHosts/com.roxtra.roles.json`.
  Folders are 0700, files 0600. The socket is `bridge-<pid>.sock` in the link folder, or in a folder of its own under the temp folder when that path has 104 characters or more. Read `bridge.json` for it.
  A keys file that others can read is refused (`bad_keys_file`), with the `chmod` that fixes it.
- Measured on Ubuntu 26.04 with Chrome 159 without a screen, a user limited to 1900 MB, no Roblox login (2026-12-22): Chrome and the helper use 426 MB together (Pss) right after a start. After 10 idle minutes the chat
  was still connected and the vault still open; the memory at that moment was not measured. After a crash of the browser a chat is answered again in about 7 s.
- After a browser start the vault is locked. `roxtra_accounts_list` says `unlocked: false`, and account calls that need it fail with code `locked`.

### Messages

- Extension pages to worker, `rx-mcp`: `connect`, `status`, `disconnect`, `share`, `clearLog`. Accepted only from our own options and popup pages.
- Page script to worker, `rx-mcp-share` `{snapshot}`. Accepted only from our extension id, top frame, the Configure page of the same community. At most 1 MB and 500 permissions.
- Native port `com.roxtra.roles`: worker sends `connect`, `hello`, `status`, `share`, `disconnect`, `ping` (every 20 s), `rpc_result`. The helper sends `{type: "rpc", id, op, params}`.
- Internal ops: `file.chunk`, `file.drop`, `meta.log`, `meta.capabilities`, `__ping`.
- Chat to helper: MCP over stdio, versions 2025-06-18, 2025-03-26, 2024-11-05.

### Result envelope (frozen)

- Success: `{ok: true, data}`. Failure: `{ok: false, code, error, details?}` with `isError`.
- Dry run: `{dryRun: true, method, url, body?}` plus live quote or current values. Older group tools return current and new values.
- `untrustedContent` marks text that can come from Roblox users: on every answer but those of the saved-account tools, and on every error with `details`. (0.8.0 marked a list of tools.)
- `roxtra_help` holds the error code list. Codes not listed there also exist, such as `insufficient_funds`, `trade_changed`, `target_mismatch`, `not_eligible`, `filtered`, `file_exists`, `not_found`, `signed_out`.
- Undo hints go to the log, not the result.

### Limits

- Native frame 2 MB. Chat line 65,536 characters. Pipe line 1 MiB. Pipe reply 2 MB. Tool output 1.9 MB, else `too_large`.
- One call: 210 s at the helper, 105 s in the worker. No new write starts after 90 s.
- Batch: 1-50 steps, 1-4 at once for neighbouring reads, `$ref` to earlier results in id arguments.
- Files to the worker: 512 KiB pieces, 20 MB each, 4 at a time, 10 minutes, checked by SHA-256.
- Vault unlock: 5 wrong tries in 10 minutes.
- Read cache: 15 s, 100 entries, keyed by login and arguments.

### Roblox endpoints and quirks

- Hosts used: apis, users, groups, accountsettings, accountinformation, games, develop, contacts, badges, twostepverification, presence, locale, itemconfiguration, inventory, economy, economycreatorstats, catalog, trades, thumbnails, publish, privatemessages, premiumfeatures, notifications, localizationtables, gameinternationalization, friends, followings, billing, avatar, auth and adconfiguration, plus Rolimons for values. Only `https://*.roblox.com` passes for user-given URLs.
- CSRF token is kept per login. A 403 with a new token is retried once.
- 429 and read 5xx are retried at most twice, and only if the wait is 5.2 s or less. Writes are never repeated on 5xx.
- Transactions, audit log and revenue throttle hard. They return partial rows with `rateLimited` and `nextCursor`.
- Some buys answer 200 with a refusal inside. The body decides, not the status.
- An upload's success appears only in its status call. The fee is not returned if moderation refuses.
- Roblox silently raises a price below its floor, so we refuse first.
- Roblox can accept permissions and not apply them. We read back and answer `permissions_mismatch`.
- 2-step: a six-digit code answers one challenge and is never stored. A captcha can never be solved here.
- Join links hold a ticket. It goes only to the local launcher, never into a result.

## 3. Rules and edge cases

### Which account or key acts

| Rule | Proof |
|---|---|
| Browser-login actions act as the signed-in account. The login is checked on every request, and a change stops the job (`aborted`, `login_changed`). | `mcp-bg`, `mcp-dispatch` |
| A staged file belongs to the login that staged it. | `mcp-shared`, `mcp-dispatch` |
| Key actions act as the key's owner, not the browser account. `apiKeyId` wins, else owner plus scope. Several fitting owners: `pick_key`. | `mcp-oc` |
| `assign_role` and `unassign_role` need a user's key. | `mcp-social` |
| An owner argument on an action that ignores it is refused, so no answer is about the wrong user. | `mcp-dispatch` |
| Account tools never return cookies unless `includeCookies` is left on in export. The default is on, and frozen. | `mcp-accounts` |

### Money

| Rule | Proof |
|---|---|
| Order: look for an open spend, re-read the live price, compare exactly, save the job, send once. | `mcp-economy`, `mcp-create` |
| Any difference refuses with `price_changed`. An unreadable price refuses with `price_unknown`. | same, plus `mcp-experience` |
| No clear answer (timeout, dropped connection, 408, 5xx): `unknown_outcome`. The same user, action and target is refused until a re-read proves it went through, or `force: true`. | same, plus `mcp-ops-worker` |
| `force` sends the same idempotency token again. A refused resend does not close the first try. | `mcp-create`, `mcp-shared` |
| Spends under this rule: clothing upload, publish, restock, bulk price update, bundle, badge after the free quota, DevEx, buy, buy resale, private server create and renewal, one-time payout, ads, sponsored items, community create and rename. | one or more tests each |
| Key uploads with a fee: one attempt, marked on disk. | `mcp-create-oc` |
| Price-only edits (passes, products, subscriptions, experience price, Creator Store) need the exact old price. They spend nothing. | `mcp-experience`, `mcp-create-oc` |
| Trade accept needs both sides exactly as `get` showed them. | `mcp-economy` |
| Two chats buying the same thing at once: safe today only because calls run one at a time. | **untested** |
| `roxtra_group_create_role` costs Robux and has none of these guards. | **untested, bug B1** |
| `roxtra_roblox_fetch` can buy anything with a raw POST and no guard. | **untested**, by design |

### Dry run

- Promise: a dry run sends no write, saves no job and moves no watch baseline.
- `mcp-dispatch` runs every action of all 40 area tools with `dryRun: true` and accepts only reads. `mcp-worker` and `mcp-dev` cover the older tools.
- `translate_text` ignores `dryRun` and sends its request. It changes nothing on Roblox and is classed as a read. **Reproduced.** The new version honours it.
- `roxtra_help` says "most" write tools accept it. These have no `dryRun` argument: unlock, save current, export and recovery.

### Safety and privacy

| Rule | Proof |
|---|---|
| Ids and names can never change a URL's path. | `mcp-ops-key`, `mcp-ops-worker` |
| Webhook URLs, secrets, card details, 2-step codes and the DevEx password never appear in a result, job or log. | `mcp-ops-worker`, `mcp-economy`, `mcp-social` |
| A bridge needs the 32-byte token in `bridge.json`. | `mcp` |
| Disconnect stops the port, aborts running calls and deletes the report. If that fails, the button stays "Disconnect". | `mcp-bg`; the popup part is **untested** |
| The worker does not auto-update during a call. | `mcp-dispatch` |
| A bad or foreign share message is refused. | `mcp-bg`, `e2e-groupconfig` |
| The port reopens at browser start, after an update, when the popup or a share asks, and a minute after the helper went away by itself (then every five). Only while the permission and `mcp.connected` are both there. A bridge the user disconnected stays off. | `mcp-bg` |
| Two browser profiles connected at once: the last one owns the bridge. | **untested** |
| Installer refuses a foreign host entry. | **untested** |

## 4. Known problems

### Bugs that can cost Robux or lose data

- **B1. Creating a role can pay twice. Reproduced.** Two calls after a 504 sent two POSTs. There is no job and no price check, and the dry run only says "may cost Robux". `src/background/mcpRoblox.ts:539`.
- **B2. Changing the avatar can strip it. Reproduced.** If Roblox answers 200 in a shape we cannot read, `wornAssets` returns an empty list. The write then sends only the new item. `src/background/mcpSocial.ts:261-265, 296`. Colours, scales and emotes use the same pattern (`:304-320`), and so does saving an outfit from the current look (`:343`).
- **B3. API key secrets can be lost. Reproduced.** `saveKey` reads, adds and rewrites the file with no lock (`scripts/mcp.mjs:539`). Two threads saving 200 keys kept 133 and 119 in two runs, with no error. Roblox shows a secret once. The file is also checked only after the key was created.
- **B4. Private server access drops people without saying so. Reproduced.** 60 users in, 50 sent. The schema allows 100. `src/background/mcpEconomy.ts:46, 558-559`.
- **B5. A retried trade can go out twice. Read.** `send` and `counter` are not under the unknown-outcome rule. `src/background/mcpEconomy.ts:332-361`.
- **B6. Some calls never get an answer. Reproduced.** A chat line over 65,536 characters gets a reply with `id: null`, so the client keeps waiting (`scripts/mcp.mjs:28, 735`). The schemas allow a 4,000,000-character Luau script and a 100,000-character server script.
- **B7. "Not connected" after the write was sent. Reproduced.** If the helper host dies mid-call, the answer is `not_connected` with the text for a bridge that is down (`scripts/mcp.mjs:488, 502-503`). A chat will retry. The host's own `timeout` and `disconnected` replies carry no code (`:61, :109`).
- **B8. The log loses entries at worker start. Reproduced.** Three calls at once kept one entry. Each loads its own copy. `src/background/mcpLog.ts:111-122`.

### Slow paths

- **S1. 227 KB parsed by everyone on every worker start. Measured.** See section 0. I did not measure the milliseconds.
- **S2. Reads wait in line. Reproduced.** Six reads of 150 ms took 908 ms. All calls share the account switcher's queue (`src/background/mcp.ts:173`), and the helper chains them as well.
- **S3. Waiting blocks the account switcher. Reproduced.** An upload status call with `wait: 11` held the switcher for 9.95 s. The limit is 45 s. Backoff waits do the same.
- **S4. Retry inside retry. Reproduced.** One throttled revenue read made 9 requests over 7.9 s. `src/background/mcpDev.ts:40-65`.
- **S5. "Who am I" is asked again on every call. Reproduced.** Three equal wallet reads made 6 requests. The lookup is written five times, once each in Cloud, Create, Economy, Ops and Social.
- **S6. The 40 area tools are never cached**, though `roxtra_help` says equal reads within 15 s are. `src/background/mcpLog.ts:131`.
- **S7. A write can break read sharing. Reproduced.** After a write, a finishing old read deletes the newer read's shared entry, so the next caller sends again. `src/background/mcpLog.ts:153`.
- **S8. Watches are checked one by one**, up to 50 (`src/background/mcpEconomy.ts:737`). Catalog details accepts a list. **Read.**
- **S9. Wearing an outfit starts one ownership read per item, all at once** (`src/background/mcpSocial.ts:365`). Everything else is capped at 4. **Read.**
- **S10. Each reply is turned into text two or three times** to check its size. **Read.**
- The tool list is 97,400 bytes in every chat, about 24,000 tokens (Guess: 4 characters a token). It is frozen, so I leave it.

### Smaller

- Following all pages throws every row away when page 21 exists. `src/background/mcpRoblox.ts:358`. **Read.**
- `share_grant` allows 100 assets in the schema and 50 in code. `keyword_update` allows 1,000 characters and then 100. Both answer with an error. **Read.**
- The unlock limit resets when the worker restarts. **Read.**

### Duplicate work

- Request, dry run, paging and parallel helpers are written again in 4-6 modules.
- Action lists and limits live twice, in the worker and in the helper. B4 and the two mismatches above come from that.

### Tried and found nothing

- Dry runs of all 266 writes, URL path injection, a login change mid-upload, secrets in results, `force` token reuse, foreign share senders. The existing tests hold, and I found no hole by reading.

## 5. New design

### What the browser allows (tested)

- `import()` does not work in an extension's service worker. Chromium refuses it.
- `importScripts()` on first use also fails, unless the file was already imported during the worker's `install` event.
- With that one import at install, it works. After a browser restart the file was **not** loaded at start and loaded on demand. After a new version was put in place while the browser was closed, the new file loaded.
- **Not proven:** the same after `chrome.runtime.reload()`, which the auto-updater uses. My probe got no answer there, and I cannot tell if the probe or the browser was at fault. This must be checked on the owner's PC before the design is locked.
- If it fails, the fallback is one worker file that is smaller but always loaded. The target then drops to about a third off.

### Files

```
src/features/mcp/
  gate.ts            always in the worker: messages, permission, reconnect
  runtime.ts         port, calls, deadlines, queue
  log.ts             activity log
  spend.ts           MCP's side of the shared payment gate: old jobs, `force`, settle, answers
  public.ts          what other areas may import: `shareSnapshot`, popup row data
  staging.ts         files coming from the helper
  contract/          one table per tool group: actions, read or write, limits, needs, owner arguments
  ops/               groups, accounts, cloud, dev, create, experience, ops, economy, social
  ui/                popup row and activity list
  helper/            mcp.mjs, agent.mjs, tools/, oc/, install-mcp.ps1
```

- Endpoint tables hold method, path, body and quirk. One runner does the dry run, guard, send and read-back. A new action is one row.
- `contract/` is the only place for limits and read/write class. The build writes the helper's `tools/*.mjs` from it. A test compares the output of `tools/list` with 0.8.0, byte for byte.
- The helper stays `.mjs` with JSDoc types checked by `tsc`. At cut-over it moves to `scripts/`, so the installed names do not change.

### What loads when

| State | Loaded | Target | Today |
|---|---|---|---|
| Not connected | gate | 6 KB | 227 KB |
| Connected, idle | gate, runtime, log | 25 KB | 227 KB |
| One call | plus its group, and `spend` if it can pay | 60 KB | 227 KB |
| Content scripts | nothing. Share with MCP is one message. | 0 | 0 |

The targets are budgets to enforce in the build, not measurements.

### Queue

- Reads run together, at most 6. Writes, batches with a write, and account switches run alone.
- The login is checked before each request, as now.
- A call that only waits (upload status, backoff) gives its place back, then checks the login again.
- **Every spend goes through the shared payment gate** (plan decision 10, owned by `catalog-buying`). Section 6 lists what MCP needs from it.
- Spends keep one lock from the open-spend check until the job is saved and settled. Without it, parallel calls would break the "never twice" rule.
- Job, log and watch writes each go through one chain.
- The helper answers reads as they finish and keeps writes in order.
- Expected: six 150 ms reads in about 200 ms instead of 908.

### Requests

- All requests use core's layer: one retry policy, one backoff, shared reads.
- Price, balance and ownership checks before a spend always skip the cache.
- "Who am I" is cached per login and dropped when the login changes.
- Area reads get the 15 s cache that the help text promises. Status, watch, server and join reads do not.

### Bug fixes and the frozen contract

- B1: save a job before the POST. After an unknown outcome, re-read the roles. Same name and rank found means it went through. Otherwise answer `unknown_outcome`. The tool has no `force` argument, so the way out needs a decision (section 8).
- B2: refuse with `lookup_failed` when the avatar cannot be read whole. Send nothing.
- B3: a lock file plus a check of `apikeys.json` before the key is created.
- B4: send in groups of 50, and report what was sent if a later group fails.
- B5: put `send` and `counter` under the spend rule. Settle by reading outbound trades.
- B6: accept lines up to the 1 MiB pipe limit. Over that, answer with the caller's id and `too_large`. A 4 MB script still cannot pass, and the answer now says so.
- B7: once a write was sent, answer `timeout` with "may still have run".
- B8, S7: load the log once. Delete a shared read only if it is still the same one.
- B3, B4, B6, B7 and B8 change answers only where the old answer was wrong or missing.

### UI

All motion comes from the shared kit. No transition is written here.

- **Popup row.** One line: "Remote control", a state word, one button. States: Off, Connecting, Connected, Problem. The state word cross-fades and the button label swaps in place with a fixed width. The long explanation moves behind "?".
- Both buttons are plain. The popup's one filled button is "All settings", and settings-ui puts MCP behind "More".
- **Failure** shows one sentence under the row. Its space opens with the kit's expand motion, and the button works at once.
- **Activity list.** Behind an "Activity" tab or fold. A row has time, tool, result and target. A new row slides in at the top and the rest move down. Clear fades the rows and shows "No MCP calls yet." At most 100 rows, and only visible ones are built.
- **Results** use words as well as colour: ok, error, dry run.
- **Streamer mode** masks targets and Robux amounts, because targets hold user and community ids. The old popup does not do this.
- **Share with MCP.** Same place and same trusted-click check. The label goes Share, Sharing, Shared. The button cannot be clicked while it fades in.
- Reduced motion: every change is instant.
- Texts that the old tests read stay the same.

## 6. Needs

### Needs from core

- **Worker chunks:** `loadWorkerPart(name)`. It imports all parts once in the `install` event and loads one on demand later. Every area with worker code gains from it. A failed load must be a clear error, never silence.
- **Request layer** in the worker with: login-bound requests that stop when the login changes, "do not send after this time", retry that never repeats a write on 5xx, a `live` flag that skips the cache, multipart, one 2-step answer, and raw status plus headers.
- **Exclusive and shared lock** with the account switcher. Today it is only exclusive (`serialAccountOp`). The accounts owner must agree.
- **From accounts:** `loginMark()` and the six account actions as functions, loaded on demand.
- **Storage:** an atomic "read, change, write" for one key, with the old shapes.
- **Updater:** a "busy" check that MCP can join. Today `updates.ts` calls `mcpBusy`.
- **Build:** a size budget per part, `scripts/` copied unbundled, and `tools/*.mjs` written from the contract.

### Needs from ui

- Popup row with state word, button and "?" text.
- Expandable message under a row.
- List with add, clear and empty state, building only visible rows.
- Button with a busy state and fixed width.
- Streamer mask for one span of text.

### From other areas

- **Payment gate (`catalog-buying`).** MCP needs more than a buy button does:
  - It works in the worker, with no page and no confirm dialog.
  - It covers any spend, not only catalog items: uploads, badges, payouts, ads, DevEx, role creation. The key is account, action and target. The unit is Robux or micro-dollars.
  - `force` sends again with the same token. A settle function proves a payment from a live re-read. A payment can stay "pending".
  - An unknown outcome from a page blocks the same buy through MCP, and the other way round.
  - Open entries in the old `mcp.jobs` still block after the update. The old shape stays.
  - If the gate lands without these, MCP spends wait. I do not build a second gate.
- **Accounts:** yes to recovery `status` becoming read-only (plan decision 4), and to export without logins while the vault is locked. Recovery at worker start is not part of the lazy MCP code.
- **Trades-money:** Rolimons values and the fee maths for trades. **Servers:** the launch link and private server parser.
- The popup page belongs to settings-ui. They draw the row from my status and log calls. If they prefer, I deliver the row as one part.
- The Share button belongs to communities. They call one function, `shareSnapshot(snapshot)`, which returns `{ok}` or `{ok: false, error}`.

## 7. Test plan

### Old scripts and tests

- `test/e2e-groupconfig.mjs` covers Share with MCP, also when not connected. It runs through `RX_OUT`.
- No browser script clicks Connect, Disconnect, Clear activity or reads the log. That is a gap. It needs a fake `connectNative`.
- `test/mcp-bench.mjs` and `scripts/bench-mcp-cloud.mjs` measure round trips and reply sizes. I keep both and point them at the new files.
- The 17 unit files (296 tests) are ported with new import paths. No assertion changes, except where a bug above was itself asserted. Each such case gets listed here with its reason.

### Unit tests to add (each must fail on the old code or on a broken copy)

Money:

1. Role creation: 504, then the same call. One POST only.
2. Trade send and counter: timeout, then retry. One POST only.
3. Two equal buys at the same moment. One POST only.
4. An unknown buy from a page, then the same buy through MCP, and the reverse. Both are refused. Also: a spend while six reads run. The order stays check, save, send.
5. A price check never comes from the cache.
6. Open jobs written by 0.8.0 still block a second payment.

Logins:

7. An account switch during parallel reads: no reply mixes two accounts.
8. A switch while an upload status call waits: the switch runs at once, the wait stops.
9. The identity cache empties on a login change.

Data loss:

10. Two processes save keys at once. Both are kept.
11. A damaged keys file stops the call before a key is created.
12. An unreadable avatar: no write for wear, remove, colours, scales, emotes and outfit from current.
13. 60 users to a private server: all sent, or refused.
14. Ten log entries at worker start: all kept.
15. Old `mcp.log`, `mcp.jobs` and `eco.watches` load unchanged.

Contract:

16. `tools/list` equals 0.8.0 byte for byte.
17. Recorded results of every tool from the old code on the fake Roblox, compared with the new code.
18. An oversize call is answered with its own id.
19. The host dies after a write was sent: the answer says it may have run.
20. Schema limits equal worker limits, for every list and text argument.
21. MCP off: no MCP part loads.

### Needs the owner's PC

- The lazy parts after a real auto-update, in Chrome and Vivaldi. This is the first check of Phase 2.
- Installer over an existing 0.8.0 install.
- One real read, and one dry run, through a real chat.

## 8. Open questions

All answered by the plan. 1: role creation got `expectedPrice`, no `force` (27). 2: trades need no new argument; the tool reads the trades to settle (27).
3 and 4: yes (29). 5: yes, with `nextCursor`. 6: raw spends go through the payment record (28).

## 9. Every owned file

| File | Fate |
|---|---|
| `scripts/mcp.mjs` | rewritten as `scripts/mcp.mjs`, same installed name |
| `scripts/agent.mjs` | rewritten, same commands and output, same name |
| `scripts/install-mcp.ps1` | kept in behaviour, paths changed at cut-over |
| `scripts/bench-mcp-cloud.mjs` | kept, new paths |
| `scripts/oc/request.mjs` | rewritten: keys file, scope pick, key requests, upload marks |
| `scripts/oc/create.mjs`, `experience.mjs`, `ops.mjs` | merged onto one key-request runner, same installed names |
| `scripts/oc/file.mjs` | rewritten: file checks, pieces, hash |
| `scripts/tools/create.mjs`, `economy.mjs`, `experience.mjs`, `ops.mjs`, `social.mjs`, `shared.mjs` | written by the build from `contract/`, same installed names |
| `src/background/mcp.ts` | split into `gate.ts`, `runtime.ts`, `staging.ts` |
| `src/background/mcpLog.ts` | `log.ts`. The cache goes to core, the read/write class to `contract/` |
| `src/background/mcpRoblox.ts` | requests go to core, money to the shared gate and `spend.ts`, community actions to `ops/groups.ts` |
| `src/background/mcpCloud.ts` | `ops/cloud.ts` |
| `src/background/mcpDev.ts` | `ops/dev.ts`. Its own backoff is dropped for core's |
| `src/background/mcpCreate.ts` | `ops/create.ts` |
| `src/background/mcpExperience.ts` | `ops/experience.ts` |
| `src/background/mcpOps.ts` | `ops/ops.ts` |
| `src/background/mcpEconomy.ts` | `ops/economy.ts` |
| `src/background/mcpSocial.ts` | `ops/social.ts` |
| `src/shared/mcp.ts` | message names and types go to `contract/`, same strings |
| `test/unit/mcp.test.mjs`, `mcp-shared.test.mjs` | ported: helper, bridge, schemas |
| `test/unit/mcp-bg.test.mjs`, `mcp-worker.test.mjs`, `mcp-accounts.test.mjs` | ported: gate, runtime, log, accounts |
| `test/unit/mcp-dispatch.test.mjs` | ported: the dry-run sweep of all actions |
| `test/unit/mcp-roblox.test.mjs` | ported: requests, spend rule, groups |
| `test/unit/mcp-cloud.test.mjs`, `mcp-dev.test.mjs` | ported |
| `test/unit/mcp-create.test.mjs`, `mcp-create-oc.test.mjs` | ported |
| `test/unit/mcp-experience.test.mjs`, `mcp-economy.test.mjs`, `mcp-social.test.mjs` | ported |
| `test/unit/mcp-oc.test.mjs`, `mcp-ops-key.test.mjs`, `mcp-ops-worker.test.mjs` | ported |

Nothing is dropped.

## Appendix A. Every tool

Generated from the 0.8.0 schemas. `*` is required. `a..b` after a list is its length. `≤` is the longest text. In "Needs", `a^b` means exactly one, `a|b` at least one, and `x|dryRun` means not needed for a dry run.

Results use the envelope in section 2. The tool descriptions in `scripts/tools/` and `scripts/mcp.mjs` name the main fields, and test 17 freezes the exact ones. Results worth knowing:

- Lists return their rows with `count` and `nextCursor`. Throttled lists add `rateLimited`.
- `group_set_member_role` and `group_accept_join` return the ids attempted and completed.
- Spends return `jobId`, plus the fee or price paid where Roblox confirms it. `reconciled: true` means an earlier try went through and nothing new was sent.
- `upload` returns `jobId` first. Only `status` gives the item id, moderation state and fee.
- `datastores` `set` and `delete` return `previous`.
- `watch` `check` returns only what changed.
- Long key actions (`luau run`, `cloud_assets upload`, `analytics query`) return a task or operation id to poll.

Actions that use a saved API key, not the browser login: all of `datastores`, `memorystore`, `luau`, `bans` and `secrets`; in `servers` `restart_all`, `test_start`, `test_get`, `test_stop`, `run_on_server`, `server_task`, `publish_message`; in `analytics` `query`, `dimension_values`, `result`, `benchmarks`; in `cloud_assets` `upload`, `operation`, `get`, `update`, `rollback`, `archive`, `restore`, `download`, `quotas`, `generate_speech`; in `creator_store` `get`, `publish`, `update`; in `places` everything but `revert`; `localization` `translate_text`; `experience_comms` `notify_user`; `inventory` `cloud_list`; `group_moderation` `assign_role`, `unassign_role`.

- `roxtra_status` (read): no arguments
- `roxtra_inspect_roles` (read): no arguments
- `roxtra_compare_roles` (read): `from:int; to:int`
- `roxtra_batch`: `steps*:[object]1..50; stopOnError:bool; concurrency:int1..4; dryRun:bool`
- `roxtra_accounts_list` (read): `check:bool`
- `roxtra_accounts_unlock`: `passphrase*:str≤1024`
- `roxtra_account_switch`: `id:str; userId:int; name:str; force:bool; reloadTabs:bool; dryRun:bool`
- `roxtra_account_save_current`: no arguments
- `roxtra_accounts_export`: `includeCookies:bool`
- `roxtra_accounts_recovery`: `action*:status|restore|discard`
- `roxtra_group_info` (read): `groupId*:int; includePermissions:bool; fields:[str]1..50`
- `roxtra_group_join`: `groupId*:int; dryRun:bool`
- `roxtra_group_members` (read): `groupId*:int; kind:members|joinRequests; roleId:int; limit:int1..100; cursor:str; all:bool; compact:bool; excludeOwner:bool; fields:[str]1..50`
- `roxtra_group_accept_join`: `groupId*:int; userId:int; all:bool; dryRun:bool`
- `roxtra_group_create_role`: `groupId*:int; name*:str; description:str(empty ok); rank*:int1..254; usingGroupFunds:bool; hidden:bool; dryRun:bool`
- `roxtra_group_update_role`: `groupId*:int; roleId*:int; name:str; description:str(empty ok); rank:int0..255; hidden:bool; dryRun:bool`
- `roxtra_group_set_role_permissions`: `groupId*:int; roleId*:int; permissions:object; grantAll:bool; dryRun:bool`
- `roxtra_group_set_member_role`: `groupId*:int; userId:int; userIds:[int]1..2000; roleId*:int; dryRun:bool`
- `roxtra_roblox_fetch`: `url*:str; method:GET|POST|PATCH|PUT|DELETE; body:any; headers:object; csrf:bool; fields:[str]1..50; all:bool; dryRun:bool`
- `roxtra_apikeys_scopes` (read): `groupId:int; creatorType:User|Group; creatorId:int; full:bool`
- `roxtra_apikeys_list` (read): `groupId:int; creatorType:User|Group; creatorId:int; limit:int; cursor:str; reverse:bool; allPages:bool; maxPages:int; name:str; enabled:bool; full:bool`
- `roxtra_apikey_get` (read): `apiKeyId*:str; full:bool`
- `roxtra_apikey_create`: `name:str; description:str(empty ok); groupId:int; creatorType:User|Group; creatorId:int; scopes:[any]..; allowedIps:[str]..; allowedCidrs:[str]..; enabled:bool; isEnabled:bool; expirationTime:str; rawBody:object; dryRun:bool; savePath:str≤4096`
- `roxtra_apikey_update`: `apiKeyId*:str; name:str; description:str(empty ok); enabled:bool; isEnabled:bool; allowedIps:[str]..; allowedCidrs:[str]..; expirationTime:str(empty ok)|null; scopes:[any]..; scopeMode:merge|replace; dryRun:bool; full:bool`
- `roxtra_apikey_revoke`: `apiKeyId*:str; dryRun:bool`
- `roxtra_universes_list` (read): `groupId:int; userId:int; creatorType:User|Group; creatorId:int; includeArchived:bool; privacy:all|public|private; search:str; maxPages:int; full:bool`
- `roxtra_universe_from_place` (read): `placeId:int; placeIds:[int]1..100`
- `roxtra_users_by_names` (read): `usernames*:[str]1..1000; excludeBannedUsers:bool`
- `roxtra_user_info` (read): `userId:int; includeGroups:bool; full:bool`
- `roxtra_user_groups` (read): `userId:int; userIds:[int]1..100; savedAccounts:bool; groupId:int; minRank:int0..255; full:bool`
- `roxtra_groups_search` (read): `keyword*:str; limit:int; cursor:str; full:bool`
- `roxtra_group_exile`: `groupId*:int; userId*:int; dryRun:bool`
- `roxtra_my_experiences` (read): `groupId:int; userId:int; includeArchived:bool; sort:playing|visits|favorites|likes|updated; limit:int1..100`
- `roxtra_game_stats` (read): `universeId:int; universeIds:[int]1..100`
- `roxtra_universe_places` (read): `universeId*:int; all:bool; cursor:str≤2000`
- `roxtra_asset_info` (read): `assetId*:int; versions:published|saved; limit:int1..100; cursor:str≤2000`
- `roxtra_monetization` (read): `universeId*:int; kind:all|passes|products; includeSales:bool; limit:int1..200`
- `roxtra_group_revenue` (read): `groupId*:int; period:day|week|month|year`
- `roxtra_group_transactions` (read): `groupId*:int; transactionType:str≤40; limit:int1..100; pages:int1..5; cursor:str≤2000`
- `roxtra_group_audit_log` (read): `groupId*:int; actionType:str≤60; userId:int; limit:int1..100; pages:int1..5; cursor:str≤2000`
- `roxtra_group_member_lookup` (read): `groupId*:int; usernames:[str≤50]1..50; userIds:[int]1..50; includeRoles:bool`
- `roxtra_badges` (read): `universeId:int; badgeId:int; all:bool; cursor:str≤2000`
- `roxtra_user_lookup` (read): `userIds:[int]1..100; usernames:[str≤50]1..100; details:bool`
- `roxtra_upload` (op `create.upload`)
  - Reads: preflight, status
  - Writes: upload
  - Needs: `preflight(assetType); upload(assetType, file, name, expectedFee|dryRun); status(jobId^operationId^assetId^assetIds)`
  - Args: `assetType:Shirt|Pants|Tshirt|Image|Decal|Audio; groupId:int; file:str≤4096; name:str≤100; description:str≤1000(empty ok); expectedFee:int0..100000000; force:bool; jobId:str/^[\w-]+$/≤100; operationId:str/^[\w-]+$/≤100; assetId:int; assetIds:[int]1..100; wait:int0..45; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_listing` (op `create.listing`)
  - Reads: quote, get, restock_quote
  - Writes: publish, update, unschedule, rename, restock, bulk_update, delist_permanently
  - Needs: `quote(assetId^bundleId); publish(assetId^bundleId, expectedFee|dryRun); get(assetId^bundleId); update(assetId^bundleId); unschedule(assetId^bundleId); rename(assetId^bundleId, name|description); restock_quote(assetId^bundleId, quantity); restock(assetId^bundleId, quantity, expectedFee|dryRun); bulk_update(assetTypes, payload); delist_permanently(assetId^bundleId)`
  - Args: `assetId:int; bundleId:int; groupId:int; price:int0..100000000; expectedFee:int0..100000000; expectedPrice:int0..100000000; expectPrice:int0..100000000; isFree:bool; onSale:bool; limited:bool; quantity:int; limitPerUser:int0..100000000; resellable:bool; resaleForever:bool; regionalPricing:bool; saleLocation:ShopAndAllExperiences|ExperiencesOnly|ShopOnly|ShopAndPlaces; placeIds:[int]1..50; name:str≤100; description:str≤1000(empty ok); onSaleTime:str≤40; offSaleTime:str≤40; assetTypes:[str≤40]1..20; payload:object; force:bool; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_creations` (op `create.creations`)
  - Reads: list, details, folders, folder_items, bundle_quote, bundle_status, violations, appeal_eligibility, appeal_status
  - Writes: folder_create, folder_rename, folder_delete, folder_add, folder_remove, bundle_create, appeal_item, appeal_metadata
  - Needs: `details(assetIds); folder_create(name); folder_rename(folderId, name); folder_delete(folderId); folder_items(folderId); folder_add(folderId, assetIds); folder_remove(folderId, assetIds); bundle_quote(bundleType, name, assetIds); bundle_create(bundleType, name, assetIds, expectedFee|dryRun); bundle_status(creationStatusId); appeal_eligibility(violationId^assetId); appeal_item(violationId^assetId); appeal_status(assetId^bundleId, metadataAppealType); appeal_metadata(assetId^bundleId, metadataAppealType)`
  - Args: `groupId:int; assetType:str≤40; archived:bool; limit:int1..100; cursor:str≤2000; assetIds:[int]1..100; assetId:int; bundleId:int; folderId:str/^[\w-]+$/≤100; name:str≤100; description:str≤1000(empty ok); bundleType:Body|DynamicHead|Shoes|AvatarAnimations; assetQuantities:object; expectedFee:int0..100000000; creationStatusId:str/^[\w-]+$/≤100; violationId:str/^[\w-]+$/≤100; force:bool; appealType:appeal|fixed; message:str≤1000(empty ok); optOutOfMessages:bool; metadataAppealType:int0..100; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_badge` (op `create.badge`)
  - Reads: quota
  - Writes: create, update, icon, reorder, delete_owned
  - Needs: `quota(universeId); create(universeId, name, expectedFee|dryRun); update(badgeId); icon(badgeId, file); reorder(universeId, badgeIds); delete_owned(badgeId)`
  - Args: `universeId:int; badgeId:int; name:str≤50; description:str≤1000(empty ok); file:str≤4096; expectedFee:int0..100000000; paymentSource:User|Group; enabled:bool; badgeIds:[int]1..100; upperBound:int; lowerBound:int; force:bool; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_cloud_assets` (op `create.cloud_assets`)
  - Reads: operation, get, download, quotas, dependencies, deep_copy_status, audio_metadata, share_get, package_notes, packages
  - Writes: upload, update, rollback, archive, restore, generate_speech, deep_copy, share_grant, share_revoke, set_package_note
  - Needs: `upload(file, assetType, name); operation(operationId); get(assetId); update(assetId); rollback(assetId, version); archive(assetId); restore(assetId); download(assetId, savePath); generate_speech(universeId, text); dependencies(assetId); deep_copy(assetId); deep_copy_status(assetId); audio_metadata(assetId^assetIds); share_get(assetId); share_grant(assetId^assetIds, subjectType, subjectId); share_revoke(assetId, subjectType, subjectId); package_notes(assetId); set_package_note(assetId, version, message); packages(universeId)`
  - Args: `apiKeyId:str≤100; groupId:int; userId:int; assetId:int; assetIds:[int]1..100; file:str≤4096; assetType:Decal|Image|Audio|Model|Animation|Video|Mesh; name:str≤100; description:str≤1000(empty ok); expectedFee:int0..100000000; operationId:str/^[\w-]+$/≤100; readMask:str≤300; version:int; savePath:str≤4096; overwrite:bool; force:bool; universeId:int; text:str≤2000; speechStyle:object; subjectType:User|Group|Universe; subjectId:int; permission:Use|Edit; withDependencies:bool; message:str≤1000(empty ok); limit:int1..100; cursor:str≤2000; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_creator_store` (op `create.creator_store`)
  - Reads: get, search, seller_ledger
  - Writes: publish, update
  - Needs: `get(assetId); publish(assetId, assetType); update(assetId)`
  - Args: `apiKeyId:str≤100; groupId:int; userId:int; assetId:int; assetType:Model|Plugin|Audio|Decal|MeshPart|Video|FontFamily; priceCents:int0..100000000; expectedPrice:int0..100000000; published:bool; query:str≤200; category:Model|Plugin|Audio|Decal|MeshPart|Video|FontFamily; ledger:balance|payments|payouts; limit:int1..100; cursor:str≤2000; dryRun:bool`
- `roxtra_experience` (op `exp.experience`)
  - Reads: get, eligibility, playability, start_place_get, age_restriction, geo_restriction, templates
  - Writes: update, place_update, activate, deactivate, start_place_set, start_place_clear, rating_submit, age_restriction_set, geo_restriction_set, create, add_place
  - Needs: `get(universeId); update(universeId, settings); place_update(placeId, settings); activate(universeId); deactivate(universeId); playability(universeId^universeIds); start_place_get(universeId); start_place_set(universeId, placeId^enabled); start_place_clear(universeId); rating_submit(universeId); age_restriction(universeId); age_restriction_set(universeId, minimumAge); geo_restriction(universeId); geo_restriction_set(universeId, restrictedCountries); create(templatePlaceId); add_place(universeId, templatePlaceId)`
  - Args: `universeId:int; universeIds:[int]1..50; placeId:int; groupId:int; templatePlaceId:int; isPublish:bool; settings:object; expectedPrice:int0..100000000; enabled:bool; dataStoreLocation:object; minimumAge:int0..99; restrictedCountries:[str≤200]0..300; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_experience_media` (op `exp.experience_media`)
  - Reads: icon_get, thumbnails, home_list, home_status, home_personalization
  - Writes: icon_set, thumbnail_upload, thumbnail_delete, thumbnails_order, home_upload, home_personalize, home_delete
  - Needs: `icon_set(file); thumbnail_upload(file); thumbnail_delete(imageId); thumbnails_order(imageIds); home_upload(file); home_status(operationIds); home_personalization(status); home_personalize(homepageThumbnailIds); home_delete(homepageThumbnailIds)`
  - Args: `universeId*:int; file:str≤4096; languageCode:str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12; imageId:int; imageIds:[int]1..50; operationIds:[str≤200]1..50; homepageThumbnailIds:[str≤200]1..50; status:str≤40; personalizationId:str≤200; limit:int1..100; cursor:str≤2000; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_places` (op `exp.places`)
  - Reads: instance_get, instance_children, instance_operation
  - Writes: publish, revert, rollback, instance_update
  - Needs: `publish(universeId, file); revert(versionNumber); rollback(universeId, versionNumber); instance_get(universeId); instance_children(universeId); instance_update(universeId, instance, updateMask); instance_operation(universeId, operationId)`
  - Args: `universeId:int; placeId*:int; file:str≤4096; versionType:Saved|Published; versionNumber:int; instanceId:str/^[\w-]+$/≤64; instance:object; updateMask:str≤200; operationId:str/^[\w-]+$/≤100; limit:int1..100; cursor:str≤2000; apiKeyId:str≤100; groupId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_game_store` (op `exp.game_store`)
  - Reads: pass_get, pass_sales_limit, product_get, gifting_get, subscriptions, subscription_get, subscription_analytics, subscription_prices, commerce, shops, affiliate_links
  - Writes: pass_create, pass_update, pass_revoke, product_create, product_update, gifting_set, subscription_update, commerce_status, affiliate_create, affiliate_update
  - Needs: `pass_get(universeId); pass_create(universeId, name); pass_update(universeId, gamePassId); pass_sales_limit(universeId); pass_revoke(gamePassId); product_get(universeId); product_create(universeId, name, price); product_update(universeId, productId); gifting_get(universeId); gifting_set(universeId, enabled); subscriptions(universeId); subscription_get(universeId, subscriptionId); subscription_update(universeId, subscriptionId); subscription_analytics(universeId, query); subscription_prices(universeId); commerce(universeId); commerce_status(universeId, commerceProductId, status); shops(universeId^groupId); affiliate_create(universeId, campaignName); affiliate_update(linkId)`
  - Args: `universeId:int; gamePassId:int; productId:int; name:str≤200; description:str≤4000(empty ok); price:int0..100000000; isForSale:bool; isManagedPricingEnabled:bool; file:str≤4096; expectedPrice:int0..100000000; enabled:bool; subscriptionId:str/^[\w-]+$/≤100; priceInRobux:int0..100000000; basePriceId:str≤200; expectedBasePriceId:str≤200; query:object; commerceProductId:int; status:int0..5; groupId:int; campaignName:str≤200; launchData:str≤200; fallbackType:Profile|Home; linkId:str≤200; limit:int1..100; cursor:str≤2000; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_collaborators` (op `exp.collaborators`)
  - Reads: list, teamcreate_get, teamcreate_members, playtesters, playtesters_check
  - Writes: grant, revoke, change, teamcreate_set, teamcreate_remove, playtesters_add, playtesters_remove
  - Needs: `list(universeId); grant(universeId, permissions); revoke(universeId, permissions); change(universeId, permissions); teamcreate_get(universeId); teamcreate_set(universeId, enabled); teamcreate_members(placeId); teamcreate_remove(universeId, userId); playtesters(universeId); playtesters_check(universeId, userIds); playtesters_add(universeId, userIds); playtesters_remove(universeId, userIds)`
  - Args: `universeId:int; placeId:int; permissions:[object]1..100; enabled:bool; userId:int; userIds:[int]1..100; limit:int1..100; cursor:str≤2000; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_localization` (op `exp.localization`)
  - Reads: languages, source_language, name_description, auto_status, table_get, localized_media, translate_text
  - Writes: set_languages, source_language_set, name_description_set, auto_set, table_update
  - Needs: `languages(universeId); set_languages(universeId, add|remove); source_language(universeId); source_language_set(universeId, languageCode); name_description(universeId); name_description_set(universeId, languageCode, name|description); auto_status(universeId); auto_set(universeId, languageCode, enabled); table_get(tableId); table_update(tableId, entries); localized_media(kind, id); translate_text(universeId, text, targetLanguageCodes)`
  - Args: `universeId:int; add:[str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12]1..100; remove:[str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12]1..100; languageCode:str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12; name:str≤100; description:str≤4000(empty ok); enabled:bool; tableId:str/^[\w-]+$/≤100; entries:[object]1..500; kind:badge|game_pass|developer_product; id:int; text:str≤4000; sourceLanguageCode:str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12; targetLanguageCodes:[str/^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/≤12]1..50; cursor:str≤2000; apiKeyId:str≤100; groupId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_experience_comms` (op `exp.experience_comms`)
  - Reads: templates, update_history, update_filter, events
  - Writes: notify_user, template_create, template_update, template_archive, update_publish, event_create, event_update, event_delete
  - Needs: `notify_user(universeId, userId, messageId); templates(universeId); template_create(universeId, name, content); template_update(templateId, name, content); template_archive(templateId); update_history(universeId); update_filter(text); update_publish(universeId, text); events(universeId); event_create(universeId, event); event_update(eventId, event); event_delete(eventId)`
  - Args: `universeId:int; userId:int; messageId:str≤100; parameters:object; launchData:str≤200; name:str≤200; content:str≤500; templateId:str≤200; text:str≤1000; eventId:str/^[\w-]+$/≤100; event:object; limit:int1..100; cursor:str≤2000; apiKeyId:str≤100; groupId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_ownership_transfer` (op `exp.ownership_transfer`)
  - Reads: eligibility, universe_eligibility, groups, latest, invalid_targets
  - Writes: start, accept, acknowledge, cancel, reject
  - Needs: `eligibility(groupId); universe_eligibility(universeId); latest(universeId^groupId); invalid_targets(universeId^groupId); start(universeId^groupId, currentCreatorType, currentCreatorId, targetCreatorType, targetCreatorId); accept(universeId^groupId); acknowledge(universeId^groupId); cancel(universeId^groupId); reject(universeId^groupId)`
  - Args: `universeId:int; groupId:int; currentCreatorType:User|Group; currentCreatorId:int; targetCreatorType:User|Group; targetCreatorId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_datastores` (op `ops.datastores`)
  - Reads: none
  - Writes: stores, deleted, undelete, snapshot, keys, get, versions, version, set, delete, increment, ordered_list, ordered_get, ordered_set, ordered_increment
  - Needs: `stores(universeId); deleted(universeId); undelete(universeId, datastore); snapshot(universeId); keys(universeId, datastore|allScopes); get(universeId, datastore, entryKey); versions(universeId, datastore, entryKey); version(universeId, datastore, entryKey, versionId); set(universeId, datastore, entryKey, value); delete(universeId, datastore, entryKey); increment(universeId, datastore, entryKey, amount); ordered_list(universeId, datastore); ordered_get(universeId, datastore, entryKey); ordered_set(universeId, datastore, entryKey, value); ordered_increment(universeId, datastore, entryKey, amount)`
  - Args: `universeId:int; datastore:str≤200; entryKey:str≤50; scope:str≤50; allScopes:bool; prefix:str; filter:str≤1000; orderBy:str; versionId:str; matchVersion:str; exclusiveCreate:bool; value:any; attributes:object; userIds:[int]1..4; amount:int-9007199254740991..9007199254740991; startTime:str; endTime:str; sortOrder:Ascending|Descending; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool`
- `roxtra_memorystore` (op `ops.memorystore`)
  - Reads: none
  - Writes: sorted_list, sorted_get, sorted_set, sorted_update, sorted_delete, queue_add, queue_read, queue_discard, hash_list, hash_get, hash_set, hash_update, hash_delete, flush
  - Needs: `sorted_list(universeId, name); sorted_get(universeId, name, itemId); sorted_set(universeId, name, itemId, value); sorted_update(universeId, name, itemId); sorted_delete(universeId, name, itemId); queue_add(universeId, name, value); queue_read(universeId, name); queue_discard(universeId, name, readId); hash_list(universeId, name); hash_get(universeId, name, itemId); hash_set(universeId, name, itemId, value); hash_update(universeId, name, itemId); hash_delete(universeId, name, itemId); flush(universeId)`
  - Args: `universeId:int; name:str≤200; itemId:str≤128; value:any; ttlSeconds:int1..3888000; sortKey:any; priority:num; allowMissing:bool; allOrNothing:bool; invisibilitySeconds:int1..43200; readId:str; orderBy:str; filter:str≤1000; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool`
- `roxtra_servers` (op `ops.servers`)
  - Reads: list_public, managed_list, test_get, server_task, logs, crash_dumps, matchmaking_get
  - Writes: shutdown_one, restart_all, test_start, test_stop, run_on_server, publish_message, matchmaking_set
  - Needs: `list_public(placeId); shutdown_one(placeId, jobId); restart_all(universeId); managed_list(universeId, placeId, placeVersion); test_start(universeId, placeId); test_get(universeId, placeId); test_stop(universeId, placeId, jobId); run_on_server(universeId, placeId, jobId, script); server_task(universeId, placeId, jobId); logs(universeId, placeId, jobId); crash_dumps(universeId^dumpId); publish_message(universeId, topic, message); matchmaking_get(universeId, kind); matchmaking_set(kind, body|remove)`
  - Args: `universeId:int; placeId:int; placeVersion:int; placeIds:[int]1..50; jobId:str/^[\w-]+$/≤64; sessionId:str/^[\w-]+$/≤100; taskId:str/^[\w-]+$/≤100; dumpId:str/^[\w-]+$/≤100; privateServerId:int; serverType:Public|Friend|VIP|TEAM_TEST|TEAM_CREATE; excludeFull:bool; closeAllVersions:bool; bleedOffMinutes:int1..60; script:str≤100000; timeoutSeconds:int1..300; logs:bool; topic:str≤80; message:str≤1024; kind:player-attributes|server-attributes|scoring-configurations; id:str/^[\w-]+$/≤100; remove:bool; body:object; startTime:str; endTime:str; filter:str≤1000; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_luau` (op `ops.luau`)
  - Reads: none
  - Writes: run, task, logs
  - Needs: `run(universeId, placeId, script); task(taskPath); logs(taskPath)`
  - Args: `universeId:int; placeId:int; placeVersion:int; script:str≤4000000; timeoutSeconds:int1..300; taskPath:str≤300; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool`
- `roxtra_bans` (op `ops.bans`)
  - Reads: none
  - Writes: list, get, logs, set, clear
  - Needs: `list(universeId); get(universeId, userId); logs(universeId); set(universeId, userId, displayReason, privateReason); clear(universeId, userId)`
  - Args: `universeId:int; placeId:int; userId:int; durationSeconds:int1..315576000000; displayReason:str≤400; privateReason:str≤1000; excludeAltAccounts:bool; filter:str≤1000; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool`
- `roxtra_configs` (op `ops.configs`)
  - Reads: get, draft_get, revisions, experiments, experiment_stats, experiment_mde
  - Writes: draft_update, publish, restore, experiment_create, experiment_schedule, experiment_start, experiment_complete
  - Needs: `get(universeId, repository); draft_get(universeId, repository); draft_update(universeId, repository, draftHash, body); publish(universeId, repository, draftHash); revisions(universeId, repository); restore(universeId, repository, revisionId); experiments(universeId); experiment_create(universeId, body); experiment_schedule(universeId, experimentId, startTime); experiment_start(universeId, experimentId); experiment_complete(universeId, experimentId, variantId); experiment_stats(universeId, experimentId); experiment_mde(universeId, body)`
  - Args: `universeId:int; repository:str/^[\w-]+$/≤100; full:bool; draftHash:str; revisionId:str/^[\w-]+$/≤100; experimentId:str/^[\w-]+$/≤100; startTime:str; variantId:str; message:str≤500; body:object; limit:int1..1000; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_analytics` (op `ops.analytics`)
  - Reads: query, result, dimension_values, benchmarks, insights, scorecard, alerts, incidents, dashboards, play_sessions, price_experiments, product_volumes, reviews, creator_stats
  - Writes: alert_create, alert_update, alert_delete, dashboard_create, review_report
  - Needs: `query(universeId, body); result(universeId, operationId); dimension_values(universeId, body); benchmarks(universeId, body); insights(universeId); scorecard(universeId); alerts(universeId); alert_create(universeId, body); alert_update(universeId, alertId, body); alert_delete(universeId, alertId); incidents(universeId, startTime, endTime); dashboards(universeId); dashboard_create(universeId, body); play_sessions(universeId, body); price_experiments(universeId, experimentId); product_volumes(universeId, body); reviews(assetId^universeId); review_report(reviewId, category); creator_stats(universeId, statType)`
  - Args: `universeId:int; operationId:str/^[\w-]+$/≤100; kind:metrics|dimension-values; alertId:str/^[\w-]+$/≤100; dashboardId:str/^[\w-]+$/≤100; experimentId:str/^[\w-]+$/≤100; assetId:int; reviewId:str/^[\w-]+$/≤100; metric:str; statType:str; startTime:str; endTime:str; category:str; description:str≤1000; body:object; limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_webhooks` (op `ops.webhooks`)
  - Reads: list, get
  - Writes: create, update, delete, test
  - Needs: `list(userId^groupId^universeId); get(webhookId); create(userId^groupId^universeId, name, url); update(webhookId, name, url); delete(webhookId); test(name, url)`
  - Args: `userId:int; groupId:int; universeId:int; webhookId:str/^[\w-]+$/≤100; name:str≤200; url:str≤2000; secret:str≤200; enabled:bool; contentType:Json|FormUrlEncoded; eventTypes:[str]1..50; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_ads` (op `ops.ads`)
  - Reads: campaigns, ads, advertisable, validate, estimates, options, creatives, billing, sponsor_targets
  - Writes: campaign_create, campaign_update, ad_toggle, creative_create, creative_update, sponsor_create, sponsor_stop
  - Needs: `ads(campaignId); validate(body); campaign_create(body, expectedTotalMicros|dryRun); campaign_update(campaignId, body); ad_toggle(campaignId, adId, status); estimates(kind, body); creative_create(assetId, universeId); creative_update(creativeId, body); sponsor_create(body, expectedPrice|dryRun); sponsor_stop(adSetId)`
  - Args: `groupId:int; universeId:int; campaignId:str/^[\w-]+$/≤100; adId:str/^[\w-]+$/≤100; creativeId:str/^[\w-]+$/≤100; assetId:int; billingAccountId:str/^[\w-]+$/≤100; ledger:CARD|AD_CREDIT; status:ACTIVE|PAUSED|CANCELLED; kind:audience|performance; objective:str; archived:bool; adSetId:int; expectedTotalMicros:int0..; expectedPrice:int0..100000000; body:object; limit:int1..1000; cursor:str≤2000; dryRun:bool; force:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_secrets` (op `ops.secrets`)
  - Reads: none
  - Writes: list, public_key, create, update, delete
  - Needs: `list(universeId); public_key(universeId); create(universeId, secretId, value); update(universeId, secretId, value); delete(universeId, secretId)`
  - Args: `universeId:int; secretId:str/^[A-Za-z_][A-Za-z0-9_]{0,63}$/≤64; value:str≤8192; domain:str≤253(empty ok); limit:int1..1000; cursor:str≤2000; apiKeyId:str; groupId:int; dryRun:bool`
- `roxtra_wallet` (op `eco.wallet`)
  - Reads: balance, transactions, totals, sales_by_item, devex_info, premium
  - Writes: devex_request
  - Needs: `devex_request(expectedRobux|dryRun, expectedCash|dryRun, firstName, lastName, email, passwordFile|dryRun)`
  - Args: `groupId:int; transactionType:str≤40; timeFrame:Day|Week|Month|Year; limit:int1..100; pages:int1..10; cursor:str≤2000; robux:int; expectedRobux:int; expectedCash:num; firstName:str≤100; lastName:str≤100; email:str≤254; passwordFile:str≤4096; twoStepCode:str/^[0-9]{6}$/≤6; force:bool; dryRun:bool`
- `roxtra_trades` (op `eco.trades`)
  - Reads: list, count, get, can_trade, tradable_items, values, value_settings_get
  - Writes: send, counter, accept, decline, cancel, value_settings_set
  - Needs: `list(tradeType); count(tradeType); get(tradeId); values(assetIds); send(userId); counter(tradeId); accept(tradeId, give|dryRun, get|dryRun, robuxGive|dryRun, robuxGet|dryRun); decline(tradeId); cancel(tradeId); value_settings_set(tradeValue)`
  - Args: `tradeType:Inbound|Outbound|Completed|Inactive; tradeId:int; assetIds:[int]1..100; userId:int; give:[str/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/]0..40; get:[str/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/]0..40; robuxGive:int0..100000000; robuxGet:int0..100000000; tradeValue:None|Low|Medium|High; limit:int1..100; cursor:str≤2000; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_buy` (op `eco.buy`)
  - Reads: search, details, resellers, resale_data, owners, is_owned
  - Writes: buy, buy_resale
  - Needs: `details(id^ids^gamePassId); resellers(collectibleItemId^assetId); resale_data(collectibleItemId^assetId); owners(collectibleItemId); is_owned(itemType, id); buy(id^gamePassId, expectedPrice|dryRun); buy_resale(collectibleItemId, expectedPrice|dryRun)`
  - Args: `keyword:str≤100; creatorType:User|Group; creatorId:int; minPrice:int0..100000000; maxPrice:int0..100000000; itemType:Asset|Bundle; id:int; ids:[int]1..100; gamePassId:int; assetId:int; collectibleItemId:str/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/; userId:int; expectedPrice:int0..100000000; expectedSellerId:int; limit:int1..100; cursor:str≤2000; twoStepCode:str/^[0-9]{6}$/≤6; force:bool; dryRun:bool`
- `roxtra_inventory` (op `eco.inventory`)
  - Reads: list, collectibles, can_view, resellable_copies, cloud_list
  - Writes: sell, unsell, delete_item, collection_add, collection_remove
  - Needs: `list(assetTypeId); resellable_copies(collectibleItemId); cloud_list(userId); sell(collectibleItemId, instanceId, price, minPrice); unsell(collectibleItemId, instanceId); delete_item(assetId); collection_add(itemType, id); collection_remove(itemType, id)`
  - Args: `userId:int; assetTypeId:int; collectibleItemId:str/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/; instanceId:str/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/; price:int; minPrice:int; assetId:int; itemType:Asset|Bundle; id:int; filter:str≤500; apiKeyId:str; limit:int1..100; cursor:str≤2000; twoStepCode:str/^[0-9]{6}$/≤6; dryRun:bool`
- `roxtra_private_servers` (op `eco.private_servers`)
  - Reads: list_game, list_mine, get
  - Writes: create, update, rotate_link, access, subscription
  - Needs: `list_game(placeId); get(privateServerId); create(universeId, name, expectedPrice|dryRun); update(privateServerId, name|active); rotate_link(privateServerId); access(privateServerId, friendsAllowed|usersToAdd|usersToRemove); subscription(privateServerId, active)`
  - Args: `placeId:int; universeId:int; privateServerId:int; tab:int0..1; name:str≤50; active:bool; friendsAllowed:bool; usersToAdd:[int]1..100; usersToRemove:[int]1..100; expectedPrice:int0..100000000; cursor:str≤2000; twoStepCode:str/^[0-9]{6}$/≤6; force:bool; dryRun:bool`
- `roxtra_group_payouts` (op `eco.group_payouts`)
  - Reads: restriction, eligibility, recurring_get
  - Writes: one_time, set_recurring
  - Needs: `eligibility(userIds); one_time(recipients, expectedTotal|dryRun); set_recurring(recipients)`
  - Args: `groupId*:int; userIds:[int]1..100; recipients:[object]1..20; expectedTotal:int; replaceAll:bool; twoStepCode:str/^[0-9]{6}$/≤6; force:bool; dryRun:bool`
- `roxtra_watch` (op `eco.watch`)
  - Reads: list
  - Writes: add, remove, check
  - Needs: `add(kind); remove(watchId)`
  - Args: `kind:item|asset|trades; itemType:Asset|Bundle; id:int; assetId:int; watchId:str≤60; dryRun:bool`
- `roxtra_favorites` (op `eco.favorites`)
  - Reads: item_get, game_get, vote_get, follow_get
  - Writes: item_add, item_remove, game_favorite, game_unfavorite, vote, follow_game, unfollow_game
  - Needs: `item_get(itemType, id); item_add(itemType, id); item_remove(itemType, id); game_get(universeId); game_favorite(universeId); game_unfavorite(universeId); vote_get(universeId); vote(universeId, vote); follow_get(universeId); follow_game(universeId); unfollow_game(universeId)`
  - Args: `itemType:Asset|Bundle; id:int; universeId:int; vote:bool; dryRun:bool`
- `roxtra_friends` (op `social.friends`)
  - Reads: list, online, requests, request_count, status, followers, followings, trusted, blocked, block_check, alias_get
  - Writes: send_request, accept, decline, unfriend, follow, unfollow, block, unblock, alias_set
  - Needs: `send_request(userId); accept(userId); decline(userId); unfriend(userId); follow(userId); unfollow(userId); block(userId); unblock(userId); status(userIds); block_check(userIds); alias_get(userIds); alias_set(userId, alias); trusted(kind)`
  - Args: `userId:int; userIds:[int]1..100; kind:candidates|requests|count|status; countOnly:bool; alias:str≤20(empty ok); cursor:str≤2000; limit:int1..100; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_messages` (op `social.messages`)
  - Reads: chats, chat_unread, chat_messages, inbox, inbox_get, notifications, notifications_unread, creator_notifications
  - Writes: chat_mark_read, chat_send, inbox_mark, notifications_clear, creator_notifications_read
  - Needs: `chat_messages(conversationId); chat_send(content, conversationId^userId); chat_mark_read(conversationIds); inbox_get(messageId); inbox_mark(messageIds, mark)`
  - Args: `conversationId:str≤200; content:str≤1000; userId:int; conversationIds:[str≤200]1..100; messageId:int; messageIds:[int]1..200; mark:read|unread|archive|unarchive; tab:inbox|sent|news|archive; page:int; startIndex:int0..; channel:int7..8; cursor:str≤2000; limit:int1..100; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_play` (op `social.play`)
  - Reads: presence
  - Writes: join_game, join_server, join_user
  - Needs: `presence(userIds); join_game(placeId); join_server(placeId, jobId); join_user(userId)`
  - Args: `userIds:[int]1..100; userId:int; placeId:int; jobId:str≤200; dryRun:bool`
- `roxtra_avatar` (op `social.avatar`)
  - Reads: get, rules
  - Writes: wear, remove, body_colors, scales, rig, emotes, thumbnail_camera, redraw
  - Needs: `wear(assetIds); remove(assetIds); body_colors(bodyColors); scales(scales); rig(avatarType); emotes(emotes); thumbnail_camera(thumbnails)`
  - Args: `assetIds:[int]1..50; bodyColors:object; scales:object; avatarType:R6|R15; emotes:[object]1..8; thumbnails:[object]1..3; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_outfits` (op `social.outfits`)
  - Reads: list, get, pin_get, looks
  - Writes: create, update, delete, wear, pin, unpin, look_update, look_delete
  - Needs: `get(outfitId); update(outfitId); delete(outfitId); wear(outfitId); pin_get(universeId); pin(universeId, outfitId); unpin(universeId); look_update(lookId); look_delete(lookId)`
  - Args: `userId:int; outfitId:int; universeId:int; lookId:int; name:str≤100; description:str≤1000(empty ok); assetIds:[int]1..50; fromCurrent:bool; cursor:str≤2000; limit:int1..100; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_profile` (op `social.profile`)
  - Reads: display_name_check, favorite_games, username_history, badge_dates, theme_get, locale_get, promotion_channels, privacy_get, trade_privacy_get, security_get
  - Writes: display_name_set, about_set, theme_set, locale_set, promotion_channels_set, privacy_set, trade_privacy_set, logout_others
  - Needs: `display_name_check(displayName); display_name_set(displayName); about_set(description); theme_set(theme); locale_set(locale); privacy_set(settings); trade_privacy_set(tradePrivacy)`
  - Args: `userId:int; displayName:str≤20; description:str≤1000(empty ok); badgeIds:[int]1..100; theme:Light|Dark; locale:str≤10; facebook:str≤200(empty ok); twitter:str≤200(empty ok); youtube:str≤200(empty ok); twitch:str≤200(empty ok); guilded:str≤200(empty ok); visibility:NoOne|Friends|FriendsAndFollowing|FriendsFollowingAndFollowers|AllUsers; settings:object; tradePrivacy:Disabled|NoOne|Friends|TopFriends|Following|Followers|All; twoStepCode:str/^[0-9]{6}$/≤6; cursor:str≤2000; limit:int1..100; dryRun:bool`
- `roxtra_group_settings` (op `social.group_settings`)
  - Reads: settings_get, social_links, pending
  - Writes: shout, settings_set, description, rename, icon, social_link_add, social_link_update, social_link_delete, notification_pref, primary_set, primary_clear, create_group, delete_role, change_owner, deactivate, claim
  - Needs: `shout(groupId, message); settings_get(groupId); settings_set(groupId); description(groupId, description); rename(groupId, name, expectedPrice|dryRun); icon(groupId, file); social_links(groupId); social_link_add(groupId, linkType, url, title); social_link_update(groupId, linkId, linkType, url, title); social_link_delete(groupId, linkId); notification_pref(groupId, enabled); primary_set(groupId); create_group(name, file, expectedPrice|dryRun); delete_role(groupId, roleId); change_owner(groupId, userId, expectedNewOwnerId, expectedGroupName); deactivate(groupId, expectedGroupName); claim(groupId, expectedGroupName)`
  - Args: `groupId:int; message:str≤255(empty ok); description:str≤1000(empty ok); name:str≤50; file:str≤4096; expectedPrice:int0..100000000; publicGroup:bool; isApprovalRequired:bool; areEnemiesAllowed:bool; areGroupFundsVisible:bool; areGroupGamesVisible:bool; isMemberListVisibleToPublic:bool; verificationLevel:int0..; accountTenureRequirement:int0..; slowmode:int0..; linkId:int; linkType:Facebook|Twitter|YouTube|Twitch|GooglePlus|Discord|RobloxGroup|Amazon|Guilded; url:str≤500; title:str≤100; enabled:bool; notificationType:int0..4; roleId:int; userId:int; expectedNewOwnerId:int; expectedGroupName:str≤100; force:bool; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_group_moderation` (op `social.group_moderation`)
  - Reads: bans, keywords, forums, forum_posts, forum_comments, announcements, relationships
  - Writes: decline_join, ban, unban, keyword_add, keyword_update, keyword_delete, announcement_draft, announcement_publish, announcement_update, announcement_delete, relationship_request, relationship_accept, relationship_decline, relationship_remove, assign_role, unassign_role
  - Needs: `decline_join(userId^userIds); ban(userId); unban(userId); keyword_add(keyword); keyword_update(keywordId, keyword); keyword_delete(keywordId); forum_posts(categoryId); forum_comments(categoryId, postId); announcement_draft(title, content); announcement_publish(draftId); announcement_update(announcementId, title, content); announcement_delete(announcementId); relationships(relationship); relationship_request(relationship, otherGroupId); relationship_accept(relationship, otherGroupId); relationship_decline(relationship, otherGroupId); relationship_remove(relationship, otherGroupId); assign_role(userId, roleId); unassign_role(userId, roleId)`
  - Args: `groupId*:int; userId:int; userIds:[int]1..100; roleId:int; apiKeyId:str≤100; keyword:str≤1000; keywordId:int; isPrivate:bool; archived:bool; categoryId:str/^[\w-]+$/≤100; postId:str/^[\w-]+$/≤100; pinned:bool; title:str≤200; content:str≤10000; draftId:str/^[\w-]+$/≤100; announcementId:str/^[\w-]+$/≤100; sendNotifications:bool; relationship:allies|enemies; requests:bool; otherGroupId:int; startIndex:int0..; cursor:str≤2000; limit:int1..100; dryRun:bool; twoStepCode:str/^[0-9]{6}$/≤6`
- `roxtra_live` (op `live`, which the browser does not know: it runs in the helper; never for a guest)
  - Runs alone, in turn: publish, publish_and_play. Side by side, so several players can play at once: do, wait, log, shot, stop
  - Needs: `do(placeId, job); publish(file, placeId); publish_and_play(file, placeId, job)`
  - Args: `placeId:int; player:str≤40; job:str≤4000000; file:str≤4096; all:bool; dryRun:bool`
  - `player`: the helper switches the browser to that account (`accounts.switch`), lets it ask for a ticket (`social.play`), switches back, and hands the ticket to `live` through its stdin. It is never returned or logged. A saved login is never used outside the browser: Roblox ends it
- `roxtra_help` (read): no arguments

## 10. Needs (phase 2)

1. **`trades-money` and `servers`: readers a worker can use.** `trades-money/public.ts` imports the page core (`h`), and `servers/public.ts` leads to page
   code, so the build refuses both in worker code. Until then `groups/economy/read.ts` has its own small readers for transactions, a private server and
   Rolimons' table (it reads the table the pages saved, never writes it, and asks Rolimons at most once in ten minutes). Two copies of the same rules can
   drift apart. Proposal: split the pure readers into a file without `h` that `public.ts` passes on.
2. **catalog-buying:** `plainAnswer` calls a 2xx with `pending: true` done, so a private server paid from a page would close too early. Keep `reserve({ id })`, `settle(…, attempt)` and `uid` 0.
3. **settings-ui:** the popup row is yours and stays yours. `MCP_PERM` and `MCP_LOG_KEY` are in `mcp/public.ts` now, so your copies can go.

Met: `accounts/public.ts` (`accountsForMcp`), `catalog-buying/public.ts` (`paymentRecord`, now under the browser's lock), `communities/public.ts` (revenue).
To accounts: yes, recovery `status` may stop restoring (your 4.14).

## 11. Status

**Built: all 85 tools with their 467 actions, connect, disconnect, the activity log, Share with MCP, dry runs, the helper and the offline reader.** The `remote` browser check passes on the owner's PC.
The popup row and list are drawn by settings-ui (`popup/remote.ts`), the Share button by communities (`config-roles.ts`). Both use `mcp/public.ts`.

Where things are: `gate.ts` is the only part that is always loaded. `worker/` holds the bridge, queue, login check, spending rule, log and cache. `groups/<name>/<name>.ts` is
one tool group and loads with its first call: community, cloud, dev, create, exp, ops, economy, social. `scripts/` is what is installed on the computer.

**Fixed against 0.8.0:** B1 to B8, S1 to S10 where they are ours, and these:
- An owner id that can't be used (`groupId: "abc"`, a `creatorId` without its type, another user's id) is refused for API keys. It used to mean "my own keys".
- `allowedCidrs` that is no list of addresses is refused. It used to become "from everywhere".
- Ads: a money field in another spelling, `budget: null`, or a status we don't know needs the agreed total like any other change.
- Lookups: an unreadable answer is an error, no longer "not a member" or "not found". `roxtra_games` warns when its numbers are missing.
- `translate_text` honours `dryRun`.

**Not done, and why**
- `scripts/oc/{file,request,create,experience,ops}.mjs`, `scripts/tools/{create,economy,experience,ops,social}.mjs`, `agent.mjs` and the installer are 0.8.0's files, carried over as they
  are (one line changed). Decision 29 asks for newly written logic. They work and their old tests pass; writing them again changes nothing for the user, so I left it for last. The lead decides.
- `test/mcp-bench.mjs` and `scripts/bench-mcp-cloud.mjs` measured the old files and went with them. `queue.test.mjs` checks what they were for: six reads run side by side.
- `contract/` (one table that writes the tool list) was not built: the tool list is frozen byte for byte, so the old tables are the contract. `dispatch.test.mjs` compares their limits with the worker's.

**Asked on the real Roblox, 2026-12-24:** the read actions that use the browser's login (187 calls, in a page of that login, everything but reads blocked). All addresses answer. One was wrong: `reviews` takes the main place, with the experience's id Roblox answers 403. Refused for reasons of the account: configs (nothing published), alerts (not enrolled), ads (no ad account), dependencies ("This feature is not enabled"), another creator's items. Not asked: the actions with an API key, `latest` of an ownership transfer.

**Limits that stay lower than the tool list says** (both answer with the real limit and send nothing): bundles take 50 assets, a blocked word 100 characters.

**Guesses in the code**, each marked there: the ads list's shape, `agent` as the payout's recipient, 50 people per private server request (0.8.0's number).
Uploads, bundles and bulk edits don't settle by themselves; `force` is the way out.

**Sizes** (minified; the first two are the last build on Cloud, the new groups were not built): `background.js` 60,324 of 61,440 bytes, which is close and shared by all areas. Economy
48.5, create 41.9, social 37.3 of 64 KB. Guess: ops, cloud and dev 15 to 25 KB each. At page start MCP loads 0 bytes, as in 0.8.0. In 0.8.0 its 227 KB ran at every worker start.

**Tests** (`node --test test/mcp/*.test.mjs`; `old.mjs` is the harness, `samples.mjs` a valid call for every action)
- 0.8.0's 17 files are ported with their assertions unchanged, `mcp-accounts` by the accounts area.
- `same.test.mjs` runs 495 calls through 0.8.0's worker and this one: dry and real, with good, unreadable and refused answers. Answers (error texts aside) and everything sent to Roblox
  must match. What differs on purpose is named there with its reason. It went away with 0.8.0's code. Calls that upload a file are not in it; their groups' own tests cover them.
- Changed set-up, not assertions: helper (the too long line is 17 million characters, as the limit is 16 MiB now; lock tests patch `oc/state.mjs`; the damaged keys file is damaged after the
  call started), economy (a new login per run; item 9 has its own sale id), social and dispatch (Roblox answers with a real avatar, outfit and "is owned"; 0.8.0's test had answers that the
  avatar bug B2 accepted), create (the second user has a second login), money (the fake browser has session storage).

**Outside review of the payments** (six faults, each reproduced; tests in `money`, `economy` and `create.test.mjs` fail without the fix)
1. Payout, rename, restock, publish, badge, bundle and upload keep one record per community, item or game, whoever asks (`shared()` in `worker/spend.ts`). Open records under one manager are still found.
2. A purchase in the history no longer settles a raw payment: the rows name no request. Owning the item does. Only a readable history with no purchase at all in the three minutes after a single
   raw try counts as "not bought". Else it stays open, and the tool for it takes `force`. An address without a tool then has to be finished on Roblox.
3. `pending: true` stays open for every payment (`ids.pending`), and an empty history never closes it.
4. Raw restock, publish, bundle, upload, badge, cash-out, trade send, counter and accept, ad campaigns and sponsored ads are refused with `use_tool`. Recorded now: any POST with "purchase" in its
   address, a username change, ad credit. Other spellings of an address (`%70urchase`, double slash, capitals) count as the same.
6. Every try has its own id, given to `reserve` and `settle`. A call still in the air is never closed by "not there".
8. An offer for another id than the asked one, or without an id, buys nothing.
- Ads follow fault 1 too: a community's campaign, a change to a campaign, turning an ad on and a sponsored item have one record for all managers. After a clear answer a second campaign is fine.
  A person's own campaign still blocks only that person. Changed on purpose: the 0.8.0 test in `ops-worker.test.mjs` had "another login is not refused" in its title, but never checked it. The title lost it, and a new test asks for the opposite.
- A game pass's product-info has its id in `TargetId`, read on real Roblox (four passes, signed out). No guess any more.
- Changed assertions: `money` "the history settles it" asked for fault 2, so it now asks for the opposite. `create` "upload after a lost reply" let a second manager through (fault 1); now
  that one is refused, and the "200 without an operation" part uses another community. Set-up: the game pass in `economy` has its `TargetId`.

**For the owner's PC**
- `node build.mjs --test && RX_OUT=dist-test node test/mcp/remote.browser.mjs`: passes, 20 of 20 parts, 2026-12-21. Connect, one call to each group, the list, streamer mode, Share, a failed and a good disconnect.
- `test/core/parts.browser.mjs`: parts after a browser restart and an update. MCP depends on it.
- `RX_OUT=dist-test node test/e2e-groupconfig.mjs`: Share, from 0.8.0.
- By hand: the installer over an installed 0.8.0, and one read and one dry run from a real chat.

## 12. Sharing one account from a server (guests)

For everybody who runs ROXTRA on a server: a partner uses the one account signed in there from their own MCP client, over SSH. No port, page or password of ours.

**The way of a call:** partner's `ssh` → `authorized_keys` line `restrict,command="env -i node mcp.mjs --guest <name>"` → helper → op `guest` `{guest, op, params}` on the pipe → worker. An older helper or worker does not know that op and refuses it.

| Guard | File (under `src/features/`) |
|---|---|
| Allow-list by op and action, switches, arguments that are never open. Used by both sides. `OPEN`: what is open without a switch, in the words the owner reads | `mcp/scripts/tools/guest.mjs` |
| Who the guest is (command line only), limits read again for every call, short `tools/list`, no tool runs in this process | `mcp/scripts/oc/guest.mjs`, `oc/guests-file.mjs` |
| Every change (before and after), refused and unclear call, in `guest-<name>.log`. Can't be written: the change does not happen | `mcp/scripts/oc/record.mjs` |
| One name after `--guest`, nothing else | `mcp/scripts/mcp.mjs` |
| The same list again, the guest's shape, the call's log line | `mcp/worker/call.ts` (`guestCall`), `mcp/worker/guest.ts` |
| The shared account must be signed in: asked before the cache and again in the write's own slot; each request is bound to that login | `mcp/worker/call.ts` (`run`), `mcp/worker/guest.ts` (`wrongAccount`) |
| A known amount for every payment | `mcp/worker/guest.ts` (`limited`) |
| The daily limit, counted under the lock that saves the payment; today's payments stay in the record | `catalog-buying/buy/ledger.ts` |
| Cut off: no new request goes out | `mcp/scripts/oc/host.mjs`, `mcp/worker/bridge.ts` (`gone`) |
| Own log lines only; guests have 100 lines of their own, so the owner's stay | `mcp/worker/log.ts` |
| A community may pay for this item: needs `payouts`, known only after the item is read | `mcp/groups/create/listing.ts` (`community`), `mcp/worker/guest.ts` (`limited`) |
| Who still has access: told on connect, status and disconnect, shown in the popup | `mcp/scripts/oc/host.mjs` (`shared`), `settings-ui/popup/remote.ts` |
| Key format, stored anew; a key that has a shell already, however it is written; typed yes, limits saved before the key, removal | `mcp/scripts/guests.mjs` |

- Never open, whatever the owner turns on: what outlives the guest (ads, webhooks, recurring payouts, renewing a private server), and Robux inside a trade.
- `guests.json`: `{ guests: [{ name, account, robuxPerDay, allow }] }`, 0600. Damaged, or writable by others: nobody gets in.
- Added to stored data: `guest` on a payment (`mcp.jobs`) and on a line of `mcp.log`. Without a guest nothing is added.
- Tests: `test/mcp/guest.test.mjs` (every call, each switch alone), `guests.test.mjs` (the command), and `ssh.check.mjs --throwaway` (real SSH, on a throwaway Linux computer only).
- Left out on purpose: a web panel, more kinds of roles, files from the partner's computer, sharing the vault, anything that hides an address or gets round Roblox's checks.
