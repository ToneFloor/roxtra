# Trades, inventory and money (`trades-money`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec. Paths without a folder are under `src/content/` or `src/shared/` of the old code.

How to read the proof marks:
- **[ran]**: reproduced here by running the old shared module.
- **[read]**: confirmed by reading the code, not run.
- **[guess]**: not confirmed. Say so before building on it.

Nothing here was checked on live, signed-in Roblox. No browser test was run (Cloud limit).

## 0. Challenges to the brief

1. **`homePlus` is not ours.** It is the Home page (games you develop, friends order, pinned row, width), grouped here by the word "plus". Move `content/homePlus.ts` and `shared/homePlus.ts` to `home-friends`. Until the lead decides, it is specced here so nothing is lost.
2. **`completion` is a profile feature.** It shares no code or data with money. It can stay here or move to the profile area; it is a self-contained chunk either way.
3. **Two tests cover other areas too.** `e2e-itemvalue` also tests the UGC tester. `e2e-revenueload` tests the community Configure page.
4. **Two unit tests are missing from our list.** `values.test.mjs` and `market.test.mjs` cover `values.ts` and `market.ts`, which are ours. Add them to our list.
5. **The simpler build for trades:** one trades feature, not two. The old code has two layers on `/trades` that read the same trades, do the same sums and can disagree. Merging them is both the biggest saving and the fix for several bugs below.
6. **"Loses nothing" and "correct" conflict in two places.** The risk score and some trade results are wrong today. The rewrite will show different numbers. That is intended, and listed in section 4.

## 1. Features

48 features. Every id and default below stays exactly as is. The defaults were compared with the settings module by script: 41 checked, no difference.

### `/trades`

1. Trade insights panel (Inbound, Outbound, Completed). `trades.insights` = true.
2. Verdict per trade with a fair band. `trades.fairBand` = 5 (1 to 25).
3. Verdict on Rolimons Value or RAP. `trades.valueBasis` = `value`.
4. Rolimons values, demand, trend and flags. `trades.rolimons` = true.
5. Search, verdict filter, risk filter. `trades.filter` = true.
6. Risk score per trade, scored on demand. `trades.risk` = true.
7. Coloured pills on rows. `trades.pills` = true.
8. Completed dates, found on demand and remembered. `trades.completedDate` = true.
9. Recent items (gave / got), click to filter. `trades.recentItems` = true.
10. Completed history: total, wins, losses, best, worst, net over time. Part of `trades.insights`.
11. Trade rules with dry run and an audit log. `trades.rules` = **false**.
12. Live batch decline (inbound) and cancel (outbound), after a confirm. `trades.live` = **false**. Account action.
13. Block a trader, with "Decline this trade too". `trades.blockUser` = **false**. Account action. The notification button belongs to the notifications area.
14. Values on Roblox's own trade view: item line, side totals, result card. `trades.native` = true.
15. W/L chip on every row of Roblox's own list. Part of `trades.native`.
16. Detail level: beginner, advanced, expert. `trades.level` = `advanced`.
17. Serials in the card (advanced and expert). `trades.showSerials` = true.
18. Count received Robux after the 30% fee. `trades.robuxAfterTax` = true.

Parents in the options page: native → rolimons → insights; valueBasis → rolimons; level → native; showSerials → level; robuxAfterTax → native; live → rules → insights.

### `/transactions`

19. Spending panel: tiles, chart, type, search, dates. `transactions.panel` = true.
20. Load more, and CSV of what is loaded. Same setting.
21. Roblox totals (day, week, month, year). Same setting.
22. Private-server subscriptions. Same setting.
23. Pending Robux estimate. Same setting.
24. Revenue analytics under the Summary table, loads on Show. `transactions.analytics` = true. The view is also used by the community Configure page.

### Every page

25. More digits on the top-bar balance. `ui.robuxPrecision` = `2` (`default`, `1`, `2`, `3`, `full`).
26. Exact balance on hover. `ui.robuxExact` = true.
27. Real-money value on hover. `money.mode` = `off` (`buy`, `premium`, `devex`), `money.currency` = `USD` (42 codes).

### Item, bundle, catalog, avatar shop

28. "With Plus" price under the price. `plus.tier` = `auto` (`10`, `20`, `off`), `plus.showFor` = `member` (`always`).
29. The same as one short line on cards. Same settings.
30. Value card on Limiteds: value, demand, trend, flags, lowest listing. `item.rolimons` = true.
31. Price chart with RAP, value and volume, 30/90/180 days. `item.insights` = true. The panel shell is the items area's; the card and chart inside it are ours.

### Inventory and favourites

32. Panel with 1-page loading, search, sort, category, Limited only. `inventory.panel` = true.
33. CSV of the matching rows. Same setting.
34. Hide items on this device (archive), per account, with "Unhide all" and Undo. `inventory.archive` = true.
35. Limiteds values: totals, best items, chips, Value sort, Count all. `inventory.values` = true.
36. Panel in place of the page. `inventory.redesign` = **false**.
37. Remove one favourite, after a confirm. `inventory.unfavorite` = **false**. Account action.

### Profile

38. Limiteds card. `profile.limiteds` = true.
39. Game completion. `completion.enabled` = true. A button beside Badges opens a window; it reads only then.

### Buy Robux page

40. Hide the bonus banner. `ui.hideRobuxBonus` = **false**. `/upgrades/robux`. CSS only.

### Home (proposed for `home-friends`)

41. Games you develop. `home.develop` = true.
42. Edit in Studio on your games. `home.quickEdit` = true.
43. Friends order. `home.friendsOrder` = `""`.
44. Pinned friends row. `home.pinnedRow` = **false**.
45. Wheel scroll on the friends row. `home.friendsWheel` = **false**.
46. Hide the Home title. `home.hideTitle` = **false**.
47. Home width. `home.width` = `""`.

### No page of its own

48. One Rolimons table for the whole extension, in the background worker. Also serves the profile pill (`profile.rolimons`, profile area) and MCP.

`buy.plusPrice` and `buy.balanceAfter` (both true) belong to catalog-buying and call our Plus maths.

### Compared with FEATURES.md

- In code, not in FEATURES.md: which Plus tier is assumed, and that offers over R$ 1,000,000 get no Plus line. The fair band is named, its 1 to 25 range is not.
- Listed under another heading: hide bonus banner (Look), `homePlus` (Home), completion and Limiteds card (Profiles).
- In FEATURES.md, missing in code: nothing found.

### Compared with docs/rovalra-parity.md

"Done" rows for this area all have code. RoValra has these and ROXTRA does not. **None is planned for phase 2 unless the owner asks.**

- Trade protection: warn before sending a losing trade. Most useful gap.
- Send Trade button on profiles. Small, no write.
- Trade proof image. Trade preview on hover. Quick actions per row.
- Pick the bonus item on Buy Robux. Send Robux. Private-server Plus tooltip.
- Reduce Plus ads: only the sidebar link is covered. Styling for the money tip.

## 2. Data

### Storage: keys and shapes do not change

`chrome.storage.local`

- `roxtra.tradeRules@<uid>`: `{ rules, audit, evaluated }`. Audit 200 at most, newest first. Evaluated 1,000 ids at most.
  - `rules`: `minGainPct, maxLossPct, minRap, blockedUserIds, protectedAssetIds, maxRobuxDemanded, maxLossRobux, lossMode, whitelistIds, whitelistNames, skipProjected, autoDeclineInbound, autoCancelOutbound`.
- `roxtra.tradeDates@<uid>`: `{ [tradeId]: { completed, direction? } }`, 1,000 at most.
- `rx.us.mig.*`: markers of the move from unscoped keys. Keep the move: a user may jump from an old version.
- `rx.rol.meta`: `{ etag, fetchedAt, lastAttempt, backoffUntil, failed }`.
- `rx.rol.items`: the raw Rolimons table. `rx.rol.players`: `{ [id]: { at, p } }`, 30 at most.
- `roxtra.inventory.archive`: `{ [uid]: assetId[] }`, 5,000 per account.
- `roxtra.completion.<uid>`: `{ t, uid, badges, games }`. `roxtra.completion.index`: last 10 scans, 7 days.
- `roxtra.friends.pins@<uid>`: read by `homePlus`, owned by friends.

`chrome.storage.session` or the tab's `sessionStorage` (rebuildable caches, but keep the names)

- `rx.tn.d.<uid>`: short trade details, 300 at most.
- `rx.lim.<uid>`: limiteds, 10 minutes, 5 users.
- `roxtra.navbal.<uid>`: `{ n, t }`, 60 seconds.
- `rx.plus.flag`: `{ uid, v }`.

### Messages to the worker

- `rx-rolimons` `{ ids }` (400 at most) → `{ ok, rows, fetchedAt, stale }` or `{ ok: false }`.
- `rx-rolimons-player` `{ id }` → `{ ok, player }`. Limited per sender tab.

### Endpoints

Trades
- `trades/v1/trades/{Inbound|Outbound|Completed|Inactive}?limit=25&sortOrder=Desc`. Users can come back without names; look them up with `POST users/v1/users`, 100 ids a call.
- `trades/v1/trades/{id}`: one call per trade. 429 is common.
- `POST trades/v1/trades/{id}/decline`: also cancels an outbound trade.
- `trades/v1/trades/Outbound/count` answers 400. Do not use.
- `privatemessages` inbox: 20 a page, old code reads up to 50 pages. `economy/v2` TradeRobux records: up to 10 pages of 100.
- `user-blocking-api`: check, then block.

Items and inventory
- `economy/v1/assets/{id}/resale-data`: **frozen since 2025-01-31.** Use `marketplace-sales/v1/item/{collectibleItemId}/resale-data`. The id comes from catalog details.
- `marketplace-sales/v1/item/{collectibleItemId}/resellers?limit=100`.
- `POST catalog/v1/catalog/items/details`: 120 items, needs a CSRF token. Off-sale items come back with price 0.
- `inventory/v2/users/{id}/inventory/{type}`, `inventory/v1/users/{id}/assets/collectibles`: 100 a page.
- `can-view-inventory`: about one call a minute. A private inventory can still list its limiteds.
- Favourites: list, and `DELETE` one. 409 means already gone.
- `badges/v1`: 100 a page; caps 15,000 owned badges and 10 pages per game; award dates 100 ids a call.

Money
- `transaction-records/v1` transactions: **without `sortOrder=Desc` it returns oldest first.** Purchases are zero or negative. Amounts carry a currency type.
- `transaction-totals` (Day, Week, Month, Year) and `transaction-types`.
- `games/v1/private-servers/my-private-servers`: tab 0 holds your own (12 of 12 rows), tab 1 other people's (none of 25), seen 2026-12-24.
- `economy/v1/users/{id}/currency`: balance.
- `developer-exchange/v1/info`: 401 when signed out. Rate accepted only between 0.001 and 0.02.
- `user-profile-api` get-profiles: `hasRobloxSubscription`. It does not say which tier.

Rolimons
- `items/v2/itemdetails`: about 185 KB, rows of 11 cells, -1 means "not valued". One request per 10 minutes at most, with an ETag. 30 minutes off after a 429 or 403. No cookies sent.
- Player endpoint: 10 minutes cached, misses too.
- Rolimons' terms are an open question. The owner approved this use on 2026-12-15. No new use is added here.

Quirk for every host: `Retry-After` is often unreadable from the page. The old request layer then invents 30 seconds (`api.ts:90`).

## 3. Rules and edge cases

"unit" is `test/unit/<name>.test.mjs`, "e2e" is `test/e2e-<name>.mjs`. All 14 unit files of the area, plus `values` and `market`, passed here on the old code. The e2e names come from reading check titles, not from running them.

### Trade maths

- Received Robux counts at `floor(robux * 70 / 100)`. Robux I give counts in full. Unit `trade`; e2e `trades`.
- My side is found by user id, never by order. No match means no verdict. Unit `trade`.
- An item with no price makes the result "unknown", not zero. Unit `trade`, `rolimons`.
- A trade where I give nothing is a win. Two empty sides are fair. Unit `trade`.
- Price order: Rolimons Value, then Rolimons default value, then Roblox RAP, then unknown. Unit `rolimons`.
- -1 from Rolimons is "not valued", never a number. Unit `rolimons`.
- Unknown trades are counted in the history but not summed. Unit `tradenative`, `trade`.
- Robux read from the page: separators allowed, "1.2K" is not a number. Unit `tradenative`. What the caller does with "not a number" is **untested, and wrong** (problem 2).

### Risk

- Too little history is "unknown", not "safe", for one item. Unit `trade`.
- Whole trade is weighted by RAP; only received items count; low serials given away add up to 0.3. Unit `trade`.
- Projected received items raise the risk. Unit `rolimons`; e2e `trades`.
- Sales data that stopped years ago: **untested, and wrong** (problem 1).

### Rules and declining

- No rules, or a side not found: never flags. Unit `tradeRules`.
- The loss limit is inclusive: exactly -10% with limit 10 is kept. The Robux limit fires at the exact amount. Unit `tradeRules`.
- Either / both, whitelist by id or lower-case name, directions, judged once. Unit `tradeRules`.
- "Leave projected alone" skips only the loss rule. Unit `tradeRules`; e2e `trades` (G).
- "Leave projected alone" while Rolimons is not loaded: **untested, and unsafe** (problem 3).
- Only open trades in Inbound and Outbound are judged. **Untested** for a closed status.
- Dry run sends nothing. e2e `trades`.
- Live needs a click on Decline, then a click on the confirm that lists each trade. e2e `trades`.
- A click made by a script does nothing (decline, block, clear log). e2e `trades`.
- The list is frozen as confirmed; new rules or a refresh do not change it. **Untested.**
- The signed-in account is read fresh before every decline, and after a block. e2e `trades`.
- One at a time, 300 ms apart, two retries on 429, then the rest is left untouched. e2e `trades` (one retry only).
- Closing the panel stops the batch after the current one. e2e `trades` (H).
- Block: checks first, does not repeat a block, "decline too" is ticked. e2e `trades`.
- No accept or send call exists in this area. e2e `trades` ("no accept calls ever").
- Data of another account is never read or changed. e2e `trades`.

### Completed dates

- Matched by the system message's partner name near the trade time, then by TradeRobux record. Unit `trade`; e2e `trades`.
- Two matches: the oldest wins. Unit `trade`.
- A 429 while looking: **untested, and wrong** (problem 8).

### Roblox's own trade view

- No class names are relied on; tabs, sides and rows are found by text and links. Written from screenshots. e2e `trades-native` uses a stand-in page.
- One 429 is waited out and retried once. e2e `trades-native`.
- Every visible row gets its chip; each trade is read once. e2e `trades-native`.
- Two trades with one partner stay apart. Unit `tradenative`. Names inside other names: **untested, and wrong** (problem 9).

### Money

- Exact balance is used only if it fits Roblox's rounded text. Unit `navbal`; e2e `navbal`.
- Streamer mode hides our balance. e2e `navbal`. The hover tip in streamer mode: **untested**.
- Plus price is rounded down; over R$ 1,000,000 gets none; no second discount if Roblox already applied it; only Plus campaigns count. Unit `plus`; e2e `plus`. Roblox's real rounding is unverified.
- Reseller prices get no Plus line. Unit and e2e `plus`, in English only.
- DevEx rate refused: a default rate is used and the tip says so. Asked once per tab. e2e `robuxconv`.
- CSV cells that start like a formula are made safe. Unit `transactions`; e2e `transactions`.
- Pending estimate: hold learnt from history, a range under 2 hours counts as exact, payout 3 to 10 days, 650 ms between calls, back-off 35 s × 1.6, 8 retries. Unit `unpending`; e2e `pending`.
- Pending ignores negative amounts and non-Robux. Unit `unpending`.
- Revenue stops reading once the range is covered, 30 pages at most, Stop works, nothing shows as 0 before data. e2e `revenueload`; unit `revenue`.

### Inventory and profile

- Off-sale shows "Off sale", not "Free". e2e `inventory`.
- "Acquired" uses the `updated` date, so a traded limited is new. Unit and e2e `inventory`.
- Private inventory with public limiteds: banner plus limiteds. e2e `inventory`.
- Unfavourite: one item, on my own favourites, after a confirm. Unit and e2e `inventory`.
- Limiteds card reads nothing until scrolled to, and goes away if private. e2e `limiteds`.
- Completion: Load, Stop, saved 7 days, unobtainable badges left out. Unit and e2e `completion`.

### Rolimons worker

- One request per 10 minutes, shared, ETag, survives a worker restart, 30 minutes off on 429/403, bad tables never stored. Unit `rolimons-bg`.

## 4. Known problems in the old code

### Wrong answers and lost data

1. **The risk score reads data that stopped on 2025-01-31.** `trades.ts:332` calls `getResaleData`; `api.ts:260` says that source is frozen and offers `getResaleHistory`. **[ran]** With history ending on that date, an item scores "No Risk" with "No sales in the last 30 days", and the trade scores 0.1, "Low Risk". The same prices with current dates score 0.35, "High Risk". The effect: risky trades look safe. The e2e stub sends fresh dates (`e2e-trades.mjs:39`), so the test passes.
2. **Offered Robux can be read as 0.** `tradesNative.ts:137-145` returns 0 when the amount cannot be read. **[ran]** "1.2K" cannot be read. The card then shows a win or loss that ignores the Robux. Whether Roblox shortens amounts on that page is **[guess]**.
3. **Rules can flag trades the user told them to leave alone.** Until Rolimons answers, `trades.ts:112` falls back to RAP with no warning.
   - **[ran]** A trade that wins on Value is flagged for decline on RAP.
   - **[ran]** With "leave projected alone" on, the trade is still flagged; only a note is added (`tradeRules.ts:187-194`).
   - **[read]** The live confirm lists reasons but not notes (`trades.ts:492`), so the user is not told.
   - A click is still needed, so this misleads; it does not act alone.
4. **Saving can wipe trade rules.** **[read]** If the read fails, `trades.ts:253` carries on with empty rules, and the next save (`:259`, `:295`) writes them. With two tabs open, the older tab's routine save puts back its old rules and log.
5. **Saving can wipe the archive.** **[read]** `inventoryPanel.ts:312` turns a failed read into an empty list; the next hide (`:274-278`) saves it. Two tabs overwrite each other too. Clear archive (`:172-176`) accepts script clicks.
6. **The log of real declines is saved only at the end.** **[read]** `trades.ts:523`. Closing the tab in the middle loses the record of declines that happened.
7. **"Count all" can call a partial total complete.** **[read]** `inventoryPanel.ts:166-168` ignores the reader's own "incomplete" flag, for example at the 1,000 cap or after an error. `limitedsUi.ts:80,108` keeps that partial answer until the page is reloaded.
8. **A rate limit is reported as "not found".** **[read]** `trades.ts:215` drops the error while finding completed dates. The search also keeps running after Close.
9. **The chip can land on the wrong row.** `tradeNative.ts:93` looks for the name anywhere in the row. **[ran]** The trade of "bob" lands on the row of "Bobby", and "ted" lands on any row with "Completed". Similar: `tradesNative.ts:232` takes the first trade with the same items, so serials can be another trade's **[read]**.
10. **The top-bar balance goes stale.** **[read]** `navbal.ts:55` does nothing while Roblox's rounded text is the same. **[ran]** 1.2M and 1.9M both fit "1M+". On a long-open page the old "exact" number stays after spending.
11. **Chip and card can disagree.** **[read]** The card uses only Rolimons' RAP (`tradesNative.ts:185`); the chip also uses Roblox's (`:465`). For an item Rolimons does not list, the chip gives a result and the card says unknown. "After the fee" off changes this layer but not Trade insights.
12. **Values can go missing until reload.** **[read]** `tradesNative.ts:92-98` marks ids as asked before the answer; one failed answer is never retried.
13. **A partial badge scan is saved as complete for 7 days.** **[read]** `completion.ts:151-154`.
14. **Plus price on resale items in other languages.** `plus.ts:146-147` knows English words only. **[ran]** German, Spanish and French texts are not seen as resale. The effect is a discount that does not exist.
15. **Mixed currencies are added up.** `transactions.ts:107-115`. **[ran]** 350 USD plus 100,000 Robux gives 100,350. Whether Roblox mixes them in one list is **[guess]**.
16. **Trade insights shows blank names** for users without one, and never finds their dates. The native layer does look them up. **[read]**
17. **The history chart uses the sent date**, not the completed date. **[read]**
18. **Back-off is always 8 seconds** for declines, because of the invented 30 seconds. **[ran]** Without it: 0.6, 1.2, 2.4. Slower, not unsafe.
19. **Confirm buttons check only that the click is real**, not that the button is visible and on top. **[read]** `trades.ts:500`. A page script could move it under the pointer.

### Slow paths and duplicate work

- `/trades` loads two bundles by default: 73,459 + 35,115 = **108,574 bytes**, before core.
- `/transactions` loads 41,175 + 41,903 = **83,078 bytes**. `transactions.ts:250` fetches the revenue part even when `transactions.analytics` is off.
- `revenueUi.ts:54` adds a click listener on the whole window for good, with two timers per click.
- Every loaded page of trades redraws every row of every tab (`trades.ts:372-381`), and each row redraw recounts the list (`:319`).
- `tradesNative.ts:586,607`: polls up to 40 × 500 ms for the tabs, then rescans the app 250 ms after any change.
- `navbal.ts:102`: a 2-second timer for the life of the page.
- `plus.ts:104-111`: scans all cards on scroll and click; listeners are never removed.
- The inventory panel rebuilds up to 300 cards per key press.
- `revenueView.ts:242` redraws everything each second of a wait; `:276` sorts all rows for each page.
- The Rolimons worker makes callers wait for a refresh when a stored table is ready (`rolimons.ts:89`).
- No file of ours stops work in a hidden tab.
- Done twice or more: trade sums (`trade.ts:53`, `tradeNative.ts:17-29`), trade reads, CSV download, Robux text, and five number shorteners. **[ran]** Three of them print 1,239 as "1.23K", "1.24K" and "1,239".

## 5. The new design

### Files, in `src/features/trades-money/`

- `money/`: `fee.ts`, `format.ts` (one full form, one short form), `sum.ts` (one side sum, one verdict), `plus.ts`, `fiat.ts`, `csv.ts`.
- `rolimons/`: `table.ts` (parse, labels), `worker.ts`, `client.ts`.
- `trades/`: `entry.ts`, `store.ts`, `native.ts`, `insights.ts`, `risk.ts`, `dates.ts`, `history.ts`, `rules.ts`, `rulesView.ts`, `act.ts`.
- `transactions/`: `entry.ts`, `records.ts`, `spending.ts`, `revenue.ts`, `pending.ts`, `chart.ts`.
- `inventory/`: `entry.ts`, `panel.ts`, `limiteds.ts`, `archive.ts`, `profileCard.ts`.
- `item/`: `valueCard.ts`, `plusPrice.ts`.
- `page/`: `balance.ts`, `moneyTip.ts`, `bonusBanner.css`.
- `completion/`: `scan.ts`, `view.ts`.
- `public.ts`: the only file other areas may import. Typed, small, runs nothing on import; the heavy parts load on demand.

Rules that shape it:
- **One money core.** Any amount that cannot be read makes the result "unknown". No caller can turn that into 0.
- **One trade store.** Trades insights and Roblox's own view read the same list, details, names and verdicts. They cannot disagree.
- **`act.ts` is the only file that can decline, cancel or block.** It is small, loads only when one of those settings is on, and has no accept or send.

### What loads when

- `/trades`: entry and native values. Insights on its button. Risk, dates, history and rules each on first use.
- `/transactions`: a small entry that adds the button and the section head. Spending, revenue, pending and chart on click.
- Inventory and favourites: entry only; the panel on click, or at once in page mode.
- Profile: the Limiteds card near the screen; completion when its window opens.
- Item: value card near the screen. Plus line only if the tier is not off and it applies to this user.
- Every page: the balance code only if Roblox shortened the number; the money tip on first hover.
- A setting that is off: nothing is fetched, not even the entry.

### At least twice as light

| Page | 0.8.0, bytes at start | Target |
|---|---|---|
| `/trades` | 108,574 | 45,000 or less |
| `/transactions` | 83,078 | 10,000 or less |
| Inventory, on open | 54,761 | 27,000 or less |
| Item value card | 23,240 | 11,500 or less |
| Top-bar balance | 15,175 | 5,000 or less |

These targets are **[guess]** until built; the build must measure them. Core and ui are counted by their owners.

Main-thread savings:
- Rows are keyed; new data redraws only rows whose verdict changed.
- Only visible rows and cards exist in the page.
- The shared page observer replaces the polls and rescans.
- The balance refreshes on tab focus, after a purchase event, and when Roblox changes its text. No timer.
- Rolimons: the table is read and checked in the worker, with a time limit and a size limit (plan decision 8). A stored table is served at once, then refreshed behind it. Same 10-minute and 30-minute limits.

### Fixes that change behaviour

Each fixes a bug from section 4 (plan decision 6). Problem 17, the chart's date, is noted and left as it is.

- Risk uses current sales. The item id it needs is in the catalog details the old code already reads, so no extra call type is needed. Sales older than 30 days mean "Not enough sales data", never "Low Risk".
- Live rules wait until the chosen basis is loaded. If Rolimons is down, live decline is off and says why. Notes show in the confirm.
- Before each decline: fresh account check, then a fresh read of the trade. If it is no longer open, or its items or Robux changed, it is skipped and logged.
- Rules, log and judged ids each update from the stored copy, never from memory. A failed read blocks saving and says so. The storage shape stays the same.
- Each decline is logged before the next one starts.
- Partial totals always say "at least" and how many items were read.
- Resale is known from Roblox's item data, not from words on the page. No data: no Plus line.
- Totals in Transactions count Robux only; other currencies are shown apart.
- Rows match on the full name. If two trades fit one row, no chip is shown until the row is opened.

### Look and motion

All motion comes from `src/ui/motion`: transform and opacity, 120 to 320 ms, interruptible, off with reduced motion. Colours are theme tokens: one accent, green for gain, red for loss, always with a sign or a word too.

- **Trade item line:** one line in Roblox's card: value, then one chip. The rest is in the tooltip. Space is reserved; it fades in.
- **Trade result card:** under both sides. The result is large, the two totals are small, with a give/get bar. The number rolls and the bar slides when another trade is picked. Item table only in expert.
- **W/L chip:** fixed width at the row's end. Fades in once; never moves the row.
- **Trade insights:** a side panel that slides in. Tabs: Inbound, Outbound, Completed, Rules. One search field; filters behind one button. A row opens in place. Removed rows collapse and the rest move up.
- **Rules tab:** a dry-run or live label at the top, then the form, then the log. Filled button: Save.
- **Decline confirm:** a dialog that lists every trade with its result, reasons and notes. Focus starts on Cancel. A counter rolls while it runs, and Stop is always there. The confirm works only once it is visible, and from then on.
- **Spending:** two tiles (spent, earned) for the chosen type, chart, list. Totals, private servers and pending are tabs. Bars grow from the base when the range changes.
- **Revenue:** one headline number with the change from the period before, chart, then tabs for categories and best sellers. A wait updates one line, not the view.
- **Pending estimate:** one range in large type; "How this is worked out" behind "?".
- **Inventory panel:** grid with search and sort on top. Skeleton to cards by fade. Sorting moves the cards. Hiding an item shrinks it.
- **Limiteds card:** three numbers, five items. Hidden without a jump if private.
- **Item value card:** value first; demand and trend as words with a small meter; the chart below with a 30/90/180 switch that redraws in place.
- **Plus line:** small text under the price. **Money tip:** a tooltip, also on keyboard focus.
- **Top-bar balance:** Roblox's own text style; digits roll on change. Hidden in streamer mode, and so is the tip.
- **Completion:** in a window that reads at once and stops when closed: a progress bar with Stop, then a list with thin bars. A stopped or broken scan says "partial" and is not saved as complete.

## 6. Needs

### From core

- Request layer: dedupe, batches (users 100, catalog details 120, thumbnails), cache per account, pause in hidden tabs, cancel on close.
- `retryAfter` as a number **or unknown**. Never invented.
- Cancel on leaving a view must also stop retries and countdowns (plan decision 9). A decline already sent is not cancelled; the rest of the batch is.
- Writes tied to an account: the call fails if the signed-in user is not the expected one.
- A fresh "who is signed in" that skips every cache.
- One guard for account clicks: real click, button visible, on top, at rest.
- Per-account storage with the locked "read, change, write" helper (plan decision 2), and an error when the read failed. It must also fit objects, not only lists: rules, log and judged ids share one key.
- A lazy loader tied to settings and page address; the shared page observer; near-screen loading.
- Worker messages with sender checks and a rate limit. Streamer-mode state. An event after a purchase.
- One call for catalog details that other areas share (Plus, risk, resale, prices).

### From ui

- Side panel and dialog; a confirm dialog built on the click guard.
- Tabs, segmented switch, search field, select, checkbox, button, chip, tooltip, toast.
- A list and a grid that render only what is visible, with animated add, remove and reorder.
- Rolling number, skeleton, progress bar, two-part bar, meter.
- One chart: line, bars, axis, hover readout, keyboard steps.
- Empty state with artwork (`empty-trades.svg` moves there or stays with us).

### What others use from us, through `public.ts`

- Plus maths: game store, buying, copy outfit. Rolimons client: profile, MCP. After-fee maths: item page.
- CSV safety and day keys: community and creator pages. **Suggest moving both to core.**
- Revenue view: community Configure page. Currency conversion and DevEx rate: settings and creator pages.
- Value card: item page mounts it.
- MCP can accept, send, counter and decline trades with its own code. It is not ours and is not guarded by our confirm. It should use the same fee and side maths.

## 7. Test plan

### Old browser scripts, for the owner's PC

Run each with `RX_OUT=dist node test/<name>.mjs`:
`e2e-trades`, `e2e-trades-native`, `e2e-transactions`, `e2e-pending`, `e2e-revenueload`, `e2e-inventory`, `e2e-limiteds`, `e2e-itemvalue`, `e2e-navbal`, `e2e-plus`, `e2e-robuxconv`, `e2e-completion`.

`e2e-inventory` and `e2e-robuxconv` have "live" parts that open real Roblox pages, signed out.

Changes already known:
- `e2e-trades`: the sales-history stub (`:82`) must also answer the current endpoint. A changed stub, not a weaker check.
- `e2e-trades`: one more trade read before each decline. Checks on declines sent stay the same.
- Selectors where the panel changes.

### Unit tests to add, in `test/trades-money/`

Each names the break it must catch.

Money
- Frozen sales data is never "Low Risk" or "No Risk".
- An unreadable Robux amount gives "unknown" on card, chip and insights.
- Card, chip and insights give one result for the same trade, with and without a Rolimons row.
- The fee: 0, 1, 3, 10, and a large amount, received and given.
- One short number form: 999, 1,239, 99,999, 999,950, a negative.
- Resale in another language gets no Plus price.
- Transactions in two currencies are not added.
- A partial read is never shown as a full total.

Account actions
- No live decline while the chosen basis is missing, or while projected items cannot be checked.
- Trade changed or closed after the confirm: skipped, not declined.
- Account changed in the middle of a batch: nothing more is sent.
- A 429 without a readable wait: two retries, then stop.
- A script click, a hidden button and a covered button each do nothing.
- No code in this area contains an accept or send address.

Data loss
- A failed read of rules or archive blocks the save.
- Two tabs: a log write keeps the other tab's new rules; two hides both stay.
- A batch stopped after one decline has one log row.
- Data of 0.8.0 loads and saves back unchanged: rules, dates, archive, completion.
- The move from unscoped keys runs once and never into another account.

Pages
- "bob" and "Bobby", and "ted" next to "Completed", match the right rows.
- Two trades with the same items do not swap serials.
- The balance is read again after a purchase with the same rounded text.

Old unit files are rewritten against the new modules with the same cases: all 14 listed below, plus `values` and `market`.

### Needs a look on real, signed-in Roblox

- The trade page: headings, item links, whether Robux is shortened, chips in rows.
- The top bar, the Transactions page, the two private-server tabs, Plus rounding.

## 8. Every file on our list

### Source

| Old file | Fate |
|---|---|
| `src/assets/empty-trades.svg` | used, empty state |
| `src/background/rolimons.ts` | rewritten, `rolimons/worker.ts` |
| `src/shared/rolimons.ts` | rewritten, `rolimons/table.ts` |
| `src/shared/rolimonsClient.ts` | rewritten, `rolimons/client.ts` |
| `src/content/trades.ts` | split over `trades/` |
| `src/content/tradesNative.ts` | rewritten, `trades/native.ts` on the shared store |
| `src/shared/trade.ts` | merged into `money/sum.ts`, `trades/history.ts` |
| `src/shared/tradeNative.ts` | merged: sums into `money/sum.ts`, page reading into `trades/native.ts` |
| `src/shared/tradeRisk.ts` | rewritten, `trades/risk.ts` |
| `src/shared/tradeDates.ts` | rewritten, `trades/dates.ts` |
| `src/shared/tradeRules.ts` | rewritten, `trades/rules.ts` and `trades/act.ts` |
| `src/content/transactions.ts` | split, `transactions/entry.ts` and `spending.ts` |
| `src/shared/transactions.ts` | split, `transactions/records.ts` and `money/csv.ts` |
| `src/content/revenueUi.ts` | merged into `transactions/revenue.ts` |
| `src/shared/revenueView.ts` | merged into `transactions/revenue.ts` |
| `src/shared/revenue.ts` | rewritten, `transactions/revenue.ts` maths |
| `src/content/unpendingUi.ts` | merged into `transactions/pending.ts` |
| `src/shared/unpending.ts` | rewritten, `transactions/pending.ts` |
| `src/content/inventory.ts` | rewritten, `inventory/entry.ts` |
| `src/content/inventoryPanel.ts` | split, `inventory/panel.ts` and `archive.ts` |
| `src/shared/inventory.ts` | rewritten, `inventory/panel.ts` and `archive.ts` |
| `src/content/limitedsUi.ts` | split, `inventory/limiteds.ts` and `profileCard.ts` |
| `src/shared/values.ts` | merged into `money/format.ts` and `inventory/limiteds.ts` |
| `src/content/itemValue.ts` | rewritten, `item/valueCard.ts` |
| `src/shared/itemValue.ts` | merged into `item/valueCard.ts`; its shortener dropped as a duplicate |
| `src/shared/market.ts` | merged into `item/valueCard.ts` and `trades/risk.ts` |
| `src/content/plus.ts` | rewritten, `item/plusPrice.ts` |
| `src/shared/plus.ts` | rewritten, `money/plus.ts` |
| `src/content/navbal.ts` | rewritten, `page/balance.ts` |
| `src/shared/navbal.ts` | merged into `page/balance.ts` |
| `src/content/robuxconv.ts` | rewritten, `page/moneyTip.ts` |
| `src/shared/robuxconv.ts` | rewritten, `money/fiat.ts` |
| `src/content/css/robuxbonus.css` | used, `page/bonusBanner.css` |
| `src/content/completion.ts` | rewritten, `completion/view.ts` |
| `src/shared/completion.ts` | rewritten, `completion/scan.ts` |
| `src/content/homePlus.ts` | hand to `home-friends`; built here if refused |
| `src/shared/homePlus.ts` | hand to `home-friends`; built here if refused |

### Tests

- Kept as the yardstick: `test/e2e-completion.mjs`, `test/e2e-inventory.mjs`, `test/e2e-itemvalue.mjs`, `test/e2e-limiteds.mjs`, `test/e2e-navbal.mjs`, `test/e2e-pending.mjs`, `test/e2e-plus.mjs`, `test/e2e-revenueload.mjs`, `test/e2e-robuxconv.mjs`, `test/e2e-trades-native.mjs`, `test/e2e-trades.mjs`, `test/e2e-transactions.mjs`.
- Cases carried over: `test/unit/completion.test.mjs`, `test/unit/inventory.test.mjs`, `test/unit/itemvalue.test.mjs`, `test/unit/navbal.test.mjs`, `test/unit/plus.test.mjs`, `test/unit/revenue.test.mjs`, `test/unit/robuxconv.test.mjs`, `test/unit/rolimons-bg.test.mjs`, `test/unit/rolimons.test.mjs`, `test/unit/trade.test.mjs`, `test/unit/tradeRules.test.mjs`, `test/unit/tradenative.test.mjs`, `test/unit/transactions.test.mjs`, `test/unit/unpending.test.mjs`.
- No test on our list covers `homePlus`. `e2e-homelayout`, `e2e-bars` and unit `bars` mention it; they belong to other areas.

Nothing is dropped except duplicates.

## 9. Open questions

1. Does `homePlus` move to `home-friends`? Suggested: yes.
2. Does Roblox shorten Robux amounts on the trade page? It decides how often problem 2 happened. The fix is the same.
3. Is the Plus price rounded down by Roblox? If it rounds up, our line promises R$ 1 too little.
4. Are the byte targets reachable once core and ui are counted? Unknown until both exist.

## 10. Status (phase 2)

**Built: 41 of 41.** Section 1 has 48 lines. Lines 41 to 47 (Home) moved to `home-friends` by plan decision 17. Nothing has been seen in a browser yet.

The lead's three requests are in: the bonus-banner switch, the price chart and value card through `public.ts` (`loadChart`, `valueCard`), and declines through the kit's `confirm`. No code here sends, accepts or counters a trade.

### Differs from the plan above

- One public file, `public.ts`. The files in sections 5 and 8 are the plan; some names differ in the code.
- Balance and amount tips are one feature (`page/top`). Limiteds is `page/end`; Game completion is `page/completion`, a button beside Roblox's Badges heading, and its window loads on the press. This keeps each page inside its budget.
- The Plus line needs the item's details. Without them it shows no line.
- A partial game scan is shown, but never saved as complete.
- "Unhide all" clears the hidden items of this inventory only, with Undo. Other accounts keep theirs.
- Best items sit in a sideways shelf: 24 on the profile, 12 in the panel.

- Spending, Trade insights and Browse inventory wait 1.2 s for Roblox's title. Without one the button floats at the bottom right (`dock`), as in 0.8.0. A title that comes later still gets it.

### Old checks that changed, on purpose

- `trade`: a trade with only unscorable items says "Not enough sales data", not "Low Risk".
- `itemvalue`: 999,949 and 999,999 print "999K", not "1M". The minus sign is "-".
- `inventory`: a full archive refuses the new item. It used to drop the oldest one.
- `rolimons-worker`: a stored table is answered at once and refreshed behind it.

### Old e2e checks that changed, and why

No check was dropped. Each script is cut into parts: one that stops is a FAIL and the next still runs. All close the settings tab that opens on install, because a covered tab draws one frame a second. Fewer hits for `check(` in a file are old calls that ticked a box. Everywhere: new selectors, new wording, stubs that have Roblox's `#content`.

- `navbal`: no longer "module not loaded". One small file holds balance and tips. It still proves no request and Roblox's own number.
- `robuxconv`: the tip is one line. The kit's tip may be pointed at, so the check is "inside the window, never over the price". "Hover adds only the tip" counts all that was added, without the pictures Roblox itself loads late (`img.loading`).
- `plus`: "About" instead of "~". The source of the tier is in the line's title.
- `itemvalue`: "no purple or blue" looks at the colour as it is seen, so 12% navy on white (Roblox's own line colour) counts as grey.
- `itemvalue`: item details are one shared request. The chart has three dates and its readout gives price and sales. Bad items cannot be ticked.
- `limiteds`: one sideways row with none hidden, instead of two rows. "2 copies" instead of "x2". No box at all while nothing is loaded.
- `completion`: a game opens in its own window, not in the row. An unknown total says so. Stop keeps the last full result.
- `inventory`: totals and exact amounts by tip. Unfavorite asks in the kit's confirm; "Unhide all" has Undo. Only cards near the screen are drawn, so the script walks the list. Private is a disabled category menu.
- `transactions`: one total and a line of facts instead of tiles. A server whose renewal is unknown says "Paid until".
- `pending`: a tab instead of a section. Extra: a finished estimate survives closing the window.
- `revenueload`: dollars are left out until the rate is known (was "-"). The earlier period is an exact amount.
- `trades-native`: RAP is Roblox's own number from the trade (1,000), not Rolimons' older copy (1,100). In 0.8.0 the card and the row chips used different ones (known problem 11).
- `trades-native`: the bar is drawn in proportion, shares are in the side titles. In the expert table the item's name is the Rolimons link, without a column of its own.
- `trades`:
  - The sales stub answers the endpoint that is still updated. Trade stubs have a status, as Roblox's do: a trade that is not open is never declined.
  - The user lookup is a stub: people without a display name in Roblox's list are now looked up here too, as on Roblox's own page. The checks that nothing else is asked are the same.
  - The page stub has Roblox's `user-data` tag. A decline needs it.
  - Filters are in a popover. Risk details and Block are in the opened trade. Dates, totals and log lines have new wording; percent is rounded.
  - Phase H presses Stop in the run's window: that window covers the panel, so the panel can't be closed. Trade reads take 0.3 s there.
  - Block writes "blocked", then "declined", and the log is newest first. The check has that order.
  - The contrast check paints see-through colours over what is behind them. Before, it dropped the see-through part.

### Gaps the old scripts showed, built

- `trades`: "Clear filters", the number of trades without a risk score, the score itself, the reasons as a tip on the risk badge.
- `trades`: "No Value (Rolimons RAP ...)", which price the result uses, and why the decline after a block stopped (unit test in `act.test.mjs`).
- `trades-native`: each side's share in percent.
- `robuxconv`: a tip on the Robux icon too. A refused DevEx rate is not asked again for 10 minutes.
- `plus`: "is the price shown and saves ..." when Roblox shows the lower price. Catalog cards are priced near the screen only. Display uses a copy of the tier for 10 minutes; buying asks fresh.
- `inventory`: exact RAP on each card, the RAP total with values off, and how long to wait after a rate limit.
- `pending`, `revenueload`: the finished estimate is kept; the chosen kind, the earlier amount and "Stopped." are shown.

### The outside review, 17 findings, all fixed

Tested, in `test/trades-money/review.test.mjs` and `act.test.mjs`:
- A rules form open in one tab no longer wipes what another tab saved. Only what was changed in the form is saved.
- When the move of old rules or dates fails, nothing is written.
- Limiteds kept in the tab belong to the account that looked.
- An item without any price never gives "No Risk".
- Sales with id 0 are not merged. Roblox's own minus counts for adjustments and bought Robux. Sales and payouts are always income, as in 0.8.0.
- "1 234 567" is read whole with no-break spaces, and is unknown with plain ones.
- A game scan that missed names, or got an odd answer, is not saved.
- An inbox answer without a page count is an error, not "not found".
- A block with no answer is written to the log.

Built, not tested and not seen in a browser:
- Decline, cancel and block refuse to open while streamer mode hides trades.
- The decline question always shows today's reasons and amounts.
- The exact inventory total has no tip while streamer mode hides Robux.
- A block question needs the person's name from Roblox, else it does not open.
- RAP no longer passes for Value when Rolimons fails later: the trade says "Incomplete prices".
- An unknown server price says "Price unknown". It is counted apart, and masked.
- A removed favorite does not come back from a kept page.
- A failed sales read is asked again, at most once a minute by the risk filter.

### Private parts, for streamer mode

- `robux`: own balance, own totals and amounts, own Limiteds totals.
- `trades`: the insights panel.

### Needs from core

- `content/core.js` is about 5 bytes under its 17,408 limit. So `page/top` names its pages, "other" included, instead of `"*"`. The bytes per page are the same. It does not run on create.roblox.com.
- Page rows repeat their `pages` array. Dropping it would save about 200 bytes or more per page.

### Needs from ui

- `reorder`: an element that left and comes back while it is still the same one stays `inert` and marked as leaving, so nobody can see or press it. The trade list hit this: after a search, trades that came back were dead. It now makes a new row. look noted the same for `dock`; other areas that keep their rows can fall into it.

### Size, last Cloud build, in KB (before the review fixes)

- Page start (new / limit / 0.8.0): trades 21.4 / 57.1 / 114.3. Transactions 21.3 / 41.4 / 82.8. Inventory 21.3 / 24.4 / 48.9. Item 42.7 / 73.1 / 146.2. Profile 62.2 / 65.8 / 131.7. Other 21.0 / 21.3 / 42.6.
- **Close to the limit:** other (0.3), inventory (3.1), profile (3.6), and `core.js` (5 bytes).
- **Not counted at page start:** parts loaded near the screen or on hover. On `/trades` the native layer adds about 13.9, its store 11.3 and the card 5.5, plus kit parts. Every page also loads `page/top`, 3.0.
- Shared code copied into several parts: the Rolimons table (4.6), Plus maths (3.5), trade sums (3.3), currency (3.1). A `.shared` name would load each once, at the price of one more request.

### Browser checks to run on the owner's PC

New, syntax-checked only, never run:
`node build.mjs --test`, then `RX_OUT=dist-test node test/trades-money/<name>.browser.mjs` for `trades`, `money`, `inventory`, `profile-end`, `transactions`, `value`.

Old, same way with `node test/e2e-<name>.mjs`. All 12 fit the new pages now, `node --check` only, never run: `navbal`, `robuxconv`, `plus`, `itemvalue`, `limiteds`, `completion`, `inventory`, `transactions`, `pending`, `revenueload`, `trades-native`, `trades`. `inventory`, `plus` and `robuxconv` have parts on live Roblox pages, signed out. Shared steps: `test/trades-money/steps.mjs`.

### Doubts

- Bonus-banner selectors, `#header` and `.profile-content` were never seen live in this phase.
- Whether Roblox rounds Plus prices down is undocumented.
- The new browser checks may need small fixes at their first run. So may the old scripts.
- Date boxes are typed in the order of the browser's own language (`typeDate`). A PC with another order could trip `transactions`.
- `limiteds`, `trades` and `trades-native` say "nothing unmocked was asked". A request by another area's feature on the same page would fail them.

## 11. Wave 2: the RoValra features (status)

**Built: 10 of 10.** `trades.confirm`, `trades.proof`, `trades.preview`, `trades.quick`, `plus.stats`, `plus.transferLimits`, `plus.sendRobux`, `money.style`, `bar.groupFunds`, `bar.groupFundsIds`. Checked with stand-in pages only.

### Where

- `trades/opened.shared.ts`: the open trade or the one being made. Used by the warning (`confirm.feature.ts`) and the proof (`proof.feature.ts`, `proofPicture.ts`).
- `trades/peek.ts`: the hover card. `hover.feature.ts` opens it on Roblox's rows, `insights.ts` on its own.
- `transfer/`: limits, the two sections' reads, the send flow and its window. `page/plusPage.feature.ts` draws the Plus page.
- `page/funds*`: the button in the shared top-bar group (look's `topBarButton`) and its panel.

### Next to what was there

- One verdict everywhere: the warning uses the page card's `outcome()` and its three settings (basis, fair band, Robux after the fee).
- One card at a time on a trade row: the player card on the partner's link, the trade card elsewhere. An open row in Trade insights gets none.
- `trades.quick` is only the foot of the trade card. The proof button stands in the result card, or under both sides when that card is off.
- The result chip loses its own tip while the trade card is on.

### Sending Robux

- One unclear transfer blocks every other one of that account, in any tab and after a reload. The record is the payment gate's.
- Order: settle an old one, look at account, balance and limit, ask, compare the typed amount, look again, Roblox's first step, then the one request that sends.
- Only a clear yes is "sent" and only a clear no is "not sent". A security check is refused.
- Roblox's history settles an unclear one, and only by the transfer's own id, which the record keeps. The same amount proves nothing. Neither does time: without that id it stays in the way, however old it is.
- The way out is the user's: after 15 minutes, and with a history read completely, the window offers "It was not sent". Its confirm names who, how much and when. Nothing is freed without that yes, and the yes sends nothing.
- Not known: nobody made a real transfer, so the history may use another id than Roblox's first step gives. Then it asks the user more often. It never pays twice by itself.
- A 200 with `success: false` or a list of errors is unclear, not sent. With a named reason it is a clear no. An amount over the limit per transfer, per 24 hours or per 30 days is refused before the question. Limits that can't be read don't stop it: Roblox has its own.
- After the last request it says "Nothing was sent" only on a clear no, or when the request never left the browser.
- Streamer mode hides the balance in the window, and which earlier transfer is unclear. The amounts and names in both questions stay readable, because the user must see what they agree to.

### Fixes against RoValra

- Its history request had no order and could read the oldest first. Ours asks for the newest and refuses the other order.
- An item it could not read was left out of the sum. Ours counts it as unknown, and there is no verdict.
- Received Robux count after the fee, as everywhere else in this area.

### Changes in other areas

- `catalog-buying/buy`: a page kind `transfer`, and `Gate.disproven` for a payment that never went, `Payment.transfer`, Roblox's id for a transfer.
- `communities/public.ts`: `communityApi`, so the funds use the same cached requests as the community pages.
- `ui/tooltip.ts`: a tip can hold elements, and `card` draws it as a panel.

### Private parts, for streamer mode

- The hover card, the warning: `trades`. The top-bar total, the panel's amounts, the balance in the send window: `robux`. The Plus page's numbers: `amounts`. Community names in the panel: `groups`.

### Only real Roblox can show

- The trade window's and confirm box's markup, and `tradableitems`' answer. If they differ the warning says "Can't judge" or stays away.
- That Roblox's first transfer step moves nothing, the fields of a transfer in the history, and how late the history is.
- The Plus page's box and the spot after the balance.

## 12. PR #37: demand and trend, risk on the open trade, dollars

- `trades.check`: `trades/check.ts`, rules and numbers of the PR. Drawn by `card.feature.ts`, not at the level "Beginner", as in the PR.
- `trades.risk` on the card: `sales.ts` and `risk.ts` as they were. They already read Roblox's current resale history. Only for received and sent trades, asked when the line is almost on screen, once per item. "Unknown" when nothing, or less than half of the value, can be scored; also when Roblox does not answer. Never green while the trade itself is a loss.
- `limiteds.usd`: `money/usd.ts`, on `convert` and the rates in `fiat.ts`. Always the fixed DevEx rate, so nothing is asked. The hover value (`money.mode`) uses Roblox's live rate and can differ a little. Also in the inventory's totals, because it is the same view as the profile card.
- Dollars stand by the value only, not by the RAP total. The PR had both.
- Private parts: the dollars of your own total are inside the row that `robux` hides, and its tip stays empty then. The trade card is as visible as it was.
