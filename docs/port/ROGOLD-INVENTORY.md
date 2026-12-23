# RoGold -> Roxtra feature inventory

Source: RoGold v2.1.2 (Alrovi ApS), pinned copy `D:\AI Programs\Roxtra-ref\rogold-2.1.2` (hashes: `Roxtra-ref\rogold-2.1.2.sha256`).
Evidence tag: `[DATA]` = RoGold's own shipped UI strings (`locales/en-us.json`, 163 feature descriptions in `Roxtra-ref\rogold-feature-strings.txt`). No behaviour is verified yet; every row still needs its Roblox API call confirmed live before it is built.

Method: read RoGold for what each feature does and which Roblox endpoints/constants it uses, then write Roxtra's own code. No bundle code is pasted. Credit goes in options + `CREDITS.md`. No store publish.
Paid tiers ("Ultimate", "Developer Edition") are NOT gated in Roxtra; features are free.

Needs: **P** = public Roblox API, testable logged out. **L** = needs the owner's logged-in session (mock in Playwright, owner confirms). **B** = RoGold's own backend (`rogold.live`): value data, levels/XP, reviews, themes gallery, weekly recap, event tracker, synced outfits. Cannot be copied; rebuild locally or drop.

Tier: **A** match RoGold closely, **B** same function, **C** drop / stand-in.

| # | Area | Features (from RoGold) | Needs | Tier | Roxtra today |
|---|---|---|---|---|---|
| 1 | Trading | accept/decline confirm shows what each side gives + values; fairness vs RAP, 30% tax; block-trader button; trade value breakdown; trade history profit/loss; compare items (value/demand); rule-based auto-decline/cancel (dry run first); "poison risk" index | L (trades) + B (values) | A/B; values = RAP only; auto-decline B with dry run; poison risk C | not started |
| 2 | Transactions | redesigned page: spend charts, date filter, search, CSV export, private-server subscriptions, group revenue tab | L | A | not started |
| 3 | Playtime | tracks time per game, GitHub-style yearly heatmap on game pages, Home section, friends' recent sessions (local only) | L | B | not started |
| 4 | Item pages | price floor and whether it sits on it; bundles an item comes in; asset IDs of bundle; last time you wore it; Robux after tax; balance after purchase; hover 3D/emote preview; filters by price/creator/keyword; catalog watcher + notifications; market analysis (demand/trend) | P mostly; analysis B | A for P rows; analysis B = from resale data (done: Market insights) | market panel done |
| 5 | Game pages | random-server button; server list with ping/region/health/version filters; subplaces; hidden-badge display, Badges tab, paged badges; reviews tab; live stats refresh; top songs; join-popup server region; event calendar + "going" counts; private servers old layout; paid-access Robux price on cards; tab reorder; quick edit button; developer's X posts | P / L; reviews B | A for P rows; reviews C | server browser done |
| 6 | Profiles & social | stats row (value, RAP, visits, join date); what people wear (done); friend types, pinned friends, bulk unfriend, friend-request sort/filter, unfriend notice, last-online/friendship age; queue-to-join; verified/18+ badges; banned-user profile view; level/XP; communities panel; completion tracker | P / L; levels B | A for P rows; levels C | avatar inspector + hover peek done |
| 7 | Avatar | custom 3D renderer, walk mode, particle/beam toggles, outfit rotation on a timer, equip multiple accessories, outfit save/overwrite, UGC tester page, avatar homes | P / L | B; 3D renderer is large (three.js 1.2 MB) so decide later | not started |
| 8 | Page replacements | inventory (archive, acquired dates, sort/search), favorites, messages, search results, redeem, configure private server | L | B; inventory first | not started |
| 9 | Appearance | themes + Classic look, sidebar/top-bar editor, chat widget replacement, header/avatar styling, Robux balance precision, streamer mode (blur personal data) | P | themes done; sidebar editor + streamer mode B | themes done |
| 10 | Groups/dev | group created date + visits, funds in navbar, role member mgmt, dev dashboard `/dev-panel`, Power Search (games/DevForum/docs), ShortBlox link copy | P / L | B; dev dashboard C for now | not started |
| 11 | Misc | notifications (new message, unfriend, event start), daily-reward auto-open, home quick buttons (who can join/see online), Robux page banner hide | L | B | partly (ad/upsell hiding) |

Not planned (C): RoGold account/subscription/milestone UI, weekly recap, Event Tracker, themes gallery sync, level/XP + leaderboard, reviews, value database.

## Proposed build order
1. Trade tools (row 1; already first on the handoff).
2. Transactions page + CSV (row 2).
3. Item-page extras (row 4, public API, easiest to test).
4. Friend tools (row 6).
5. Playtime (row 3).
6. Game-page extras (row 5).
7. Inventory/favorites replacement (row 8).
8. Sidebar editor + streamer mode (row 9).

## Status (2026-12-15)
- Item-page market panel placement fixed, e2e passing (`test/e2e-item.mjs`).
- Trade insights (row 1, first slice): `/trades` floating panel, RAP + Robux-after-30%-tax per inbound trade, fair/lopsided chip. Read-only.
  Proof: `node test/unit/trade.test.mjs` (pure maths, 12 asserts) and `node test/e2e-trades.mjs` (mocked API, headless).
  NOT proven: real `trades.roblox.com` response shape (UNVERIFIED: offers order, `recentAveragePrice` field) and real `/trades` page. Needs one logged-in check.
- Not yet: block-trader button, accept-confirm values, auto-decline rules, trade history P/L, item compare.
- 2026-12-15 live check (owner's logged-in Chrome, read-only GETs): `users/v1/users/authenticated` 200; `trades/v1/trades/{Inbound,Outbound,Completed,Inactive}?limit=10&sortOrder=Desc` all 200, shape `{previousPageCursor,nextPageCursor,data[]}` [RUN]. Owner's account has 0 trades, so a real trade-detail body could not be read live.
  Trade detail shape taken from RoGold's shipped schema [SRC main-1.js]: `offers[{user{id,name,displayName}, userAssets[{id,serialNumber,assetId,name,recentAveragePrice,originalPrice,assetStock,membershipType}], robux}]`, plus `id,user,created,expiration,isActive,status`. Matches `src/shared/trade.ts`. Still [SRC], not [RUN].

## Owner decisions (2026-12-15)
Priorities: all four areas (trading, spending+inventory, games+servers, friends+profiles). Wants most paid-tier RoGold features that are efficient; no app downloads. Roblox look kept for now, custom themes and a user-friendly layout editor later ("a little retro" option). Everything local; background tracking and auto-actions allowed (auto-actions: dry-run first). Targets Chrome + Brave + Firefox (Firefox must be tested). Name stays Roxtra.
Banned-user profiles (RoGold route `/banned-users/USER_ID/profile` [SRC chunk-276]): RoGold redirects a banned user's profile there and builds it from `users/v1/users/{id}` (`isBanned`), their games, stats. Roxtra plan: same redirect, plus a "mock outfit" built with the existing Avatar Inspector item grid + body colours.
Live probe [RUN], public read-only, ids 6/17/18 (old Roblox test accounts, all `isBanned`): `avatar/v1/users/{id}/avatar` 200 but 0 assets; `thumbnails/v1/users/avatar` state `Blocked`; `/outfits` 400; `/users/{id}/profile` redirects. So the banned avatar render is blocked; a mock must be assembled from asset data. INCONCLUSIVE whether a real banned player's assets are still returned: needs one real banned account with a known outfit.

Live probe [RUN] on owner's old banned account xg7a (id 83410246, `isBanned: true`, public read-only): `avatar/v1/users/83410246/avatar` 200 with 21 assets (R6; Hat, HairAccessory x2, FaceAccessory x2, NeckAccessory, WaistAccessory x4, Shirt, Pants, DynamicHead + animations); thumbnail state `Blocked`; `/outfits` 400; `games/v2/users/{id}/games` 200. => banned mock outfit = item grid from `avatar` assets (names/prices via catalog details), no rendered thumbnail. Test account for banned-profile feature: xg7a.

## RoValra decision (2026-12-15)
**Replaced on 2026-12-22: nothing may be copied from RoValra any more, and its code is gone (`docs/rewrite/CLEANROOM.md`). What follows is history.**
Owner chose: Roxtra is now GPL-3.0 and may reuse RoValra code (NotValra/RoValra, GPL-3.0, pinned shallow clone at `Roxtra-ref/RoValra`, commit 284a706). Rules: keep per-file copyright/origin notes, log each reused file in `docs/port/RESUSE-LOG.md`, never use RoValra's logo/icons/donator art, never call `apis.rovalra.com`, no wording that implies RoValra endorsement. RoGold stays clean-room (no code).

## Status 2026-12-15 (late)
Integrated build: typecheck clean; 7 unit suites pass (banned, friends, layout, market, trade, tradeRules, transactions); e2e all pass headless: trades, friends, transactions, layout, settings (now derives row count from registry), item (live roblox.com), coexist (new).
Coexistence with RoGold (`src/shared/coexist.ts`, setting `coexist.rogold`, default auto): detects RoGold via its web-accessible `pwamanifest.webmanifest`; Roxtra steps aside on server list, spending panel, friend tools (RoGold equal or better there). Layout editor is not deferred (only acts on lists the user customised). `test/e2e-coexist.mjs` loads both extensions: panel present alone, absent with RoGold (auto), back with "run"; no duplicate rx- ids. Banned-profile guard still to add when that agent finishes.
Live-verified on the owner's account: trades list endpoints; transaction-records endpoints. Not live-verified: any Roxtra UI on a logged-in page (extension not loaded in the owner's Chrome yet), trade detail body, friends endpoints, private-server subscriptions.
RoValra map: `docs/port/specs/rovalra-features.md` (about 120 features; many depend on apis.rovalra.com and cannot be reused as-is).
