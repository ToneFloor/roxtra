# RoValra wave 2: profiles and friends (2026-12-21)

Verified for every row: `tsc` (both projects), build (`RX_OUT=dist-prof`), unit tests, and the mocked headless `test/e2e-rovalra-prof.mjs`.
Nothing was checked against live logged-in Roblox. Pure logic: `src/shared/rvProfile.ts` + `test/unit/rovalra-prof.test.mjs`.

| RoValra setting | ROXTRA id | default | status | files | check live (logged in) |
|---|---|---|---|---|---|
| avatarDownloadEnabled | profile.avatarDownload | on | done | content/profileTools.ts | https://www.roblox.com/users/1/profile : Download picture, save each of avatar / bust / head |
| groupFiltersEnabled | profile.groupFilters | on | partial: A-Z, Z-A, row/grid. No Newest/Oldest (join dates need an Open Cloud API key RoValra uses). Sorts the tiles Roblox has drawn | content/profileTools.ts | a profile with many communities: sort, Grid, Row, scroll arrows |
| showFriendedFromEnabled | profile.friendedFrom | on | done (friend cards + About dialog) | content/friendOrigin.ts | https://www.roblox.com/users/friends and a friend's profile > more |
| bulkBadgeRemoverEnabled | inventory.bulkBadges | off | done (own dialog, not checkboxes on Roblox's cards) | content/invBulk.ts | https://www.roblox.com/users/YOUR_ID/inventory/#!/badges : open, Cancel; removal is permanent |
| statusBubbleEnabled (+ home) | profile.status, profile.statusHome, profile.statusEdit (off) | on / on / off | partial: RoValra stores statuses on its servers, so this uses the `s:` line in the Roblox About text (RoValra's old format). Images skipped (RoValra servers). Only ROXTRA statuses in About text show | content/statusBubble.ts | your profile with editing on: set, confirm, check About; https://www.roblox.com/home hover a friend |
| donationbuttonEnable | profile.passes | on | partial: read-only list, first 50 experiences, opens Roblox's pass page; no donation link / auto-buy. RoValra itself locks this ("Roblox made this impossible") | content/profileTools.ts | a creator's profile > Passes; open one pass and see whether Roblox lets you buy it |
| improvedAvatarCard | profile.avatarCard | on | done | content/profileTools.ts | any profile header, light and dark |
| usernameColor | profile.usernameColor | off | done | content/profileTools.ts | any profile with it on |
| profile3DRenderEnabled | profile.avatar3d | on | partial: a 3D button opening ROXTRA's viewer under the header; the header picture is not replaced, no post-processing | content/profileTools.ts | any profile > 3D avatar |
| PrivateServerBulkEnabled | servers.privateBulk | off | done (own dialog; turn on / off) | content/invBulk.ts | https://www.roblox.com/users/YOUR_ID/inventory/#!/private-servers |
| userGamesEnabled (non-banned) | profile.hiddenGames | on | done (dialog, public inventories only) | content/profileTools.ts | a profile > Hidden experiences |

Also touched: `build.mjs`, `content/pages/profile.ts`, `content/pages/home.ts`, `content/friends.ts`, `content/inventory.ts` (loaders),
`shared/settings.ts`, `options/labels.ts`, `shared/rvDialog.ts` (new), `test/unit/bytebudget.test.mjs` (budgets raised, dated).
