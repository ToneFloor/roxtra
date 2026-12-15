# Roblox web and web-API reference (current state, as of 2026-12-15)

Purpose: facts a private browser extension (Roxtra) can rely on, with a source tag on each claim.

Tags:
- [DOC url] official Roblox page (fetched, or quoted from a search snippet where noted)
- [SRC file] found in the pinned reference clones (RoValra pushed 2026-12-15; RoGold 2.1.2)
- [SNIP url] only a web-search snippet was seen, page not fetched
- [OBS] observed by the project's own tests (not a Roblox source)
- UNVERIFIED: no source confirms it

Local source paths:
- RoValra: `D:\AI Programs\Roxtra-ref\RoValra\src\...`
- RoGold: `D:\AI Programs\Roxtra-ref\rogold-2.1.2\src\main-1.js` (minified; grep only)

---

## 0. Answer to the Plus-status question

No endpoint found that returns a user's Roblox Plus status and tier as a direct field, and no endpoint found that returns a user's personal discounted price.

Usable signals, all from source reads:
1. **Profile flag (best candidate).** `hasRobloxSubscription` is requested from `apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles` (POST, body `userIds` and `fields`). [SRC RoValra `content/core/apis/users.js` ~l.150-165] RoValra's userCard and friends list read it. [SRC RoValra `content/core/ui/profile/userCard.js` l.422, 477] RoGold reads the same field via `isRobloxPlus` on the profile-platform response `components.UserProfileHeader` (also `isPremium`). [SRC RoGold main-1.js, profile-platform schema] This is a boolean, not a tier.
2. **Premium-era membership check.** `GET premiumfeatures.roblox.com/v1/users/{userId}/validate-membership` returns a boolean (RoGold `getUsersUseridValidateMembership`). [SRC RoGold main-1.js; used in main-deferred/chunk-244.js and chunk-265.js as `premium`] Its name and contract predate Plus. Whether it now reflects Plus is UNVERIFIED.
3. **Premium upsell precheck.** `GET premiumfeatures.roblox.com/v1/users/{userId}/premium-upsell-precheck` (userId, universeId, placeId). [SRC RoGold main-1.js] Behaviour under Plus is UNVERIFIED.
4. **Plus benefits (not user status).** `GET apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits`. [SRC RoValra `content/features/plus/stats.js` l.58-72] Returns the benefit catalogue, not the caller's status (the code does not show it). UNVERIFIED for shape.
5. **Luau side (not web).** `Player.HasRobloxSubscription` and `MarketplaceService:GetRobloxSubscriptionDetailsAsync(player)` (fields `IsSubscribed`, `StartTime`, `IsOriginExperience`). [DOC https://create.roblox.com/docs/production/monetization/roblox-plus] Server-side only; not reachable from a browser extension.

Discount data:
- Catalog item details carry `discountInformation` (`originalPrice`, `totalDiscountPercentage`, `totalDiscountAmount`, `discounts[]` with `robuxDiscountAmount`, `robuxDiscountPercentage`, `discountCampaign`, `localizedDiscountAttribution`). [SRC RoGold main-deferred/chunk-117.js, main-1.js] RoValra's `ownedItemPrice.js` reads `discountInformation.originalPrice`. [SRC RoValra `content/features/catalog/ownedItemPrice.js` l.33] Whether a Plus 10%/20% discount appears here, and whether it is per-user or global, is UNVERIFIED. `discountCampaign` may name it; no source confirms.
- Game-pass product info (`apis.roblox.com/game-passes/v1/game-passes/{id}/product-info`) returns `PriceDiscountDetails[0]` (`Percent`, `AmountInRobux`) and `UserBasePriceInRobux`. [SRC RoValra `content/core/ui/games/purchaseModal.js` l.110-200] The modal text says "plusBenefit" with `percent`, so RoValra treats this as the Plus discount. Per-user? UNVERIFIED.
- Robux pricing: `premiumfeatures.roblox.com/v1/products?skipPremiumUserCheck=true`. [SRC RoValra `content/core/ui/robuxIcon.js` l.170-172] The `skipPremiumUserCheck` parameter suggests products are filtered by premium status for the caller. UNVERIFIED.

---

## 1. Roblox Plus (launched 2026-04-30)

Facts:
- Launch 2026-04-30; replaces Roblox Premium. [DOC https://about.roblox.com/newsroom/2026/04/introducing-roblox-plus-subscription (announced 2026-04-10)]
- Price: $4.99 USD per month, global. [DOC same]
- Tiers: none in the subscription itself. Bundles "Plus 500 / Plus 1000 / Plus 2000" (subscription plus 500, 1,000 or 2,000 Robux per month) were announced for "soon after launch". [DOC same] Bundle prices are not in the sources read.
- Premium: no new sign-ups. Existing members keep their stipend and trade/sell rights; the 10% bonus on extra Robux and the Premium logo end from 2026-05-30. A free one-month Plus trial stacks for existing members. [DOC same]
- Plus page: `https://www.roblox.com/plus`, referral `/plus-referral`. [SRC RoValra `content/features/plus/referral.js`; RoGold main-1.js `ghe` rule]

Discount rules (from the developer doc, which is more detailed than the newsroom):
- 10% for the first two months, 20% from the third consecutive month. Resubscribing resets to 10%. [DOC https://create.roblox.com/docs/production/monetization/roblox-plus]
- Roblox funds the discount, so creator earnings per purchase are unchanged. [DOC newsroom; DOC developer page]
- Eligible: developer products, game passes, developer subscriptions, paid-access games, avatar items. [DOC developer page]
- Excluded: items priced above 1,000,000 Robux; marketplace publishing fees, ad credits, group fees. [DOC developer page] (The newsroom lists no exclusions; the developer page is the more specific source.)
- The newsroom also lists "in-game items, avatars, and other Robux purchases". [DOC newsroom]

Other Plus benefits [DOC newsroom and developer page]:
- Free paid private servers for subscribers.
- Free Robux transfers for sender and recipient (only subscribers can send).
- Parent or caregiver approval needed for under-18s sending or receiving Robux; age-checked 18+ users skip it.
- Subscriber profile badge. RoGold renders a "Roblox+ badge" in profiles. [SRC RoGold main-1.js, `roblox-plus-badge-icon`]
- Creator side: a `PromptRobloxSubscriptionPurchase` API (in-game prompt); 250 Robux/month bonus for each of a subscriber's first three months. [DOC newsroom]

Web-side surfaces (SRC):
- RoGold nav item `nav-roblox-plus` links to `/plus`; upsell deep link `navigation/plus_upsell`. [SRC RoGold main-1.js]
- Subscription page selectors: `#roblox-subscription-container`, `ul.foundation-web-list`, `h1`. [SRC RoGold main-1.js selector map]
- Error enum value `PlusSubscriptionRequired` in a playability-gating list. [SRC RoGold main-1.js]

---

## 2. Website changes 2025-2026 that affect extensions

| Change | Evidence | Status for an extension |
|---|---|---|
| Groups renamed Communities (URLs `/groups/` to `/communities/`) | [SNIP https://devforum.roblox.com/t/introducing-roblox-communities/3268307] (rename Nov 2024); RoValra uses `/communities/${id}` and `/groups/${id}` URLs [SRC RoValra, many files] | Both URL forms appear in use. Treat both as valid. |
| Profile redesign | Forum-only evidence: July 2025 layout change that broke extensions [SNIP devforum 16-9 thread]. No official 2025 announcement found. | UNVERIFIED as a plan; selector breakage is observed. Use stable selectors listed in the project brief. |
| Catalog to Marketplace naming | RoGold uses `apis.roblox.com/marketplace-items` and `marketplace-sales` [SRC RoGold main-1.js]; catalog.roblox.com still used [SRC] | Both live in code. Marketplace is the newer name. |
| Home/charts pages | No source found | UNVERIFIED |
| New avatar editor | No source found | UNVERIFIED. RoValra still calls `avatar.roblox.com/v2/avatar/users/...outfits` and `avatar-inventory` [SRC RoValra]. |
| Chat changes | `apis.roblox.com/platform-chat-api` present [SRC RoGold main-1.js]; `privatemessages.roblox.com` still used [SRC both] | Chat endpoints exist; behaviour changes UNVERIFIED. |
| Age checks | `apis.roblox.com/age-verification-service` [SRC RoGold main-deferred/chunk-117.js]; Plus requires age check for 18+ [DOC newsroom] | Present. |
| Trusted friends / playability gates | `ContextualPlayabilityTrustedFriendRequired`, `ContextualPlayabilityCoreGated`, `PlusSubscriptionRequired` [SRC RoGold main-1.js] | Gate reasons exist as enum strings. |
| Parental controls | `apis.roblox.com/child-requests-api/v1/send-request-to-all-parents` [SRC RoValra sendRobux.js; RoGold main-1.js] | Present. Parent-approval rules for Robux transfers [DOC newsroom]. |
| Thumbnails | `thumbnails.roblox.com` used by RoGold (22 refs) and RoValra (11 refs) [SRC]. Pending status handled by retry [OBS project brief]. | Stable enough to use. |
| Asset delivery | Devforum "New Asset Delivery API Endpoints for Community Tools" [SNIP https://devforum.roblox.com/t/creator-action-required-new-asset-delivery-api-endpoints-for-community-tools/3574403]. RoValra uses `assetdelivery.roblox.com/v1/asset/?id=` [SRC]. | Old path still in code; new endpoints exist. Exact date and rules UNVERIFIED. |
| Developer doc terminology | "Documentation terminology update: Group should be Community" [SNIP devforum 3926078] | Naming only. |

---

## 3. API changes and deprecations 2025-2026

Transaction history on `apis.roblox.com`:
- `apis.roblox.com/transaction-records/v1/users/{userId}/transactions` with `transactionType` (`Purchase`, `CurrencyTransfer`, `Sale`) and `itemPricingType`. [SRC RoValra `content/core/utils/trackers/transactions.js` l.216; `robuxTransfers.js` l.57]
- `.../transaction-records/v1/users/{userId}/transaction-totals` and `transaction-types`; `.../v1/groups/{groupId}/transactions`; `.../v1/groups/{groupId}/revenue/summary/day`. [SRC RoGold main-1.js; RoValra `groupPendingFunds.js` l.13, `groupfunds.js` l.107]
- Older `economy.roblox.com/v2/users/{userId}/transactions?transactionType=TradeRobux` still used. [SRC RoValra `content/features/trading/tradeCompletedDate.js` l.143] Both coexist in code. Whether economy is retired is UNVERIFIED.
- Project brief lists `economy.roblox.com/v2/users/{id}/transactions` as UNVERIFIED; the code shows it works in RoValra. Prefer `transaction-records` for new code, with `economy` as fallback.
- Note: no source found that says economy transaction endpoints were removed. The `transaction-records` move is inferred from code, not from an announcement (UNVERIFIED as a dated change).

Legacy retirements:
- Devforum "Official List of Deprecated Web Endpoints" [DOC https://devforum.roblox.com/t/official-list-of-deprecated-web-endpoints/62889] lists retirements mostly dated 2020-2022: `api.roblox.com` groups/friends, `Trade/TradeHandler.ashx`, `asset/` and `batch/`, `messages/api/*`, `private-server/*`, thumbnail `.ashx` paths (2021), `publish.roblox.com` game-pass icon (2022). Replacements point at `*.roblox.com/docs`. The fetched copy had no 2025-2026 entries.
- Search snippet: legacy upload endpoints (`data.roblox.com/ide/publish/UploadNewMesh`, `UploadNewAnimation`) removed 2026-04-13 [SNIP devforum 62889 thread]. UNVERIFIED beyond snippet.
- Develop API asset endpoints deprecation scheduled 2025-07-01 [SNIP https://devforum.roblox.com/t/develop-api-asset-endpoints-deprecation/3293093]. Status UNVERIFIED.
- Still-live endpoints per code: `friends.roblox.com`, `groups.roblox.com`, `users.roblox.com/v1/users/authenticated`, `trades.roblox.com`, `presence.roblox.com` (see table, section 4).

Open Cloud and API keys:
- Open Cloud v2 (`apis.roblox.com/cloud/v2/...`) needs an API key in `x-api-key`, or OAuth 2.0 Bearer. Cookie auth listed as "not recommended" and not for production. [SNIP https://create.roblox.com/docs/cloud/llms.txt and universes reference, via search, not fetched directly]
- Rate limits shown for universes endpoints: 120/min per API key owner and per OAuth authorization. [SNIP same]
- Group-owned API keys: deprecation planned (no new keys 2025-11-21, no edits 2025-12-11, stop 2026-01-30) was paused. Status: deferred as of 2025-11-14. [DOC https://devforum.roblox.com/t/deferred-api-key-consolidation-deprecating-group-owned-api-keys/4068530] Current state after that: UNVERIFIED.
- Project note: group-owned keys return 401 on group endpoints (owner memory). [OBS]
- Cookie-authenticated `apis.roblox.com` web endpoints (the ones extensions use) are not Open Cloud. They need the `.ROBLOSECURITY` cookie plus the CSRF/BAT headers below.

CSRF:
- Mutating or non-GET calls get 403 with `x-csrf-token` header; retry with that token. [SRC RoValra `background/background.js` l.553; `content/core/api.js` l.855] Project brief confirms for `catalog.roblox.com/v1/catalog/items/details` (POST). [OBS]

Bound auth token (BAT, `x-bound-auth-token`):
- Header name is `x-bound-auth-token`. [SRC RoGold main-1.js, `TOKEN_HEADER_NAME`]
- RoGold reads the page meta attributes `data-is-bound-auth-token-enabled`, `data-bound-auth-token-whitelist`, `data-bound-auth-token-exemptlist`, `data-hba-indexed-db-name`, and `secure-authentication-intent-enabled`. [SRC RoGold main-1.js]
- RoValra's `hbaClient.generateBaseHeaders(url, method, isLoggedIn, body)` adds the header on every non-background, non-RoValra API call when it returns a token. [SRC RoValra `content/core/api.js` l.655-670]
- Which endpoints require BAT: UNVERIFIED. Both extensions gate it on a whitelist, so exact requirement is not in the source. Treat it as "some endpoints, decided by Roblox server-side whitelist".
- BAT signing needs a client-side key pair in IndexedDB (`generateSAIObject`, `getCryptoKeyPair` in RoGold). [SRC RoGold main-1.js] Do not reimplement; use the page's own generator (a page-context call) or skip.

Rate limits (observed, not documented):
- `games.roblox.com/.../servers/Public`: 3 requests / 60 s (`x-ratelimit-limit: 3;w=60`). [OBS project brief]

---

## 4. Endpoint families used by both extensions

Counts: RoValra = `subdomain:` references in `src` (2026-12-15 pull). RoGold = host string references in `main-1.js` and `main-2.js`. Both are approximate usage counts, not call counts.

| Host | Path prefix (examples) | Purpose | RoValra refs | RoGold refs | Auth / notes |
|---|---|---|---|---|---|
| apis.roblox.com | `/user-profile-api/v1/user/profiles/get-profiles`, `/profile-platform-api/v1/profiles/get` | Profile flags (verified, Plus) | many | 64 total | cookie; POST |
| apis.roblox.com | `/transaction-records/v1/users/{id}/transactions`, `/transaction-totals`, `/groups/{id}/revenue/summary/day` | Transaction and revenue history | yes | yes | cookie; BAT possibly |
| apis.roblox.com | `/roblox-subscriptions/v1/roblox-plus/benefits` | Plus benefit catalogue | 1 | — | cookie |
| apis.roblox.com | `/game-passes/v1/game-passes/{id}/product-info` | Game pass price and discount | yes | — | cookie |
| apis.roblox.com | `/transfer/v1/robux-transfer/...`, `/child-requests-api/v1/...` | Robux transfer limits, parental approval | yes | yes | cookie; CSRF on POST |
| apis.roblox.com | `/marketplace-items`, `/marketplace-sales`, `/age-verification-service`, `/platform-chat-api`, `/user-settings-api/v1/user-settings` | Marketplace, age, chat, settings | — | yes | cookie |
| apis.roblox.com | `/toolbox-service/v2/assets/{id}` | Asset details | yes | yes | cookie |
| apis.roblox.com | `/cloud/v2/...` | Open Cloud v2 | — | — | API key or OAuth; not cookie |
| economy.roblox.com | `/v2/users/{id}/transactions`, `/v2/assets/{id}/details`, `/v1/developer-exchange/info`, `/v1/user/currency` | Legacy transactions, asset details, DevEx, balance | 16 | 10 | cookie |
| premiumfeatures.roblox.com | `/v1/users/{id}/validate-membership`, `/premium-upsell-precheck`, `/v1/products?skipPremiumUserCheck=true` | Premium/Plus checks, Robux products | 3 | 2 | cookie; semantics UNVERIFIED |
| users.roblox.com | `/v1/users/authenticated`, `/v1/users/{id}` | Own user id, user info | 35 | 21 | cookie |
| friends.roblox.com | `/v1/my/friends/requests`, `/v1/users/{id}/friends` | Friends and requests | 23 | 43 | cookie; state-changing ones need CSRF; do not call for real (brief) |
| groups.roblox.com | `/v1/groups/{id}`, `/v1/groups/{id}/membership` | Group data | 21 | 89 | cookie |
| games.roblox.com | `/v1/games`, `/v1/games/{id}/servers/Public`, `/v1/private-servers/my-private-servers` | Game and server lists | 84 | 36 | cookie; servers/Public rate-limited (3/60s) |
| gamejoin.roblox.com | game join and server lookup | Join flow | 17 | 9 | cookie |
| catalog.roblox.com | `/v1/catalog/items/details` (POST), `/v1/search/items` | Item details, search | 22 | 27 | POST needs CSRF handshake |
| inventory.roblox.com | `/v2/users/{id}/inventory/{assetType}` | Inventory | 10 | 12 | cookie; paged |
| avatar.roblox.com | `/v2/avatar/users/{id}/outfits`, `/v1/avatar-inventory`, `/v2/avatar/...` | Outfits, avatar | 33 | 31 | cookie |
| thumbnails.roblox.com | `/v1/users/avatar-headshot`, `/v1/assets` | Thumbnails | 11 | 22 | may return `Pending`; retry |
| presence.roblox.com | `/v1/presence/users` (POST) | Online/in-game presence | 11 | 2 | cookie; POST needs CSRF |
| trades.roblox.com | `/v1/trades/{type}`, `/v1/trades/{id}`, `/v2/trades/...`, `/v2/users/{id}/trades` | Trades | 6 | 17 | cookie |
| badges.roblox.com | badge info | Badges | 9 | 12 | cookie |
| assetdelivery.roblox.com | `/v1/asset/?id=` | Asset file delivery | 9 | 11 | cookie or public |
| develop.roblox.com | `/v1/universes/...`, `/v1/places/...` | Creator data | 14 | 32 | cookie |
| privatemessages.roblox.com | conversations and messages | Chat | 2 | 9 | cookie |
| notifications.roblox.com | notification counts | Notifications | — | 17 | cookie |
| accountinformation.roblox.com | account data | Account info | — | 19 | cookie |
| www.roblox.com | `/my/account`, `/users/{id}/profile`, `/plus`, `/catalog`, `/communities/...` | Page routes and HTML | 8 | 33 | page HTML; some JSON |
| auth.roblox.com | login and auth | Auth | — | 5 | cookie |
| locale.roblox.com | locale | Locale | — | 9 | cookie |
| clientsettings(cdn).roblox.com | `/v2/settings/application/WebClientApp` | Feature flags | 2 | — | public |
| metrics.roblox.com | `/v1/games/report-event` | Telemetry | 1 | — | not needed |
| devforum.roblox.com, blog.roblox.com, create.roblox.com | docs/announcements | Reference | some | some | public |

Note on RoValra `billing`: one `subdomain: 'billing'` ref exists [SRC RoValra]; endpoint not identified in this pass (UNVERIFIED).

---

## 5. Gaps and next steps (for the manager)

- Plus status: a direct per-user tier field was not found. Best signals are `hasRobloxSubscription` (profile-platform) and `validate-membership`. Whether `validate-membership` reflects Plus needs a logged-in check by the owner, which the brief forbids for the agent. Use mocks only.
- Discount: `PriceDiscountDetails` and `discountInformation.discounts[].discountCampaign` may carry the Plus discount, but no source ties them to Plus. Needs owner-side verification with a logged-in account (owner-run, read-only).
- Changelog-level web changes for 2025-2026 are thin in sources reached. Only the Communities rename and the Plus launch are dated and sourced. Profile redesign and avatar editor are unconfirmed.
- No source read states current BAT whitelists.

## Live check 2026-12-15 [RUN] (owner's logged-in Chrome, read-only)
- `POST apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles` body `{userIds:[id], fields:["names.combinedName","hasRobloxSubscription","isVerified"]}` -> 200, `profileDetails[0].hasRobloxSubscription` is a boolean. Owner's account: false.
- `GET premiumfeatures.roblox.com/v1/users/{id}/validate-membership` -> 200, body `false` for the same account. Consistent with the flag; whether it is true for a Plus subscriber is still UNVERIFIED (no Plus account available).
- `GET catalog.roblox.com/v1/search/items/details` rows: no `discountInformation` key on any of 10 rows for a non-Plus viewer. Shape of the Plus discount in responses stays UNVERIFIED.
- Consequence: tier (10% vs 20%) cannot be auto-detected; only "has Plus yes/no". Tier needs a manual setting, or reading `discountInformation` / `PriceDiscountDetails` when Roblox returns them to a Plus viewer.
