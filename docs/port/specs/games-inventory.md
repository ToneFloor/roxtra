# RoGold 2.1.2 feature spec: inventory, favorites, game page, playtime, item pages

Research only. Clean-room reference for WHAT each feature does and WHICH Roblox endpoints and fields it uses. No code from RoGold is reproduced here.

## How to read the tags

- `[SRC main-1.js]`, `[SRC main-2.js]`: zod endpoint or schema definition found in that bundle. Field names copied from the schema.
- `[SRC main-1/main-2/deferred]`: endpoint path/params found by a search across all bundles, where the bundle file was not recorded. The path and params are reliable; the file name is not.
- `[SRC strings]`: UI text from `locales/en-us.json` or `rogold-feature-strings.txt`.
- `UNVERIFIED`: not found, or only inferred. Do not build on it without a live check.
- Endpoint paths are from `baseUrl` + `path`. Query params come from `parameters` and `serializationMethod` keys. Method and host are from the same `endpoint({...})` call.
- Roblox hosts: `inventory.roblox.com`, `catalog.roblox.com`, `games.roblox.com`, `badges.roblox.com`, `develop.roblox.com`, `avatar.roblox.com`, `itemconfiguration.roblox.com`, `apis.roblox.com/marketplace-sales`.
- RoGold backend (`rogold.live/api/...`, the `Ae`, `fr`, `e.hb` and `n` base URLs) is NOT Roblox. Where a feature calls it, the host is marked `UNVERIFIED` because the variable could not be resolved to a literal.

Safety: every endpoint below that is state-changing (POST/PATCH/DELETE) is listed for reference only. Do not call any of them against the owner's account. Test only with mocks or logged-out public GETs.

---

## (a) Inventory page replacement (archive, acquired dates, sort, search)

**User-facing:** "Replace Roblox's legacy inventory page with a faster, redesigned RoGold version. Includes native archive, acquired dates, sort and search." [SRC strings]
**Archive:** "Hide owned items from your inventory and avatar editor without deleting them. Archived items are revealed by a 'Show Archived' toggle on the inventory page." [SRC strings]

### Endpoints

1. `GET https://inventory.roblox.com/v2/users/:userId/inventory`
   - Query: `assetTypes` (serialized as a list, see `serializationMethod`), plus paging. [SRC main-1/main-2/deferred]
   - Response schema: not resolved to field names. UNVERIFIED.

2. `GET https://inventory.roblox.com/v2/users/:userId/inventory/:assetTypeId`
   - Path param `assetTypeId`. [SRC main-1/main-2/deferred]
   - Response fields: UNVERIFIED.

3. `GET https://inventory.roblox.com/v1/users/:userId/assets/collectibles`
   - Query: `assetType`, plus paging/sort (serialization keys seen: `userId`, `assetType`). [SRC main-1/main-2/deferred]
   - Response (entry fields, grouped in the schema block near `owner:z`): `userAssetId` (int), `assetId` (int), `assetName` (string), `collectibleItemId` (string), `collectibleItemInstanceId` (string), `serialNumber` (int), `owner` (object), `created` (datetime with offset), `updated` (datetime with offset). [SRC main-1.js]
   - Note: `created` is the best candidate for the "acquired date" column. The exact pairing of this schema to this endpoint is inferred from the block order, so treat the mapping as `[SRC main-1.js]` plus an inferred endpoint match.
   - Response wrapper fields for the same block: `nextPageCursor`, `previousPageCursor`, `data`. [SRC main-1.js]

4. `GET https://inventory.roblox.com/v1/users/:userId/bundles/:bundleType` and `GET https://inventory.roblox.com/v1/users/:userId/bundles`
   - Paging via `cursor`, `limit`, `sortOrder` (`cursor: ""` default in the call site). [SRC main-1/main-2/deferred]
   - Response: `nextPageCursor` used at call site (`nextPageCursor` read from the response). Item fields UNVERIFIED.

5. `GET https://inventory.roblox.com/v1/users/:userId/items/:itemType/:itemTargetId` and `.../is-owned`
   - `itemType` is `Asset` or `Bundle`. `is-owned` returns a boolean. [SRC main-1/main-2/deferred]

6. `GET https://inventory.roblox.com/v1/users/:userId/categories/favorites` and `GET https://inventory.roblox.com/v1/users/:userId/categories`
   - Path params `userId`. Response field names UNVERIFIED. [SRC main-1/main-2/deferred]

7. `GET https://inventory.roblox.com/v1/users/:userId/places/inventory`
   - Query: `cursor`, `itemsPerPage`, `placesTab`. Response entries: `universeId` (int), `placeId` (int), `name` (string), `creator` (object), `priceInRobux` (int, nullable). [SRC main-2.js]

8. Archive state is LOCAL. No endpoint.
   - Stored in extension storage under keys `rg_archived_items` (sync) and `rg_archived_items_local` (local), as a per-category set of item ids, with a 1000-entry cap in the local code. [SRC main-1.js / main-2.js]
   - Telemetry event name `inventory-item-archived` / `inventory-item-unarchived` exists in the bundle; not needed for Roxtra.

### Sort and search

- Sorting and search are not separate endpoints in what was found. UNVERIFIED whether they are server-side (`sortOrder` on the inventory list) or client-side over the fetched pages.
- Roxtra should check `sortOrder`/`sortBy` support live before relying on server sort.

---

## (b) Favorites page replacement

**User-facing:** "Replace Roblox's legacy favorites page with a redesigned RoGold version. Includes search, sort, filters and unfavoriting straight from the grid." [SRC strings] (flagged beta in settings.)

### Endpoints

1. `GET https://catalog.roblox.com/v1/favorites/users/:userId/favorites/:assetTypeId/assets`
   - Query: `limit` (allowed: 10, 18, 24, 25, 50, 100; default 10), `cursor`. [SRC main-1/main-2/deferred]
   - Response: `previousPageCursor`, `nextPageCursor`, `data` (array). Item field names: UNVERIFIED (schema not resolved to names).

2. `GET https://catalog.roblox.com/v1/favorites/users/:userId/favorites/:subtypeId/bundles`
   - Same paging pattern. [SRC main-1/main-2/deferred]

3. `GET https://games.roblox.com/v2/users/:userId/favorite/games`
   - Query: `accessFilter` (union of 1, 2, 4; default 2), `limit` (10, 25, 50, 100; default 10), `cursor`, `sortOrder` (`Asc`/`Desc`; default `Desc`). [SRC main-1/main-2/deferred]
   - Response: schema not resolved to names. UNVERIFIED.

4. Favorite state checks:
   - `GET https://catalog.roblox.com/v1/favorites/users/:userId/assets/:assetId/favorite` (boolean). [SRC main-1/main-2/deferred]
   - `GET https://catalog.roblox.com/v1/favorites/users/:userId/bundles/:bundleId/favorite` (boolean). [SRC main-1/main-2/deferred]
   - `GET https://catalog.roblox.com/v1/favorites/assets/:assetId/count` and `.../bundles/:bundleId/count`. [SRC main-1/main-2/deferred]

5. Unfavorite (state-changing, reference only):
   - `DELETE https://catalog.roblox.com/v1/favorites/users/:userId/assets/:assetId/favorite`
   - `DELETE https://catalog.roblox.com/v1/favorites/users/:userId/bundles/:bundleId/favorite` (its error list includes 409 "Bundle is already not favorited").
   - Add (POST) on the same paths: UNVERIFIED (only DELETE was in the extracted set).

6. Game favorites for game cards: `GET https://games.roblox.com/v1/games/:universeId/favorites/count`. [SRC main-1/main-2/deferred]

### Search, sort, filters

- Search and sort on the grid are UI-side in the strings; endpoint behaviour UNVERIFIED. Filter by favorites type uses the `assetTypeId` / `subtypeId` path params.

---

## (c) Game page

### c1. Random-server button ("Join Random Server", "Random Server")

**User-facing:** "Adds a 'Random' button next to the Play button that joins a random available server." [SRC strings] Also a game-card action "randomServer" with label "Join Random Server". [SRC strings]

Endpoint used:
- `GET https://games.roblox.com/v1/games/:placeId/servers/:serverType`
  - Path: `placeId` (int), `serverType` (union 0 or 1; `0` is Public, used by RoGold for the random and fast paths). [SRC main-1.js]
  - Query: `sortOrder` (union 1 or 2, default 2, i.e. Desc), `excludeFullGames` (boolean), `limit` (RoGold uses 100 for the max strategy, 50 for quick), `cursor`. [SRC main-1.js and call site]
  - Response: the list is read as `servers`/`data` with per-server fields `id`, `playing`, `maxPlayers` (read in the random picker). [SRC main-2.js, call site `ud`]
  - Other per-server fields in the same family (`fps`, `ping`, `playerTokens`, `players`, `vipServerId`) are in a schema block but that block may be for private servers. UNVERIFIED for public servers.

Logic (from the random picker):
1. Fetch public servers, excluding full ones.
2. Keep servers where `playing < maxPlayers`.
3. Pick one at random. Then verify it via a join-check call and retry from the remaining pool if the check fails.
- The join-check call is `Sr(Ag.postJoinGameInstance, {placeId, gameId})`. The path for `postJoinGameInstance` was not resolved. UNVERIFIED. Treat as a state-changing "join" request: do not call it against the owner's account.

### c2. Server region in the join popup and server list

- Join popup setting: "Show the region of the server" (`serverRegion`) inside "Show more details in game join popup". [SRC strings]
- Region data comes from RoGold's own backend, not Roblox:
  - `games/servers/:placeId/regions`, `games/servers/:placeId/locate` (POST with `server_ids`), `games/servers/:placeId/` (list) via a RoGold API helper. Paths [SRC main-1/main-2/deferred]. Host UNVERIFIED (resolves to a variable).
  - Region lookups use a 1000 ms or 5 s timeout and batch by a cap. [SRC main-1/main-2/deferred]
- Roblox side: no region field was found in the Roblox server schema. UNVERIFIED whether Roblox returns a region on its own. RoGold's "server regions" feature depends on its backend.

### c3. Subplaces view

**User-facing:** "Adds the ability to view subplaces on the game page." [SRC strings]

Endpoints found:
- `GET https://develop.roblox.com/v1/universes/:universeId/places` (`isUniverseCreator`-style flag in serialization). [SRC main-1/main-2/deferred]
  - Response shape: UNVERIFIED for field names. Inferred from the schema block with `placeId`/`name`: UNVERIFIED.
- `GET https://games.roblox.com/v1/games/multiget-place-details?placeIds=...` (form, explode true). [SRC main-1/main-2/deferred]
  - Response per place: `placeId`, `name`, `description`, `sourceName`, `sourceDescription`, `url`, `builder`, `builderId`, `hasVerifiedBadge`, `isPlayable`, `reasonProhibited`, `universeId`. [SRC main-1.js]
- Whether the subplace list is built from the `places` call above or from the universe's place ids: UNVERIFIED.

### c4. Hidden and removed badges, plus Better Badges

**User-facing:**
- "Shows badges you earned that the experience has since hidden, in the badges section." [SRC strings]
- "Show badges in a Badges tab on the game page instead of in the About tab. Requires Better Badges." [SRC strings]
- "Show the expanded badge list one page at a time, with Previous and Next buttons ... Requires Better Badges." [SRC strings]
- "Adds a better badge display on the game page." [SRC strings]

Endpoints:
- `GET https://badges.roblox.com/v1/universes/:universeId/badges`
  - Query: `sortOrder` (Asc/Desc), `cursor`, `limit`, `sortBy`. Error 26 for bad cursor, 404 code 3 for missing game. [SRC main-1/main-2/deferred]
  - Response: schema `d` not resolved to names. Hidden/removed flag per badge: UNVERIFIED.
- `GET https://badges.roblox.com/v1/users/:userId/badges`. [SRC main-1/main-2/deferred]
- `GET https://badges.roblox.com/v1/users/:userId/badges/awarded-dates`
  - Response: `data` array of `{ badgeId (int), awardedDate (datetime with offset) }`. [SRC main-1/main-2/deferred, schema `w`/`z`]
- `GET https://badges.roblox.com/v1/users/:userId/badges/:badgeId/awarded-date` (single). [SRC main-1/main-2/deferred]
- `GET https://badges.roblox.com/v1/badges/:badgeId` (badge info; response names UNVERIFIED). [SRC main-1/main-2/deferred]
- `GET https://badges.roblox.com/v1/badges/metadata` and `GET https://badges.roblox.com/v1/badges/icons` (metadata/icons). [SRC main-1/main-2/deferred]

RoGold stores a local list of "inventory private" badge ids (`inventoryPrivateBadgeIds`) and "checking" badge ids. These are internal fields, not Roblox. [SRC main-1.js]

### c5. Robux price of paid-access experiences

**User-facing:** "Shows the Robux price of paid-access experiences on game cards." [SRC strings]

Endpoints:
- `GET https://games.roblox.com/v1/games` (query `universeIds`, form). Game object includes `price` (int). [SRC main-1.js; the `price` field sits in the game schema directly before `getGames`]
- `GET https://games.roblox.com/v1/games/multiget-place-details` returns no price field. Do not use for price.
- `priceInRobux` (int, nullable) appears in a game-like schema with `universeId`, `placeId`, `name`, `creator`. Its endpoint was not resolved. UNVERIFIED.
- Universe product info: `GET https://games.roblox.com/v1/games/games-product-info` exists. Field names UNVERIFIED.

### c6. Game page extras used by the features above

- `GET https://games.roblox.com/v1/games/:universeId/media`, `.../thumbnails`, `.../votes`, `.../votes/user`, `.../game-passes`, `/v1/games/:universeId/favorites`. [SRC main-1/main-2/deferred]
- `GET https://games.roblox.com/v1/games/votes` (multi). [SRC main-1/main-2/deferred]
- `GET https://games.roblox.com/v1/games/recommendations/game/:universeId`. [SRC main-1/main-2/deferred]
- `GET https://games.roblox.com/v1/private-servers/...` not used for the features above.

---

## (d) Playtime heatmap on game pages and the Home playtime section

**User-facing:**
- "Display a GitHub-style heatmap showing your playtime activity over the past year on game pages." [SRC strings, setting `PlaytimeHeatmap`, default on]
- "Shows the Playtime section on Home while the Roblox look is on. It is hidden there by default to keep Home looking like Roblox." [SRC strings]
- "Add the time played, such as 12h 30m." [SRC strings]
- "Track your friends' recent game and Studio sessions. Stored locally in your browser only. Nothing is uploaded." [SRC strings]

### Data source: two parts

1. Local session tracking (device only). [SRC main-1.js / main-2.js]
   - Each record: `placeId` (root place), `serverId`, `lastPlayed` (timestamp), `playtime` (number), optional `serverPlaceId` (for subplaces).
   - On each tick while in-game, `playtime` increases by 60 when the flag is set. Units look like seconds or minutes; UNVERIFIED which one.
   - Records are kept in an array keyed by `rootPlaceId` + `serverId`.
   - Setting that gates this: "Playtime Tracking" (required by "Recent Servers"). [SRC strings]

2. RoGold backend (heatmap and stats), NOT Roblox:
   - `GET {RoGold base}/playtime/heatmap`
     - Query: `startDate` (string), `endDate` (string), `statType` (optional), `gameId` (int, optional). [SRC main-1.js; base URL variable unresolved, so host UNVERIFIED]
     - Response schema: variable `j`, field names not resolved. UNVERIFIED.
   - `GET {RoGold base}/playtime/stats`
     - Query: `timeStep`, `statType`, `offset`, `limit`, `gameId`. Response: `data` array plus `metadata` with `average`, `uniqueGames`, `uniquePeriods`, `dataPoints`. [SRC main-1.js]

### Home and page routes

- Playtime lives at route `/my-roblox/playtime`. `/playtime` redirects to `/my-roblox/playtime`. [SRC main-2.js]
- The Home playtime section is hidden by default when the Roblox look is on. [SRC strings]
- The page renders in-server time as `In server for {{playtime}}`. [SRC strings]

### Roxtra note

The heatmap cannot be built from Roblox endpoints found here. The data is RoGold-backend or local. A Roxtra version would need its own local tracking (the same local-only approach as the RoGold tracking above), with the heatmap drawn from that local store. UNVERIFIED whether Roblox exposes a playtime-history endpoint at all.

---

## (e) Item pages

### e1. Price floor

**User-facing:** "Shows Roblox's price floor for an item and whether it sells at that floor." [SRC strings, setting "Price Floor"]

Endpoints:
- `GET https://itemconfiguration.roblox.com/v1/items/price-floor`
  - Query: `collectibleItemType` (form, explode), `creationType`, `isPbr`, optional `assetType` (int), optional `bundleType` (int). [SRC main-1/main-2/deferred]
  - Response: `priceFloor` (number, nullable, optional). [SRC main-1/main-2/deferred]
- `GET https://apis.roblox.com/marketplace-sales/v1/item/:collectibleItemId/get-resale-parameters`
  - Response: `resalePercentageFee` (number), `minimumFee` (number), `priceFloor` (number). [SRC main-1/main-2/deferred]
- `GET https://apis.roblox.com/marketplace-sales/v1/item/:collectibleItemId/resale-data` and `/resellers` and `/resellable-instances`. Field names UNVERIFIED. `resellers` takes `limit` (100) and `cursor`; response has `nextPageCursor`. [SRC main-1/main-2/deferred]
- Catalog item details (for "sells at floor" check, lowest resale fields):
  - `GET https://catalog.roblox.com/v1/catalog/items/:itemId/details` and `POST https://catalog.roblox.com/v1/catalog/items/details` (POST is batch, reference only).
  - Fields: `CollectibleLowestResalePrice` (number, nullable), `CollectibleLowestAvailableResaleProductId` (string, nullable), `CollectibleLowestAvailableResaleItemInstanceId` (string, nullable), `CollectibleQuantityLimitPerUser` (number), `collectibleProductId` (string, nullable), `lowestResalePrice` (number, nullable), `hasResellers` (boolean), `isOffSale` (boolean), `quantityLimitPerUser` (int), `supportsHeadShapes` (boolean). [SRC main-2.js]

### e2. "Which bundles an item comes in"

**User-facing:** "Shows which bundles an item comes in on its page." [SRC strings, setting "Bundle Item IDs" is a separate setting that shows and copies asset ids of every item in a bundle.] [SRC strings]

Endpoints:
- `GET https://catalog.roblox.com/v1/assets/:assetId/bundles`
  - Query: `limit`, `cursor` (paged). [SRC main-1/main-2/deferred]
- `GET https://catalog.roblox.com/v2/assets/:assetId/bundles`
  - Same family, newer. Query and response field names: UNVERIFIED. [SRC main-1/main-2/deferred]
- Bundle details: `GET https://catalog.roblox.com/v1/bundles/:bundleId/details` (params `bundleId`). Field names: UNVERIFIED. [SRC main-1/main-2/deferred]
- Also `GET https://catalog.roblox.com/v1/bundles/details` (batch). [SRC main-1/main-2/deferred]
- Bundle items in a bundle: `GET https://inventory.roblox.com/v1/packages/:packageId/assets` (`packageId` path, response `assets`-type list). [SRC main-1/main-2/deferred]

### e3. "Last worn"

**User-facing:** "Shows when you last wore an item you own, on its page." [SRC strings, setting "Last Worn"]

- No endpoint found that returns a last-worn date. UNVERIFIED.
- Closest Roblox endpoint is current state only: `GET https://avatar.roblox.com/v1/users/:userId/currently-wearing` (header `Roblox-Place-Id` in serialization). [SRC main-1/main-2/deferred]
- RoGold's "last worn" is most likely derived from its own tracked outfit or wear history. UNVERIFIED. Roxtra would need its own local history or a live check.

### e4. Robux after the marketplace tax

**User-facing:** "Display the amount of Robux you actually receive after the 30% marketplace fee." [SRC strings]

- The fee is a fixed 30% in the string. No endpoint found for the fee value. The resale fee appears as `resalePercentageFee` and `minimumFee` in `get-resale-parameters` (see e1). That is for resale of limited items, not the general marketplace fee. Do not mix these up.
- Compute locally as `received = price * 0.70` for the displayed string. Rounding rule UNVERIFIED.

### e5. Balance after purchase

**User-facing:** "Shows what your Robux balance will be after a purchase, in the purchase dialog." [SRC strings] Text: "Balance after purchase: {{balance}} Robux". [SRC strings]

- The displayed balance comes from a RoGold store keyed `financials.robux` ("Your Robux balance and pending Robux"). [SRC strings, `financials.robux`]
- The Roblox endpoint that returns the current Robux balance was not found in these bundles. UNVERIFIED. Roxtra needs a live check of the balance endpoint (read-only GET) before building it.
- The purchase itself (`balance too low` error text is matched client-side) is state-changing. Do not call it. Mock only.

---

## Could not find or confirm (summary for Roxtra)

- Public server list field schema (id, playing, maxPlayers confirmed from usage; the rest UNVERIFIED).
- Server region source on Roblox: not found; RoGold's backend supplies it.
- Random-server join-check endpoint path (`postJoinGameInstance`): path not resolved.
- Hidden or removed badge flag per badge: not found.
- Subplace list source: endpoint exists; the exact call used is UNVERIFIED.
- Last worn date: no endpoint.
- Robux balance endpoint: not found.
- Playtime heatmap response schema and RoGold base URL: not resolved.
- Inventory and favorites item field names: partly resolved (collectibles block only).

## Files consulted

- `D:\AI Programs\Roxtra-ref\rogold-2.1.2\locales\en-us.json` (not separately read; UI strings were taken from `D:\AI Programs\Roxtra-ref\rogold-feature-strings.txt`)
- `D:\AI Programs\Roxtra-ref\rogold-feature-strings.txt`
- `D:\AI Programs\Roxtra-ref\rogold-2.1.2\src\main-1.js`, `src\main-2.js`, `src\main-deferred\chunk-*.js` (grep only, no whole-file reads)
