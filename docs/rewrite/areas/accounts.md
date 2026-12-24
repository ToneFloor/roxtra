# Area: Saved accounts and switching (`accounts`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec, corrected where phase 2 built it differently. What is built: section 8. Behaviour source: 0.8.0 (`src/`, `test/`). "Ran" means I executed the old code with made-up logins. "Read" means I confirmed it in the code only.

## 0. Where the brief does not fit

1. **"Lock on reload" is not a page reload.** The key lives in `chrome.storage.session`. It goes away when the browser closes, when the extension reloads or updates, and on Lock now. Reloading a Roblox tab or the Accounts page keeps it unlocked. I keep that.
2. **"A feature that is off is never loaded" cannot hold for the worker part.** Crash recovery must run at every worker start, even with the switcher off. An MV3 service worker also cannot use `import()`. Only page code can cost zero.
3. **Two of my files belong in core.** `src/shared/session.ts` has about 50 importers and `src/shared/userScope.ts` about 25, nearly all in other areas. An area folder is the wrong home. Proposal: `src/core/session.ts` and `src/core/userScope.ts`, with the rules in 3.7 and 3.8.
4. **The Settings header is half of `settings-ui`.** `accountHeader.ts` is the shell around that area's panel, and its only browser test (`test/e2e-rxsettings.mjs`) is owned by `settings-ui`. I build the shell; the contract is in 5.6. Giving all of it to `settings-ui` would be simpler.
5. **The gear menu serves three areas** (settings, creator dashboard, layout). I build one insertion module; the other areas only declare an item.
6. **The login swap and recovery state machine should not be redesigned.** It is the part that can lose a login, and it is the best tested. I write new code with the same states, and port `accounts-bg.test.mjs` first, scenario by scenario.
7. **Considered and rejected:** checking a pasted login without swapping the live cookie, by setting the Cookie header with a network rule. Roblox can renew a login in its answer. Without the browser's cookie jar that renewal is lost, and the login may die with it.

## 1. Features

| # | Feature | Setting (default) | Runs on |
|---|---|---|---|
| 1 | Roblox's "Switch Accounts" in the gear menu opens our window | `accounts.enabled` (on) | every www.roblox.com page |
| 2 | The arrow beside your profile in the left sidebar opens the same window | `accounts.enabled` | every www.roblox.com page |
| 3 | Window: who is signed in, one-click switch, Save, Add an account, Manage accounts, Unlock | `accounts.enabled` | extension page framed on www.roblox.com |
| 4 | Asks before leaving an unsaved login: Save and switch / Switch without saving / Back | `accounts.enabled` | window and Accounts page |
| 5 | Accounts page: save or update the current login, check again | `accounts.enabled` | `options/accounts.html` |
| 6 | Label (24 characters), colour, order, remove; up to 12 accounts | `accounts.enabled` | Accounts page |
| 7 | Add by cookie: check, show whose it is, confirm, save | `accounts.enabled` | Accounts page, Advanced |
| 8 | Passphrase: set, unlock, lock now, change; old plain entries get encrypted | `accounts.enabled` | Accounts page (window: unlock only) |
| 9 | Export and import (plain-text file, typed confirm) | `accounts.enabled` | Accounts page |
| 10 | Erase everything (typed confirm), also with a forgotten passphrase | `accounts.enabled` | Accounts page |
| 11 | Recovery after an interrupted check: automatic, or Restore / Discard / erase and start over | none, always on | worker, Accounts page |
| 12 | Account functions for MCP | `accounts.enabled`, except recovery status | worker |
| 13 | Roblox / Roxtra switch, shared search, Browse button and section icons in Roblox Settings | `settings.inRoblox` (on) | `/my/account` |
| 14 | Deep links `?roxtra=settings` and `#!/roxtra` | `settings.inRoblox` | `/my/account` |
| 15 | "ROXTRA settings" in the gear menu | `settings.gearItem` (on, child of `settings.inRoblox`) | every www.roblox.com page |
| 16 | Gear items for other areas: "Creator dashboard" and "Layout" | `creator.enabled` + `creator.gearItem` (on), `layout.editor` (on) | every www.roblox.com page |
| 17 | Who is viewing (id, fresh id, Plus flag) | none | shared code |
| 18 | Per-account local data: scoped keys, one-time migration, name cache | none | shared code |

**Against FEATURES.md.** All five lines under Accounts are covered (1, 2, 5, 7, 8). FEATURES.md does not mention: import, export and erase; labels, colours and order; recovery; the limit of 12; the in-window unlock; feature 13's search and icons. It also does not say that the sidebar arrow only works in English and French (4.5).

**Against `docs/rovalra-parity.md`.** `accountSwitcherEnabled` is "has". `firstAccountEnabled` / `trustedCreatorEnabled` are "missing" there, are not in 0.8.0, and are not planned here.

## 2. Data

### 2.1 The vault: `chrome.storage.local["rx.accounts"]` (must not change)

```
{ v: 1,
  accounts: Account[],            // order = display order, at most 12
  lock?: { salt, iter, check } }  // absent only in very old or never-set-up profiles
```

`Account`:

| Field | Type | Rule on read |
|---|---|---|
| `id` | string | local random id, `/^[a-z0-9]{6,32}$/`, unique. It is also the encryption context, so it may never change |
| `userId` | number | positive safe integer, unique |
| `name` | string | control characters removed, 40 max |
| `displayName` | string | 60 max, falls back to `name` |
| `avatar` | string | https on `*.rbxcdn.com`, 300 max, else `""` |
| `label` | string | control characters and `<>` become spaces, 24 max |
| `color` | string | `#rrggbb` lower case, else a default swatch by position |
| `added` | number | ms timestamp, else 0 |
| `unverified` | `true` or absent | imported and not yet confirmed by a switch |
| `enc` | `{iv, ct}` | the login, encrypted. Wins over `cookie` |
| `cookie` | string | the login in plain text. **Legacy only**; never written again |

`lock`:

| Field | Value |
|---|---|
| `salt` | base64, 16 random bytes |
| `iter` | 600000 when written; 1000 to 5000000 accepted on read |
| `check` | `{iv, ct}` of the text `roxtra-accounts-lock-v1`, context `lock` |

Encryption:

- Key: PBKDF2-SHA256 over the passphrase as UTF-8 (no trimming, no normalisation), 256 bits.
- Cipher: AES-256-GCM, new 12-byte `iv` each time, 128-bit tag at the end of `ct`. Plain standard base64 with padding, under 20000 characters.
- Context (additional data, UTF-8): the account `id` for a login, `lock` for the check, `restore:<target>` for the crash backup, `preview:<ticket>` for a pending add.
- Passphrase: 8 to 200 characters, not only spaces.
- Login value: 60 to 4096 characters of the cookie character set. Input may carry a `.ROBLOSECURITY=` prefix, quotes, or `; Path=...` after it.

### 2.2 Other keys I own

| Area | Key | Shape |
|---|---|---|
| local | `rx.accounts.restore` | crash backup `{had, target?, enc?, value?, manual?}`. `had:false` = was signed out. `target` = SHA-256 hex of the temporary login. `manual:true` = never restore by itself. `value` = legacy plain text |
| session | `rx.accounts.key` | base64 key while unlocked |
| session | `rx.accounts.pending` | `{ticket, enc, info, t}`, valid 5 minutes |
| session | `rx.accounts.window.<tabId>` | `{token}`, 32 hex characters |
| local | `<base>@<userId>` | per-account data of every area |
| local | `rx.us.last`, `rx.us.users`, `rx.us.names` | last user id; seen ids (50 max); `{id: {n, u}}` |
| local | `rx.us.mig.<group>` | `{to, at}`, migration done |
| page sessionStorage | `rx.noUser`, `rx.plus.flag` | `"1"`; `{uid, v}` |

Read but not owned: `roxtra.settings`; `rx.pt.uid` and `rx.us.mark` (core identity cache).

### 2.3 Export file (must not change)

`{format: "roxtra-accounts", version: 1, exportedAt, warning, accounts: [{userId, name, displayName, label, color, avatar, cookie}]}`. Import: 2 MB max, first 200 entries read, 12 kept, repeated user ids skipped.

### 2.4 Messages

**`rx-acct`** `{type, op, ...}` to the worker. Reply `{ok: true, ...}` or `{ok: false, code, error, current}`.

| Op | Accounts page | Window | Input -> output |
|---|---|---|---|
| `state` | yes | yes | `check?` -> enabled, accounts (no logins), locked, unlocked, signedIn, current, max, iter; or pendingRecovery + resetTicket; or recovery |
| `switch` | yes | yes | `id, force?, from?` -> reloaded, userId, name, displayName |
| `unlock` | yes | yes | `pass` |
| `saveCurrent` | yes | yes | `from?` -> action, account |
| `addAnother` | **no** | yes | saves, signs out locally, opens `/login` in that tab |
| `preview`, `confirmAdd`, `cancelPending` | yes | no | `cookie` -> ticket, info, already, full; then `ticket` |
| `patch`, `move`, `remove` | yes | no | `id` + `label`/`color`, or `dir` -1/1 -> accounts |
| `setLock`, `changeLock`, `lockNow`, `wipe` | yes | no | `pass`; `old, pass` |
| `exportAll`, `importAll` | yes | no | -> text, count; `text` -> added, duplicates, skipped |
| `resolveRecovery`, `resetRecovery` | yes | no | `ticket, action` restore/discard; `ticket` |

`force` must be exactly `true`. `from` is the user id the page showed, or `null` for unknown.

Error codes: `sender off locked needpass wrong pass bad missing full format invalid expired mismatch moderated unverified unsaved changed restore signedout empty file rate net cookie perm error`. New: `damaged` (4.1 to 4.3), `private` (4.12).

Other messages:

- `rx-acct-window {open, token?}`: content script, top frame of www.roblox.com only.
- `rx-acct-open`: opens our Accounts page, nothing else.
- `rx-acct-recovery`: worker to an open Accounts page.
- `postMessage {rxAcct: 1, token}` page script to frame, addressed to the extension origin; `{rxAcct: 1, close | h}` frame to page script, addressed to www.roblox.com.
- New: `rx-acct-shut`, worker to a tab: another tab opened the window, close yours (4.7).

**MCP exports** (called inside the worker, signatures unchanged): `mcpAccounts.{savedUserIds, resolve, list, unlock, switchTo, saveCurrent, saveCurrentQueued, exportAll, recovery}` and `serialAccountOp`. `list` answers `enabled: false` when off. `resolve` and `switchTo` pick by id, then user id, then name or label.

### 2.5 Roblox endpoints

| Call | Use | Quirks |
|---|---|---|
| `GET users.roblox.com/v1/users/authenticated` | who is signed in; 15 s limit, no cache | 401 = signed out or dead. 403 = **unknown**, never "signed out". 403 with "User is moderated" = restricted. 429 and 5xx = stop, change nothing. **The answer can renew the login cookie.** Rate limit not known |
| `GET thumbnails.roblox.com/v1/users/avatar-headshot` | picture, 150x150, 5 s limit, no cookies | failure = no picture, never blocks saving |
| `www.roblox.com/home`, `/login`, `/login?returnUrl=%2Fnot-approved` | opened as tabs | the last one shows the moderation notice |
| `cdn.foundation.roblox.com` Builder Sans | font of every own page (`ui/own-page.ts`), without cookies or our id | system font if blocked |

The cookie is `.ROBLOSECURITY` on `https://www.roblox.com/`. A written cookie keeps the replaced one's shape: host-only or domain, path, sameSite, session or expiry. With nothing to copy: `.roblox.com`, lax, one year. Signing out **on Roblox** kills the saved copy too, so we only sign out locally.

## 3. Rules and edge cases

Tests: BG = `test/unit/accounts-bg.test.mjs`, U = `accounts.test.mjs`, SE = `accountsession.test.mjs`, L = `accountslauncher.test.mjs`, SW = `switcher.test.mjs`, ST = `accountstorage.test.mjs`, T = `accounttab.test.mjs`, US = `userscope.test.mjs`, E = `test/e2e-accounts.mjs`, RX = `test/e2e-rxsettings.mjs`.

### 3.1 Vault

- No login is ever saved without a passphrase; no op can bring plain text back. BG 1, 3b; E 2
- Setting a passphrase encrypts legacy entries and deletes none. BG 2; E 9
- The key is only in session storage; the passphrase is stored nowhere. E 9
- A wrong key, changed bytes, or a blob moved to another account is refused. U
- A wrong passphrase waits 500 ms. Untested (delay). MCP: 5 failures per 10 minutes, owned by `mcp`.
- Lists, errors and logs never carry a login. U (redact, scrub, Secret); BG 3c; E 2, 3
- Same Roblox user = update, keeping label, colour and place. U
- A 13th account is refused and nothing changes. U; BG 3d
- Labels, order and remove work while locked. Untested
- Extension reload or update locks the vault. Untested. The updater waits while it is unlocked: `updates.test.mjs`
- Other features list storage key names and never read all values when `getKeys` exists. ST

### 3.2 Who may ask

- Accounts page only as a whole tab; the window only as a frame in a www.roblox.com tab; anything else is refused with no change. BG 3c; E 10, 11
- The window cannot erase, export, import, remove, add by cookie or change the passphrase. BG 3c; E 11
- The tab must have been opened by our script with a 32-hex token, and every framed request must carry it. BG 3f; SW; E M2
- Exactly one `switcher.html` in the tab, and it is the sender (frame id and document id). BG 3f; E M2
- Vivaldi lists no tab documents: there it is one `switcher.html` in the whole browser. BG 3f. No API (Firefox): the token alone. Untested
- The frame asks nothing unless it sits directly under www.roblox.com. SW
- The flag ends on navigation, tab close, window close, Back button, page script removing or swapping the frame. BG 3f; E 11, M2
- The flag survives a worker restart. BG 3f
- Navigation and tab-close listeners exist only while a window is open. BG; `worker-wakes.test.mjs`
- A frame made by a page script learns nothing, not even a height that depends on the account count. E 11

### 3.3 Opening the window

- Only a real press, on a visible item, inside the **open** gear menu (or the sidebar arrow). L 5; E M2
- Other languages in the gear menu: the button right before Logout, when both are buttons. E ("other languages")
- `click`, `pointerup`, Enter and Space are all taken once; one window opens. L 1; E 11
- If our window cannot open, Roblox's own switcher runs. No dead click. L 3, 4
- Setting off: Roblox's entry is back at once, and an open window closes. L 2; E 11
- The list opens with nothing focused, so a held Enter cannot switch. Tab stays inside. Esc closes and returns focus. E 11
- Streamer mode blurs the frame, but it stays clickable. E 11
- At 320 px wide, similar handles stay readable and Save stays reachable. E 11

### 3.4 Switching

- Account operations run one at a time, MCP included. BG ("probe + switch")
- Who is signed in is asked by the worker at switch time, never trusted from the page. BG 3e; E 11
- An unsaved login is never replaced without `force: true` **and** a matching `from`. BG 3e
- Unknown (403, odd answer, offline, 429, 5xx) = nothing changes. BG 3e
- 401 or signed out = nothing to lose. BG 3e
- Before the cookie is touched, the old login is stored encrypted, with only a hash of the new one. BG ("restart between")
- Dead, moderated, mismatched or timed-out target: the old login goes back and the marker goes away. BG; E 6
- Another sign-in during the check wins; we never overwrite it. BG 3e
- Renewed target login: accepted if it is the expected account, and the saved copy follows. Renewed current login: saved before leaving. BG ("renews")
- A failed vault write after a successful switch does not undo the switch. BG (quota)
- After a switch the names become Roblox's; "Not checked yet" clears. BG (spoof); E 8
- The cached user id is dropped, then www.roblox.com tabs reload, or Home opens. BG 4; E 4, 4b
- Dead or moderated: the window offers a real sign-in, the Accounts page a link to Roblox's notice. SW; the link is untested
- Page and MCP switches share these rules; MCP reloads tabs only when asked. `mcp-accounts.test.mjs`

### 3.5 Saving, adding, importing

- The login must be unchanged from the identity check until the write. BG ("login changed during save")
- "Add an account" signs out only after the save worked. BG 3d; E 11
- A pasted login: nothing saved before confirm; tied to one ticket; ends after 5 minutes (untested), on lock, or on passphrase change. BG; E 3
- Import never replaces a saved login. BG; E 8
- A removed account leaves no trace of its login. U; E 7
- Export and Erase need a typed word. E 8

### 3.6 Recovery

- Every worker start checks the marker before any identity read. BG; `worker-wakes.test.mjs`
- Automatic restore only while the live login is exactly the one we put there. BG
- Any other login or sign-out seen = manual, for good, across restarts. BG
- Still signed in to the account we would put back, with a login Roblox renewed: that one is saved and stays, without a question. Changed from 0.8.0
- One automatic attempt, never a loop on a refused write. BG ("refusals")
- Restore and Discard need a one-time ticket tied to the exact backup and login; key order does not matter. BG
- While it is unfinished, save, switch, wipe and export are refused and identity reads answer "unknown". BG
- Locked with a forgotten passphrase: only the Accounts page may erase both, and never touches the cookie. BG
- Damaged marker: never offered as a login. Legacy plain backup: encrypted, or usable once without a vault. BG

### 3.7 Viewer identity (`session.ts`)

- The page's `user-data` tag wins and is read on each call; a logged-out page answers null with no request. Untested directly
- One failed lookup per tab is remembered only for callers that opt in (`trustNoUser`). Untested directly
- `freshViewerId` always asks Roblox and is used before an account action. Covered in the callers' tests
- The Plus flag is kept per user id for the tab. Untested directly

### 3.8 Per-account data (`userScope.ts`)

- Unknown user = no key, no write. US
- Old unscoped data moves once per group to the first signed-in user; it never overwrites and never moves twice. US
- Copy first, delete last. US
- Two contexts migrating at once: **bug, see 4.9**

### 3.9 Settings header and gear menu

- The header loads alone; the settings panel loads on first open. RX
- Roblox's form and unsaved fields survive switching views; its DOM is hidden, not removed. RX
- The header survives Roblox replacing its menu or layout; drafts stay. RX
- The deep link opens once and removes its parameter; we never write the hash. T; RX
- Script-made events do nothing in the header, the panel or the in-place open. T; RX (M1)
- Turning the setting off restores Roblox's page. RX. Load failure shows Try again. Untested
- Gear items are cloned from Roblox's Settings item, inserted once, order Settings, ROXTRA settings, Creator dashboard, Layout; arrows wrap; Space works. T; RX; `e2e-creator.mjs`
- Menu without a Settings item: nothing inserted. RX

## 4. Known problems in 0.8.0

Data loss first.

1. **An unreadable lock plus a new passphrase destroys every saved login.** `normalizeStore` drops a lock it cannot read (`src/shared/accounts.ts:128`). The page then says "Set a passphrase". `lockAccounts` keeps the old blobs under a new salt (`:249`). Ran: 2 of 2 accounts undecryptable, old salt gone. Needs a damaged or newer-format lock, so it is rare, but final.
2. **Records we cannot read are deleted by the next write.** `normalizeStore` skips them (`:131-139`) and every op writes the result back (`src/background/accounts.ts:32`). Ran: 1 of 2 kept. `v` is ignored, so a newer format would be cut down to v1.
3. **One damaged login blocks all of them.** `openAccounts` stops at the first bad blob (`src/shared/accounts.ts:258`), so export and passphrase change both fail with "wrong passphrase". Ran.
4. **A renewed login is seen but not saved.** `state` knows both the live login and its owner (`src/background/accounts.ts:315-318`) and leaves the old copy. If you then sign in as someone else on Roblox, the renewed login is gone and the saved copy may be dead. Ran (copy not updated).
5. **The sidebar arrow works only in English and French** (`src/content/accountsLauncher.ts:44`). Elsewhere Roblox's own switcher opens. Read.
6. **Every page loads the window's code.** The 5.2 KB module is imported at page start while the switcher is on, which is the default (`accountsLauncher.ts:62`). Read, sizes measured.
7. **Vivaldi: with the window open in two tabs, both are refused** and the message does not say why (`src/background/accounts.ts:695`). Known in a comment. Read.
8. **Slow to show and to switch.** The window waits for one identity call before it lists anything, up to 15 s (`:317`, `switcher.ts:182`). Open plus switch = 3 identity calls. Ran: at 100 ms per call, 101 ms and then 204 ms. Saving also waits for the picture, up to 5 s (`:336`).
9. **Two contexts migrating at once can put old data over new** (`src/shared/userScope.ts:88-91`). Ran: a newer value was replaced by the old one. Tiny window, once per group.
10. **The Accounts page loses input.** Every action rebuilds the whole page (`src/options/accounts.ts:395`): half-typed passphrases vanish when any setting changes elsewhere (`:404`). A label edit marks the page busy (`:190`, `:57`, `:84`), so the click that ended the edit, for example Switch, is dropped. Read.
11. **Any settings change triggers an identity call** in each open Accounts tab, hidden ones too (`:404`). Read.
12. **Incognito is not handled.** No cookie store is passed (ran: always undefined) and `sender.tab.incognito` is never checked. If the extension is allowed in incognito, a switch there changes the normal window's login. Read; live effect unconfirmed.
13. **MCP `accounts.export` with `includeCookies: false` fails while locked** (`:620`), but `HANDOFF.md:35` says it works. Ran.
14. **MCP recovery "status" can write the login cookie** (`:637` calls the restoring path), also with the switcher off. Read. Safe by the rules in 3.6, but not a status read.
15. **Pictures go stale.** Only a save refreshes them, and a dead picture shows as a broken image (`src/options/switcher.ts:137`). Read.
16. **"Unlocked until you close the browser" is not quite true:** an extension update locks too (`src/options/accounts.ts:176`). Read.
17. **The window jumps** from 180 px to its real height (`src/content/accountsWindow.ts:14, 41`), and the page can read the account count from that height. Read.
18. **The header watches the whole page** while Roblox rebuilds its menu (`src/content/accountHeader.ts:140`). Read.
19. **After "Add an account" other Roblox tabs still look signed in** (`src/background/accounts.ts:426`). Read. I keep this: reloading could lose a draft, and requests from them fail safely.

## 5. New design

### 5.1 Files (`src/features/accounts/`), as built

| File | Job | Loads |
|---|---|---|
| `window/switcher.feature.ts`, `window/gate.ts` | the two Roblox entries, the press, the dialog and its frame | first hover or focus on the gear or the arrow |
| `gear/gear.feature.ts` | the gear items, arrow keys | same moment |
| `pages/switcher.*` with `window/model.ts`, `window/token.ts` | the window's content, what it shows, its secret | when the window opens |
| `pages/accounts.*` | the Accounts page | when opened |
| `vault/{format,crypto,transfer}.ts` | parse and write 2.1, encryption, import and export. No browser APIs | worker, on demand |
| `worker.ts` | listens, repairs a cut-off check, hands over the rest | worker, always (small) |
| `worker/{login,roblox,swap,senders,ops}.ts` | the only cookie access, Roblox calls, swap and recovery, sender checks, operations and MCP | worker, on demand |
| `messages.ts`, `link.ts`, `public.ts` | messages; asking the worker; what other areas may import | both |

### 5.2 Speed

Sizes are minified, from a 0.8.0 build.

| | 0.8.0 | Target |
|---|---|---|
| My code on every page | 4.3 KB in `coreidle` + 5.2 KB module = 9.5 KB | 1.5 KB or less |
| Switcher off | 4.3 KB | about 0.2 KB (setting check) |
| Window, without the shared UI kit | 5.2 + 8.9 KB | 7 KB or less |
| Identity calls, open + switch | 3 | 3 (2 was promised; withdrawn, see below) |
| Calls before the list shows | 1 | 0 |
| Accounts page | 33.7 KB | 17 KB or less, without the kit |
| Worker part | 29.3 KB | about 22 KB. I do not promise half: it is safety logic |

How:

- **List first, check second.** The first `state` compares the live cookie with the saved ones locally and answers with no request. The check follows and corrects the mark.
- **Withdrawn: no identity call when the live login is byte for byte a saved one.** The ported "unsafe" scenario caught it: a record saved under the wrong person could strand a login. Roblox is asked every time, as in 0.8.0. The local comparison is only a displayed guess.
- Pictures load after the save, and refresh when a check shows an account whose picture is empty or failed.
- `state` stays inside the queue. Running it beside a swap could let a late renewal land on the wrong login.
- The page updates only what changed. No full redraw.

### 5.3 Safety changes

- **Fail closed (4.1, 4.2).** `v` other than 1, or encrypted entries without a readable lock: code `damaged`, no writes except Erase with the typed word. Single unreadable records are carried through every write untouched.
- **One bad login (4.3).** Export skips it and names it. Changing the passphrase asks you to remove it first.
- **Keep the renewed login (4.4).** A check that finds a saved, verified account with a newer login saves it, under the same rules as leaving it.
- **One window per browser (4.7).** Opening it in a second tab closes the first. The strict count stays.
- **Incognito (4.12).** Refused with `private`; incognito tabs are left out of reloads.
- **MCP.** Export without logins works while locked (4.13). Status stops restoring (4.14); this needs the `mcp` owner's yes, because a script may rely on it.
- **Late window code.** The code loads on the first hover or focus. A press before that, or after a failed load, opens Roblox's own switcher. Nothing is held or replayed.
- **Other languages (4.5).** The arrow is matched by its place: the first chevron button after the profile link in the same row. Must be checked on a real signed-in page.
- **Migration (4.9).** Core's now.

### 5.4 The window

- A 400 px card over a dimmed page, title "Switch Accounts", round close button.
- Fixed 360 px body. The list scrolls; "Add an account" and "Manage accounts" stay at the bottom. No jump, and the page cannot count accounts.
- Row: 48 px picture (initial if missing), name in bold, @handle below, label if set. The current account is first with a check mark. If unsaved, its Save button is the only filled one.
- Locked: one passphrase field and a filled Unlock. Errors sit under the field.
- Motion: card pops in; skeleton rows cross-fade to real ones; rows arrive in a short stagger; on switch the chosen row shows progress and the check mark moves to it; views slide between list, question and error. Closing reverses from wherever it is.
- A row is clickable as soon as it is visible, and not before.

### 5.5 The Accounts page

- Top line: who is signed in, with a filled **Save** only while unsaved.
- Then the list, the one main thing: picture, name, handle, small badges (Signed in now, Not checked yet), Switch, and an Edit button that opens label, colour and Remove in place. Drag to reorder; Move up and Move down stay for the keyboard. Edits show at once and roll back on failure.
- Below, closed by default: **Add by cookie**, **Passphrase**, **Backup and erase**. The safety note stays visible.
- Full-page states: off, set a passphrase, locked, recovery, damaged.
- Motion: rows glide on reorder and fold away on remove; sections expand; Lock now cross-fades to the locked view; messages slide in under the header and stay until the next action.

### 5.6 Settings header

Built by `settings-ui` (PLAN, decision 3). I only offer `onGear`, so a press in the gear menu opens it without a page load.

### 5.7 Every old file

| Old file | Fate |
|---|---|
| `src/assets/empty-accounts.svg` | dropped: a kit icon in the empty list |
| `src/background/accountSession.ts` | `worker/cookie.ts`; `loginMark` offered to core |
| `src/background/accounts.ts` | split into `worker/*` |
| `src/content/accountHeader.ts` | `settings/header.ts` |
| `src/content/accountsLauncher.ts` | `gate.ts` |
| `src/content/accountsWindow.ts` | `window.ts` |
| `src/content/accountsettings.ts` | `settings/entry.ts` |
| `src/content/gearmenu.ts` | `gear.ts` |
| `src/content/pages/account.ts` | dropped: core loads features by route; `unblock` and `creator` load themselves |
| `src/options/accounts.html` | `page/accounts.html` |
| `src/options/accounts.ts` | `page/*` |
| `src/options/switcher.html` | `frame/switcher.html` |
| `src/options/switcher.ts` | `frame/switcher.ts` |
| `src/shared/accountTab.ts` | merged into `settings/entry.ts` and `gear.ts` |
| `src/shared/accounts.ts` | `vault/*`; its `storageKeys` helper moves to core |
| `src/shared/session.ts` | core (section 0, point 3) |
| `src/shared/userScope.ts` | core (section 0, point 3) |
| `test/e2e-accounts.mjs` | kept, run against the new build |
| `test/unit/accounts-bg.test.mjs` | ported first, scenario by scenario |
| `test/unit/accounts.test.mjs` | ported to the vault tests |
| `test/unit/accountsession.test.mjs` | ported to the cookie tests |
| `test/unit/accountslauncher.test.mjs` | ported to the gate tests |
| `test/unit/accountstorage.test.mjs` | ported; goes with core's storage helper |
| `test/unit/accounttab.test.mjs` | ported to the settings and gear tests |
| `test/unit/switcher.test.mjs` | ported to the window tests |
| `test/unit/userscope.test.mjs` | goes with core's `userScope` |

`src/options/moderationLink.ts` is listed under `communities`, but only my page uses it. Built in `moderationLink.ts`.

## 6. Needs

Everything I asked of core and the kit in phase 1 has landed. Open:

1. **core:** a hover-loaded feature misses the first press on a touch screen. Roblox's own switcher opens then, and ours from the second time on. A `when: { press }` that loads and then opens would fix it. Small effect: desktop browsers only.
2. **settings-ui, communities:** nothing. Both use `onGear` from `public.ts`.

## 7. Tests

### Browser scripts (owner's PC)

New, mocked, after `node build.mjs --test`:

- `node test/accounts/page.browser.mjs`: features 5 to 11 (not the recovery view) and who may ask.
- `node test/accounts/window.browser.mjs`: features 1 to 4, hostile frames, Streamer mode, setting off.
- `node test/accounts/gear.browser.mjs`: features 15 and 16.

`SHOTS=<folder>` saves pictures. Old scripts that cover this area: `test/e2e-accounts.mjs`, and parts of `e2e-rxsettings`, `e2e-creator` and `e2e-playtime`. `e2e-accounts.mjs` cannot pass as it is: see "Changed old checks".

### Unit tests added (each names the break it catches)

1. **A vault written by 0.8.0 opens with the same passphrase, and one written by us opens in 0.8.0's code.** A fixture made by the old code with made-up logins. Breaks on any change to key, context, base64 or iterations.
2. Unreadable lock or `v: 2`: every write op refuses and storage stays identical (4.1).
3. An unreadable record survives every write op (4.2).
4. One damaged login: export returns the rest and names it; changing the passphrase refuses and changes nothing (4.3).
5. A check saves a renewed login; it does not for an unverified account, while locked, or when the login changed meanwhile (4.4).
6. A saved login under the wrong person's name never lets a switch skip the question to Roblox (5.2).
7. The worker stopping after each step of a switch never ends with neither the old nor the new login. One loop over all steps; 0.8.0 tests only some of them.
8. Preview ends after 5 minutes; labels, order and remove work while locked; ops refuse in incognito.
9. A second window closes the first, and a hostile frame still gets nothing (4.7).

Not mine any more: migration and `viewerId` tests (core).

### Not checkable here

Real Roblox behaviour (renewals, limits, moderated answers), the sidebar arrow in other languages, Vivaldi's document list, incognito and Firefox. These need a look in the real browser.

## 8. Status (phase 2)

**Built: 14 of 14.** Features 1 to 12, 15 and 16. The other four of the 18 moved: 13 and 14 to `settings-ui`, 17 and 18 to core.

Changed on purpose, for the user:

- The window has one fixed size. The Accounts page keeps typed text while it updates.
- "Update" for the current account shows only for an imported login that was never checked. Every other renewed login is saved by itself.
- While locked, the Accounts page shows only the passphrase. 0.8.0 still let you relabel and remove there. The worker still allows it.
- A second window (another tab) takes over; the first one then refuses. 0.8.0 refused both.
- The account switcher does nothing in incognito windows.
- "Switch without saving" asks once more, through the kit's confirm (decision 45). So do Remove, Erase, Restore, Discard, Export, Import and adding by cookie. A normal switch is still one click.
- In the window, a press that signs in or out counts as it is only while the browser says the whole window is plainly visible. Otherwise (something lies over it, or it is still sliding in: about 0.25 s after the names appear) the kit's confirm asks first. Firefox can't tell and counts it as visible.

**Streamer mode (decision 44): done.** The Accounts page and the framed window call `maskOwnPage()`, and nothing lies on the frame. Names, handles, labels and pictures are masked; confirms, messages and tooltips say "this account" instead. No name is drawn before the settings are read. Not masked: the label field while you edit it. Checked in both browser scripts: live, from the first drawing on, and in the confirm.

### Changed old checks

Unit (all others are ported with their assertions unchanged):

- Scenario 3f and `worker-wakes`: there is no cookie or navigation listener any more, so nothing to wake. Navigation is simulated by a new document id.
- BG "rotated": a pasted login that Roblox renews during its check is now accepted, and the browser gets its own login back. 0.8.0 left the pasted account signed in and asked. The cost: if you sign in to that same account in another tab in that very second, that sign-in is undone unless you press Save. A sign-in as anybody else is still refused and kept.
- `normalizeStore(null)` is now refused as damaged. An absent vault is still an empty one.
- The test of `unlockedStore` is gone with that function.
- The switcher tests read the view model (`window/model.ts`). The first question (`check: false`) is not counted.
- Launcher test 3: "off" now means the feature is not loaded.
- The arrow-key test lives in `settings-ui`; `userId`, `userscope` and `accountstorage` tests belong to core.

`test/e2e-accounts.mjs`, replaced by the three new scripts because these can't hold:

- Our buttons and dialogs live in shadow roots (`dialog [data-v]`, `#ax-word`, `.rx-as-x`, `#pass`).
- Its raw messages have the old shape (no `data`), so its refusals would pass without proving anything.
- Label, colour and Remove are behind Edit; passphrase, backup and adding by cookie are closed sections.
- The frame posts no height. The frame's address changes per session, so the check of `web_accessible_resources` for equality differs.
- **Not carried over:** handles at 320 px, the light theme, the sidebar arrow, press-and-slide, the frame swapped inside the window, coming back with the Back button, and per-account playtime (servers).

### FEATURES.md, for cut-over

- "Optional paste-a-cookie switcher" should read: "Add an account by its cookie, with a check and a confirm".
- Missing: labels, colours and order; export, import and erase; recovery after an interrupted check; not in incognito.

### Bytes

- Page start: nothing on any page beyond one feature line each for the window and the gear menu. 0.8.0: 9.5 KB.
- On first hover: 3.6 KB window, 2.1 KB gear menu, plus the kit's window part.
- My own code, minified, without the kit: window content 13.0 KB (target was 7, 0.8.0 had 8.9); Accounts page 23.3 KB (target was 17, 0.8.0 had 33.7). Both miss my targets.
- Worker: 30.3 KB, loaded when asked (0.8.0: 29.3 KB, always). My target of 22 KB is missed.

### Review of the login code (another agent, 2026-12-21)

It stopped the worker at every step (648 times), changed the login at every step (669), ran 100 pairs at once and 72 failing writes, all against the test fakes. No new way to lose, leak or mix up a login. It found seven defects that 0.8.0 has too. Fixed, each with a test in `plus.test.mjs` that fails without the fix:

1. MCP `force` dropped a login Roblox had renewed for a saved account. It is saved first now. An unsaved login may still go: the tool has no `from` to name it.
2. A pasted login that Roblox renewed during its check stayed signed in.
3. "Restore previous login" could put an outdated login over the renewed one of the same account.
4. A new passphrase could be reported as failed after it was written.
5. MCP export of logins ran during an unfinished recovery. It answers `restore` now.

Left as in 0.8.0:

- A sign-in in another tab in the instant between our check and our write is overwritten. The browser has no conditional write.
- "Switched" can be said just before another tab changes the login. Nothing is lost, and the page shows the truth at once. Checking again would call a normal renewal a failure.
- If Roblox's refusal of a dead login also clears the browser's login, the user gets the recovery question. Not known whether it does.

### Not proven

- After the last changes to `swap.ts` and `ops.ts` only `plus.test.mjs` ran on Cloud. `worker.test.mjs` and `mcp.test.mjs`, the type check and the build must run on the PC.

- Nothing here has met the real Roblox: renewals, limits, moderated answers.
- The sidebar arrow in other languages is found by its place. Guess.
- Vivaldi, incognito and Firefox are reasoned from documentation or unit tests, not run.

### Account info, login page, status (features RoValra has too; 2026-12-21)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.
Built: `account.firstAccount`, `account.trustedCreator`, `account.themeSwitcher` (`info.feature.ts`), `ui.loginNotice`, `presence.offline`, `presence.studio`.
- **Appear offline** is one session rule (id 91001) for the one address `apis.roblox.com/user-heartbeats-api/pulse`. It is there only after a yes in the page, for that account and login. Gone when the switch goes off, on an install or update, on an account change, when signed out, and when it is not certain who is signed in. After a browser start it comes back for the same login only. The yes is `roxtra.presence` `{uid, mode, mark}`, "not now" is `rx.presence.no` in session storage.
- **In Studio** is sent every 30 s while a Roblox page is visible, never while Roblox says you are in a game. Switching one on switches the other off (`settings-ui/save.ts`); offline wins if both are on.
- The theme is `accountsettings /v1/themes/User/<id>`, as MCP uses it. With a theme pack for one mode the row says that the pack decides here.
- Test: `presence.test.mjs`, `info.test.mjs`, `node test/accounts/status.browser.mjs`.
- Only on real Roblox: if others really see you offline or In Studio, and the answers of the three account questions.
