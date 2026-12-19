# Roxtra security and safety review

Date: 2026-12-15. Scope: `src/**` and `build.mjs` as they stand on disk (static review, no build, no browser).
Method: grep for every dangerous sink and every message, event and request path, then a read of each hit.
Severity is for this threat model: a private extension running with the owner's logged-in Roblox session.

**Overall: no Critical or High findings.** No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`,
`eval` or `new Function` anywhere in `src/`. All attacker text (names, item, group and trade-partner names, Rolimons
rows, notification text) reaches the DOM as text nodes through `h()`. Every `href` built from remote data has a fixed
`https://www.roblox.com/...` or `/...` prefix plus a numeric id, or goes through a checked helper.

An important limit on threat (b): a hostile script running on www.roblox.com already has the user's full session.
It can call trades, friends, groups and avatar endpoints directly, with its own CSRF handshake. Driving Roxtra's
buttons gives it no Roblox power it lacks. So findings of that kind are Low. The exceptions are anything that
changes Roxtra's own state, or that reaches extension-only capabilities such as tabs and storage.

---

## Medium

### M1. Settings import silently accepts custom CSS and switches on account-changing features
`src/options/options.ts:71-78`. The import keeps any key whose JS type matches the default. That covers
`adv.customCss` (a string), `trades.live`, `groups.bulkLeave`, `inventory.unfavorite`, `home.privacy` and
`avatar.wearOutfit` (booleans). Select-type values are not checked against their allowed choices.
- **Exploit.** Someone shares a "nice theme" `roxtra-settings.json`, and the user imports it. Two things happen:
  1. Its `adv.customCss` is injected into every roblox.com page (`src/content/global.ts:60-61`). It can:
     - restyle Roxtra's own confirm dialogs, for example swap or hide the Cancel and "Yes, decline / unfriend /
       leave" buttons with `order` or `display:none`, so the user misclicks into an irreversible action;
     - hide Roblox's own trade or purchase warnings;
     - load `background:url(https://attacker/...)` on page-specific selectors. That tracks which pages, items and
       profiles the user opens. Attribute-selector exfiltration of page data would also be possible, but whether
       it works depends on Roblox's CSP `img-src` (**unconfirmed**).
  2. The same file quietly switches on live trade declines and the bulk tools.
- **Fix.**
  - Never import `adv.customCss` or any state-changing toggle. Keep the user's current values for these keys:
    `trades.live`, `friends.bulkUnfriend`, `groups.bulkLeave`, `inventory.unfavorite`, `home.privacy`,
    `avatar.wearOutfit`, `avatar.multiEquip`, `avatar.saveOutfit`, `avatar.bodyAdvanced` and every `notify.*`.
    Alternatively, show them in an "also import these?" list that is unticked by default.
  - Validate select values against `o.options`.
  - Clamp numbers such as `layout.width`.
  - Give the Custom CSS box itself a short warning: "CSS from others can hide or move buttons."

### M2. Bulk unfriend is ON by default
`src/shared/settings.ts:246` has `friends.bulkUnfriend` with `default: true`. AGENT-BRIEF rule 2 says features that
act on the account ship OFF. Every other account-changing toggle is `default: false`: `trades.live` (211),
`inventory.unfavorite` (124), `home.privacy` (290), `groups.bulkLeave` (313) and `avatar.*` (49-58).
- **Exploit.** No outside attacker is needed. A sibling using the PC, or a misclick sequence, can remove friends
  without anyone having opted in. Combined with L1, a page script can also drive the flow (see L1 for the limit).
- **Fix.** Set `default: false`.

---

## Low

### L1. No `isTrusted` check on any confirm button or Roxtra-state toggle
`isTrusted` appears nowhere in `src/`. Every confirm is an in-page DOM button that a page script can `.click()`:
- `src/content/trades.ts:417` (confirm-decline)
- `src/content/friends.ts:366` (confirm unfriend)
- `src/content/groupextras.ts:417` (leave)
- `src/content/home.ts:313` (privacy change)
- `src/content/avatareditor.ts:103-106` (the step runner behind `st.confirm`)
- the per-item unfavorite confirm in `src/content/inventory.ts`
- the streamer-mode pill, `src/content/streamer.ts:25-27`

- **Exploit.** As noted at the top, a hostile roblox.com script gains no new Roblox power here. What it does gain
  is persistent changes to Roxtra's own state. Example: it clicks `#<PILL_ID>`, which calls `saveSettings`, and
  streamer mode stays off for every later page while the user is live.
- **Fix.** Add one helper in `dom.ts`, `trusted(fn)`, which runs `(e) => { if (e.isTrusted) fn(e); }`. Use it for:
  - every confirm "Yes" button and every button that calls `saveSettings` from a content script;
  - the `onchange` handlers that build the selection sets.

### L2. 3D viewer fetches any URL handed to it (no host allow-list)
In `src/shared/avatar3d.ts:55-60`, `hashUrl` passes through any string that starts with `http://` or `https://`. It is
used for the render `imageUrl`, the OBJ, the MTL and every texture: `src/content/view3d.ts:51-65`, `:93` and `:104`.
- **Exploit.** All current sources are Roblox responses: the avatar render, then CDN JSON. If Roblox ever returned an
  attacker-influenced URL, or a future caller passed a URL `source`, the content script would fetch an arbitrary host.
  That leaks the user's IP and timing; credentials are omitted. The data is parsed as text or an image only, so there
  is no code execution.
- **Fix.** In `hashUrl`:
  - accept a full URL only if `protocol === "https:"` and the host matches `/^[a-z0-9-]+\.rbxcdn\.com$/`;
  - otherwise require the hash to match `/^[A-Za-z0-9]{16,64}$/` (check the real hash format) and throw if it does not.

### L3. The page can force Roxtra features off through sessionStorage
In `src/shared/coexist.ts:13-24`, the "RoGold installed" answer is cached in the page's own `sessionStorage`
(`rx.hasRoGold`), which page scripts can write.
- **Exploit.** A page script sets `sessionStorage["rx.hasRoGold"]="1"`. With `coexist.rogold = "auto"`, Roxtra then
  silently disables these features for the tab:
  - banned-profile redirect (`banned.ts:163,166`)
  - friends tools (`friends.ts:70`)
  - groups (`groupextras.ts:453`)
  - item extras (`itemextras.ts:244`)
  - servers (`servers.ts:413`)
  - transactions (`transactions.ts:215`)

  The impact is nuisance only.
- **Fix.** Keep the cache in a module variable (one probe per page is cheap), or in `chrome.storage.session` after
  calling `setAccessLevel`.

### L4. Any page script can trigger 3D renders through `roxtra:view-outfit-3d`
At `src/content/outfit3d.ts:96`, the listener is on `window`, in the capture phase. `outfitIdFrom`
(`avatar3d.ts:359-363`) validates the id properly. A primitive `detail` (number or string) crosses from the page
world, so this is reachable.
- **Exploit.** A page script fires the event in a loop with different ids. Each event costs:
  - a GET of the outfit details;
  - a POST to `avatar.roblox.com/v1/avatar/render` with the user's cookies.

  This burns the user's render and outfit rate limits, so Roxtra's other 3D views fail with "rate limited". Nothing
  changes on the account. The render chain serialises requests, which limits the damage.
- **Fix.** Content scripts from this extension in the same frame share one isolated world. Instead of a DOM event, have
  `outfit3d.ts` expose `globalThis.__rxOutfit3d = (id) => show(...)` in that isolated world. Page scripts cannot reach
  it. Have `outfitView.ts:19-20` call that function.

### L5. `web_accessible_resources` lets roblox.com detect Roxtra
At `build.mjs:24`, `content/view3d.js` is exposed to `https://www.roblox.com/*` without `use_dynamic_url`.
- **Exploit.** Roblox, or any script on its pages, can `fetch("chrome-extension://<id>/content/view3d.js")` to detect
  that Roxtra is installed. An unpacked extension has a stable id per install path. The script can also `import()` the
  module into the page world, which is harmless there because `chrome.*` is absent and it gains no privileges.
- **Fix.** Add `use_dynamic_url: true` to that entry, then test once that `import(chrome.runtime.getURL(...))` still
  loads in Chrome (**unconfirmed**; Firefox ignores the flag). Scope is already limited to roblox.com, which is good.

### L6. The open-tabs message has no rate limit
`src/background/outfitTabs.ts:5-9` checks the sender id and strictly validates URLs
(`^https://www.roblox.com/catalog/\d{1,20}$`, max 25), which is good. But nothing limits how many messages arrive.
- **Exploit.** Only possible from a compromised content script (a renderer exploit): it can loop messages and open
  hundreds of background tabs. That is a denial of service, not a data risk.
- **Fix.** Accept at most one batch per 5 s per tab, and require `sender.tab?.url` to start with
  `https://www.roblox.com/`.

### L7. `h()` would turn future mistakes into XSS
At `src/shared/dom.ts:14-15`, a non-function `on*` value falls through to `setAttribute("onclick", "<string>")`. There
is also no scheme check on `href` or `src`. I verified that no current caller passes a string `on*` and that every
dynamic `href` is safe:
- fixed-prefix templates with numeric ids;
- `safeUrl` (`layout.ts:27-41`: https and *.roblox.com only, or `/path` but not `//`);
- social links (`profileextras.ts:108-111`: http and https only);
- `roblox://` join links built from a regex-checked job id (`home.ts:84-86`).

- **Fix (hardening).** In `h()`:
  - ignore `on*` keys whose value is not a function;
  - for `href`, `src`, `action` and `formaction`, drop values whose scheme, after trim and lower-case, is not `https:`,
    `http:`, `blob:`, `roblox:`, `#` or `/`.

### L8. CSRF token is attached to any URL `rbx()` is given
At `src/shared/api.ts:36`, the token goes to whatever URL is passed. Today every caller passes a roblox.com constant,
so this is **not exploitable now**.
- **Fix.** Attach `x-csrf-token` only when `new URL(url).hostname` ends with `.roblox.com`.

### L9. Minor items
- **`webNavigation` permission** (`build.mjs:18`). It shows the "read your browsing history" install warning, although
  the listener is filtered to `www.roblox.com` profile URLs (`bannedRoute.ts:9-16`). It is acceptable for a private
  build; note it if the extension is ever published.
- **Social-link chips** (`profileextras.ts:181`). The visible text comes from the profile owner (`target`, 40 chars),
  so it can claim to be one site while linking to another. `rel="noopener noreferrer nofollow"` and the URL in `title`
  are good. Consider showing `new URL(url).hostname` in the chip.
- **`eventUrl(id)`** (`discover.ts:476`). It does not encode the API-supplied id, but the host is fixed, so at worst a
  path change on roblox.com. Use `encodeURIComponent(id)`.
- **`cssStr`** (`layout.ts:222`). It escapes `" \ \n \r` but not `\f`. Its input comes from Roblox's own nav DOM, so
  this is not reachable by attackers. Add `\f` for completeness.
- **CSV guard** (`transactions.ts:152`). It prefixes `= + - @ \t \r` with `'`. That is the standard OWASP set and is
  correct. Leading spaces are not stripped. Excel does not evaluate " =..." so no action is needed.

---

## Checked and found fine

- **Message handlers.** All use `chrome.runtime.onMessage`. There is no `onMessageExternal` and no
  `externally_connectable`, so web pages cannot message the worker.
  - Four handlers check `sender.id === chrome.runtime.id`: `rolimons.ts:69`, `openpage.ts:4`, `outfitTabs.ts:6` and
    `playtime.ts:134`.
  - `openpage` takes a page name, never a URL.
  - `rolimons` accepts only positive integers, at most 400. It returns rows only and never fetches without ids.
  - `bannedRoute` (`:18-26`) is keyed to `sender.tab.id` and is one-shot.
- **No `window.addEventListener("message")` / `postMessage`** anywhere.
- **Notification clicks.** `clickUrl` (`shared/notify.ts:352-364`) rebuilds a fixed roblox.com URL from regex-checked
  digits; the notification id is never used as a URL. Notification text is plain text from `cleanName`.
- **Data egress.** Every network host is a `*.roblox.com` API, `*.rbxcdn.com`, or `api.rolimons.com`. Rolimons is
  fetched from the worker with `credentials: "omit"`, at most once per 10 min, with backoff. The `github.com` hits in
  `src/` are attribution comments only.
- **Host permissions** (`build.mjs:20`). Eight specific Roblox API hosts plus Rolimons. There is no `<all_urls>`,
  `tabs`, `scripting`, `cookies` or `webRequest` permission, and each host is used by the worker or an extension page.
- **Background CSRF and user id** live in `chrome.storage.session`. Content scripts cannot read that storage by default,
  and no `setAccessLevel` call widens it.
- **Account-changing requests:**
  - decline: `api.ts:210`
  - unfriend: `api.ts:197`
  - leave group: `groupextras.ts:361`
  - unfavorite: `inventory.ts:84`
  - privacy: `home.ts:324`
  - avatar steps: `avatareditor.ts:103`

  Each one:
  - is reached only from an explicit confirm that lists exactly what will change;
  - runs one at a time with delays and no 429 retry storm;
  - builds its URL from integers (`unfavoriteUrl` uses `int()` checks);
  - sits behind a toggle that defaults OFF, except M2.

  Owned communities are excluded from bulk leave.
- **Imports.**
  - Layout import (`layout.ts:168-174`) runs through `normalizeLayout` and `safeUrl`.
  - Playlists import (`discover.ts:337-360`) runs through `normalizePlaylists`, with caps.
  - Friend-tag colours run through `cleanColor`, which requires `#rrggbb`.
  - The accent colour runs through `hexOk` (`global.ts:12`).
- **CSS built from data.** Layout selectors use `CSS.escape` and `cssStr`. The streamer CSS is built from constants
  only. User colours are assigned through `el.style`, not through CSS text.
- **ICS export** (`discover.ts:437-475`). It escapes text properly and strips CR/LF from the URL, so attackers cannot
  inject properties or alarms.
- **Open-tab and redirect helpers.**
  - `outfitTabs` uses a strict catalog regex.
  - `servers.ts:120-123` goes only to `joinUrl`, which uses `encodeURIComponent`.
  - `banned.ts:57` redirects to a path built from an integer id.
- **Coexist probe.** It is a single `fetch` of one fixed `chrome-extension://` URL with a 1.5 s timeout. It sends
  nothing and receives only an ok/not-ok answer. The weak spot is the page-writable cache (L3).
- **Dynamic `import()`.** It is the extension's own fixed path only (`view3dLoader.ts:17`). No string from the page or
  from remote data reaches it.

## Quick buy on Marketplace cards: the purchase path (added 2026-12-17)

`src/shared/quickbuy.ts` (pure, `test/unit/quickbuy.test.mjs`), `src/content/quickBuyGate.ts` (catalog bundle),
`src/content/quickBuy.ts` (lazy `content/quickbuy-ui.js`), `test/e2e-quickbuy.mjs` (mocked purchases only). Setting
`catalog.quickBuy`: `risk: "acts-on-account"`, ON by default because the owner asked for it. The confirm dialog has no switch.
Together with Copy outfit's Buy missing (next section, which reuses its pure half) this is the only ROXTRA code that spends Robux.
- **Endpoints, checked against Roblox's own `ItemPurchase.js` bundle (2026-12-17).**
  `POST apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/purchase-item` with exactly Roblox's body:
  collectibleItemId, collectibleProductId, expectedCurrency 1, expectedPrice, expectedPurchaserId (the signed-in id),
  expectedPurchaserType "User", expectedSellerId, expectedSellerType, idempotencyKey. Items without a collectibleItemId use
  `POST economy.roblox.com/v1/purchases/products/{productId}` with {expectedCurrency, expectedPrice, expectedSellerId}. Resale
  (`purchase-resale`) is never called from Quick buy: Limiteds (legacy or collectible), and experience-only items, open the item page.
  (Copy outfit can call it, only for a Limited whose own box was ticked: see below.)
- **Nothing is bought without the confirm.** The confirm is `shared/confirm.ts`: it resolves true only on an `isTrusted`
  click or Enter on its button (a page script's `.click()` does nothing, checked in e2e), Escape and outside clicks cancel, and Cancel
  has focus. It shows the item's name, seller, picture (only an `https://*.rbxcdn.com/` URL from the card), the exact price
  that will be sent, the Plus estimate (informational: the request is always sent at the full price, so Roblox refuses with
  PriceMismatch rather than charging a different amount), the current balance and the balance after. Not enough Robux shows
  "Get Robux" in place of Buy.
- **The price in the request is the price in the dialog.** Price, seller and ids come from a fresh read (ttl 0) made after the
  click, and `expectedPrice` makes Roblox refuse instead of charging another price. Ids must be UUIDs and ids numeric before they
  reach a URL (`purchaseRequest` throws otherwise).
- **One purchase per confirm.** One flow per tab (`busy`): a second click on Buy or a double click on the confirm button does
  nothing (checked in e2e). One idempotency key (`crypto.randomUUID()`) per confirmed click. `rbx()` resends only after the CSRF
  403 handshake (Roblox has not processed that request) and never on 429 (`retry429: false`). A timeout, 5xx or unreadable answer
  is reported as "may or may not have gone through, check your inventory": never resent.
- **Right account.** `freshViewerId()` must equal the id the dialog was built for (an account switch in another tab while the
  dialog was open stops the purchase), and `expectedViewer` makes `rbx()` check again before any resend.
- **The page cannot trigger it.** Buy and confirm need trusted clicks; nothing listens to page events or messages; the card
  link's navigation and Roblox's handlers never see the click (`preventDefault` + `stopPropagation`).
- **Errors are text.** Roblox's own error text reaches the DOM only through `h()` text nodes, trimmed to 160 characters.
- **Roblox's cart is untouched.** ROXTRA does not call any cart endpoint; Roblox's "Add" button keeps its own handler, only
  its label is changed by CSS (`::after "Add to cart"`, English pages only).
- **Residual risk.** Default ON means a user who never opened settings sees a Buy button; the confirm, the fresh price and
  `expectedPrice` are the safeguards. Plus pricing on purchases is unverified (see above). The first real purchase must be made
  by the owner on a live, signed-in page.

## Copy outfit: wear and buy paths (added 2026-12-18)

`src/shared/copyOutfit.ts` (pure + the purchase runner with every network call injected, `test/unit/copyoutfit.test.mjs`),
`src/content/copyOutfit.ts` (lazy `content/copyoutfit-ui.js`), hooks in `src/content/profileOutfits.ts` / `profile.ts` /
`viewOutfits.ts` / `shared/outfitView.ts` (`onCopy`), `planLook()` added to `src/shared/avatarwear.ts`, `test/e2e-copyoutfit.mjs`
(every purchase and avatar endpoint mocked). Setting `profile.copyOutfit`: `risk: "acts-on-account"`, ON by default (owner request
2026-12-18; the unit test's ON_BY_OWNER list names it). The buy confirm has no switch. `profile.copyOutfitCap` (default R$ 1,000).
- **Opening the panel changes nothing.** Reads only: avatar v2 user avatar or v3 outfit details, one batched catalog details POST
  (+ one for bundles), is-owned per item for the viewer (`private`, 60 s), up to 8 `catalog/v1/assets/{id}/bundles` look-ups for
  missing body parts / heads / animations, the balance. A logged-out viewer sees prices; every action button is disabled.
- **Only trusted clicks, only after a confirm.** The panel's Wear / Buy / Buy + wear / Wear it now / Stop buttons ignore
  `!e.isTrusted`; every account change goes through `shared/confirm.ts` (trusted click or Enter only). e2e checks a scripted
  `.click()` on each button and on the confirm sends nothing.
- **Wear what I own** builds the look from owned items only (`ownedLook`: unowned body parts / head / animation slots keep your
  current part), then `planLook()` reads your avatar fresh and the confirm lists the `describeDiff` lines, the items left out, the
  slots kept and every request. Requests go through `runSteps()`, so `assertAllowedStep()` (the avatar whitelist) still applies.
  "Save as new outfit" adds the existing `createOutfitStep` (v3/outfits/create) and is named in the confirm.
- **Buy missing.** One confirm lists every line with its price, a tick per line (shop lines on, Limiteds OFF in their own list,
  labelled "bought from the cheapest reseller only if you tick them"), the live total and balance after; the button reads
  "Buy N for R$ X" and is disabled with nothing ticked or not enough Robux. Above 30 items or the user's Robux cap a second,
  red confirm must be accepted. Then `runPurchases()` goes one line at a time: `freshViewerId()` must still be the viewer, a
  fresh (ttl 0) details + is-owned read (owned = skipped, no request), the fresh price must EQUAL the confirmed price (any change
  stops the run), a fresh balance must cover it, then ONE request with its own `crypto.randomUUID()` idempotency key,
  `retry429: false`, `expectedViewer`. A refusal stops the run; a timeout / 5xx / unreadable answer is reported as "may or may not
  have gone through" and stops the run (never resent); Stop ends the run after the line in flight. Lines after a stop are listed
  "Not sent". Shop lines use quickbuy's `offerFromAsset/offerFromBundle` + `purchaseRequest` unchanged.
- **Resale (new).** Only for a ticked Limited: `GET apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/resellers?limit=10`
  (fresh), cheapest valid listing (UUID ids, positive integer price), then `POST .../purchase-resale` with the purchase-item body
  plus `collectibleItemInstanceId` and `rentalOptionDays: null` (shape from RoGold's request schema; NOT yet verified live).
  `expectedPrice` = the listing price, which must equal the price shown in the confirm.
- **Unit-tested invariants** (mocked IO): exactly one send per confirmed line; nothing for excluded lines; no resale without the
  tick; stop on price change, refusal, off-sale, failed re-read, account switch, short balance; no retry on status 0/500/503 or a
  thrown send; Stop honoured. **e2e** (mocked endpoints): no request before the confirm, a scripted click buys nothing, unticked
  line never requested, resale only when ticked and behind the cap confirm, price change and HTTP 500 stop the run, Stop.
- **Residual risk.** Resale body and `catalog/v1/assets/{id}/bundles` are unverified on a signed-in account; Plus totals are an
  estimate (requests are always sent at the full price). The first real Copy-outfit purchase must be made by the owner, case by case.

## Chat "Mark all as read" (added 2026-12-17)

`src/shared/chatread.ts` (pure, `test/unit/chatread.test.mjs`), `src/content/chatRead.ts` (lazy `content/chat-ui.js`).
Endpoints checked against Roblox's ReactChat bundle (2026-12-15 build): `GET platform-chat-api/v1/get-conversation-metadata`,
`GET .../get-user-conversations?include_user_data=true&pageSize=20`, `POST .../mark-conversations {conversation_ids}`.
Only marks read (no message is sent, nothing deleted); runs only on a trusted click on the button in Roblox's chat header;
at most 15 list pages, mark calls 20 ids each, one at a time with a 300 ms gap, 429s back off in `rbx()`; `expectedViewer`
guards the writes. Conversation ids are only sent back to the same API (JSON body), never put in a URL or the DOM.

## Profile style (added 2026-12-16)

`src/shared/profilestyle.ts` (pure, `test/unit/profilestyle.test.mjs`), `src/content/profilestyle.ts` (`test/e2e-profilestyle.mjs`).
A player puts `[rx1 b=<asset id base 36> c=<6 hex> f=line|ring|none]` in their public About; other ROXTRA users see a
banner and accent. The attacker is the profile owner: they control the description text, and the asset they point at.
- **Data in, strictly parsed.** Values may only be `[a-z0-9]`, single spaces, at most 64 characters, `b` a safe
  integer 1..1e13, `c` exactly 6 hex digits, `f` from a fixed list. One bad token, a repeated key or a missing `b`/`c`
  and the whole code is ignored. No quote, `<`, `:`, `/`, `(`, `;`, `#` or URL can reach any sink. Unknown keys are ignored.
- **The image URL never comes from the description.** Only an asset id does. The URL comes from
  `thumbnails.roblox.com/v1/assets` (GET), only for state `Completed` (moderated `Blocked` images are never shown), and
  only if it is `https:` on `*.rbxcdn.com` with no port or credentials (`safeCdnUrl`; also refuses quotes, parentheses,
  backslashes and spaces). So the viewer's IP and timing only ever go to Roblox. Roblox moderates and re-encodes every
  upload (animated GIFs come back static), so payload tricks in the picture are stripped before we see it.
- **Rendering.** An `<img>` built with `h()`, `src` assigned after the check, `referrerpolicy=no-referrer`,
  `loading=lazy`, `decoding=async`, `alt=""`. The bytes are never fetched into JS, no SVG, no HTML strings, no CSS
  `url()`. The colour goes through `el.style.setProperty("--rx-ps-accent", "#" + hex)` after `isHex6`, never CSS text.
  The banner sits in its own box above Roblox's header (fixed height, `contain:strict`), so it cannot cover Roblox's
  buttons or spoof Roblox UI beyond a picture in a clearly separate strip.
- **Hiding the code** edits only text nodes (`node.data`), never textareas/inputs/contenteditable, and only when a
  valid code was found, under the profile container, for 30 s.
- **No writes.** The editor only copies the code to the clipboard. There is no POST/PATCH to the description or
  anywhere else (the e2e test asserts no non-GET request to users/thumbnails). Asset ids pasted by the owner are
  accepted as digits, `rbxassetid://N` or `*.roblox.com` links only.
- **Cost.** The description comes from `users.roblox.com/v1/users/<id>`, the same cached URL the details card uses
  (shared tab cache, so no extra call when that card is on). One thumbnails GET only when a banner code is present.
- **Residual.** A profile owner can choose an unpleasant but Roblox-approved picture; the `profile.styles` setting
  turns every style off. A viewer learns nothing new about the owner and the owner learns nothing about viewers.

## Done well
- There is not a single HTML-string sink in the code base: `h()`, `textContent` and `replaceChildren` are used
  everywhere.
- Background handlers check the sender, take names instead of URLs, and validate ids with regexes. URLs are rebuilt
  rather than trusted.
- Account-changing features are opt-in, have an exact-list confirm, are sequential and rate-aware, and have a single
  code path each, commented `STATE-CHANGING`.
- Permissions are minimal, and the only non-Roblox host is fetched without credentials and on a strict budget.
- The CSV formula guard, ICS escaping, `safeUrl`, `cleanColor`, `hexOk` and `outfitIdFrom` are all small, pure and
  testable.
