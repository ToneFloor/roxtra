# RoValra port, wave 2: trade lane (2026-12-21)

All verification is mocked (headless Chromium, `test/e2e-rovalra-trade.mjs`, plus `test/unit/rovalra-trade.test.mjs`). Nothing was checked
logged in on live Roblox: the selectors for Roblox's trade window, its confirm box, the /plus page and the top bar come from RoValra or
existing ROXTRA code. ROXTRA never accepts, declines or sends a trade.

Files: `src/shared/rvTrade.ts` (logic), `src/content/rvTrade.ts` (trade pages), `src/content/rvPlus.ts` (profile, game, /plus),
`src/content/rvNav.ts` (top bar, age), `src/shared/privacyPanel.ts` (moved out of `home.ts`).

| RoValra setting | ROXTRA id | default | status | files | how verified | check live (logged in) |
|---|---|---|---|---|---|---|
| confirmTradeEnabled | `trades.confirm` | on | done | rvTrade.ts | e2e: loss warning in the box, nothing sent | `https://www.roblox.com/users/<partner id>/trade`: add a losing offer, press Make Offer, read the box, cancel. Also Accept on `/trades` |
| tradeProofEnabled | `trades.proof` | on | done | rvTrade.ts | e2e: PNG downloads and was looked at (thumbnails mocked empty) | `https://www.roblox.com/trades` > Completed: hover a row (or the button under the open trade), Save proof picture; thumbnails present |
| sendTradeEnabled | `profile.sendTrade` | on | done (profiles; no extra button on the trades page) | rvPlus.ts | e2e | `https://www.roblox.com/users/<id>/profile` |
| tradePreviewEnabled | `trades.preview` | on | done | rvTrade.ts | e2e | `/trades`: hover Trade insights rows and Roblox rows. Roblox rows need `trades.native` (its W/L chip identifies the trade) |
| tradeQuickActionsEnabled | `trades.quick` | on | partial: links + copy ID in the hover card; no min-value / hide-losses filter on Roblox's list (`trades.filter` covers the panel); no decline-all by rule | rvTrade.ts | e2e: no accept/decline | `/trades`: hover a row |
| PlusPrivateServerTooltipEnabled | `plus.psTooltip` | on | done | rvPlus.ts | e2e | a game with paid private servers, as a Plus member: `https://www.roblox.com/games/<id>#!/game-instances` |
| plusStatsEnabled | `plus.stats` | on | done | rvPlus.ts | e2e | `https://www.roblox.com/plus` |
| plusTransferLimitsEnabled | `plus.transferLimits` | on | done | rvPlus.ts, shared/rvTrade.ts | unit + e2e | `https://www.roblox.com/plus`: compare with your real transfers |
| currencyTransferEnabled / sendRobuxEnabled (+ app button) | `plus.sendRobux` | **off** | done for profiles; not on the Buy Robux page or the notification; parent-consent requests are not sent | rvPlus.ts | e2e: trusted confirm only, Cancel sends nothing, two requests with the typed amount | a profile: Send Robux to your own alt with a tiny amount. Roblox may require a 2-step challenge ROXTRA does not answer (it then reports the refusal) |
| reducePlusAds (remove all) | `hide.plusAds` | off | done | css/hide.css | e2e (subscribe banner); other selectors unverified | sidebar, `/upgrades/robux`, a game's server tab |
| friendsNavbarButtonEnabled / messagesNavbarButtonEnabled | `bar.friendsButton`, `bar.messagesButton` | off | done | rvNav.ts, bars.ts | e2e | any page: top bar |
| privacyTogglesEnabled / qolTogglesEnabled | `bar.privacy` | **off** | partial: the two existing toggles; private-server and inventory privacy not added | rvNav.ts, privacyPanel.ts | e2e: confirm before write | top bar lock button |
| betaProgramsEnabled (+ previous) | `bar.betaPrograms` | **off** | done | rvNav.ts | e2e: confirm before opt-in | top bar `>_` button |
| GroupFundsEnabled (+ total, combined, ids) | `bar.groupFunds`, `bar.groupFundsIds` | off | done as its own button (Roblox's Robux number is not rewritten) | rvNav.ts | e2e | top bar, with a community you can see funds of |
| ageKidsThemeEnabled / ageKidsTextEnabled | `bar.ageTheme`, `bar.ageBadge`, `bar.ageBadgeText` | Roblox's own | done without the top-bar theme switcher and the "push navigation for long text" option | rvNav.ts | e2e: class + badge text (Roblox's theme CSS itself is not mocked) | any page: each theme, custom text, hidden |

Byte budgets raised in `test/unit/bytebudget.test.mjs` (dated comments): document_idle every page (+path check in `coreidle.ts`), home,
discover, friends, transactions (new setting defaults in `core.js`). `core.js` is within budget with about 60 bytes to spare.
