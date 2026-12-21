# RoValra wave 2, lane avcr (2026-12-21)

Verified = mocked headless e2e `test/e2e-rovalra-avcr.mjs` + unit test `test/unit/rovalra-avcr.test.mjs`. Nothing was checked against a logged-in live page.
Avatar rows apply to Roblox's own editor only (not the ROXTRA Avatar Editor, `src/avatarapp` untouched).

| RoValra setting | ROXTRA id | Default | Status | Files | Verified | Check live, logged in |
|---|---|---|---|---|---|---|
| forceR6Enabled | avatar.r6NoWarn | OFF (acts on account) | done. Removing the warning means your own R6 click is the only confirmation | content/avatarPlus.ts | e2e (mock dialog) | https://www.roblox.com/my/avatar (switch to Roblox's editor): click R6. The dialog selector (`.foundation-web-dialog-overlay`, text "R6", `button.bg-action-emphasis`) comes from RoValra |
| stickyAvatarEnabled | avatar.stickyPreview | ON | done | content/avatarPlus.ts | e2e | same page: scroll the grid; the preview follows and does not overlap anything |
| avatarFiltersEnabled / searchbarEnabled | avatar.gridSearch, avatar.gridFilters | ON | partial: no "effects" filter (needs every item's file). Works on the cards Roblox has loaded; outfits are hidden while a filter is on | content/avatarPlus.ts, shared/rovalraAvcr.ts | e2e + unit | same page: search, then Filters, on several tabs |
| bodyCategoriesEnabled | none | - | skipped: needs rewriting Roblox's private React tab state and wrapping its fetch in the page world; cannot be verified logged out, too fragile to ship blind. The ROXTRA editor already knows these asset types | - | - | - |
| AnimatedImageGifPreviewEnabled | item.animPreview | ON | done (drawn on a canvas) | content/creatorHub.ts | e2e | https://create.roblox.com/store/asset/ID of any Animated Image |
| FavoriteAssetEnabled | item.storeFavorite | OFF (acts on account, two clicks) | done | content/creatorHub.ts, background/createFavorite.ts | e2e (test ids read from the live store page) | https://create.roblox.com/store/asset/35664523 |
| offSaleCreatePageEnabled | item.offSalePage | ON | partial: ROXTRA's own details card on Roblox's not-found page, instead of rewriting Roblox's responses to rebuild its page | content/creatorHub.ts | e2e (`errorPage` test id read live) | an off-sale asset's https://create.roblox.com/store/asset/ID |
| DownloadVersionHistoryEnabled | item.placeVersions (under item.versions) | ON | done | content/creatorHub.ts | e2e (row markup from RoValra) | https://create.roblox.com/dashboard/creations/experiences/UNIVERSE/places/PLACE/version-history : download one version, open it in Studio |
| webclientinfo / webClientSidebarLinkEnabled | bar.webClient | OFF | done (info text is the setting's description) | content/webClientLink.ts, content/bars.ts | e2e | https://www.roblox.com/home : link under Communities; click opens play.roblox.com |
| cloudPlayEnabled | none | - | skipped: `apis.roblox.com/stratus/connect` exists (401 logged out) but is unreleased and undocumented; RoValra itself warns it can log you out and hands your session to a cloud host | - | curl only | - |
| ageVerificationBadgeEnabled | profile.ageChecked | ON | done ("Age check" in About; the older age band row stays) | content/profileMore.ts | e2e + unit | any https://www.roblox.com/users/ID/profile, "more" |
| profilePlaytimeEnabled | profile.playtime | ON | partial: local log, own profile only; public sharing is RoValra's backend (skipped). Needs playtime.track on | content/profilePlaytime.ts | e2e | your own profile, bottom |

Merge notes: `test/unit/bytebudget.test.mjs` friends 138200 -> 138600 and transactions 80800 -> 81200 (new defaults in core.js). Home, Charts and coreidle are within 100 bytes of their limits. Shared files touched: build.mjs, settings.ts, labels.ts, settingsDefaults.ts (generated), background.ts, bars.ts, createStore.ts, pages/avatar.ts, pages/profile.ts, profileMore.ts.
