# Transactions spec (Roxtra feature "Spending")

Evidence tags: [SRC] = RoGold 2.1.2 shipped zod schemas (read-only reference), UNVERIFIED = not seen in the schema, [RUN] = live call (none done for this feature; owner account is not used by agents).

## Important deviation from the brief
RoGold does NOT use `economy.roblox.com/v2/users/{id}/transactions`. It uses the newer `apis.roblox.com/transaction-records` service. `economy.roblox.com/v2/...` is not referenced anywhere in the pinned copy, so it is UNVERIFIED and Roxtra does not call it.

## Endpoints [SRC main-1.js, module near `jI=[{type:"Purchase"...`]
All GET, cookie auth, JSON. User id from `https://users.roblox.com/v1/users/authenticated` -> `{id}` (already used by trades).

1. Transactions (user)
   `GET https://apis.roblox.com/transaction-records/v1/users/{userId}/transactions?transactionType={T}&limit={n}&cursor={c}`
   - `transactionType` required string. `limit` int optional (RoGold uses 100, const `o2=100`). `cursor` string optional.
   - Response: `{ previousPageCursor?: string|null, nextPageCursor?: string|null, data: Row[] }`
   - Row (all `.optional()/.nullable()` unless noted): `id: number`, `idHash: string`, `transactionType: string` (required), `created: string` (required, ISO date), `isPending: boolean`, `agent: {id: number, type: string, name: string|null}`, `details: {id: number|null, name: string|null, type: string|null, status: string|null, place: {placeId, universeId, name}|null}` (passthrough = extra fields possible), `currency: {amount: number, type: string}` (required), `purchaseToken: string|null`, `transactionSubtype: string|null`.
   - UNVERIFIED: sign of `currency.amount` for purchases (Roxtra treats direction by transaction type and uses abs(), so it works either way); value of `currency.type` (probably "Robux"); `agent.type` values; `details.type` values.
2. Transaction totals (user)
   `GET https://apis.roblox.com/transaction-records/v1/users/{userId}/transaction-totals?timeFrame={Day|Week|Month|Year}&transactionType=summary`
   - `timeFrame` enum literals exactly `Day`, `Week`, `Month`, `Year` [SRC]. RoGold sends `transactionType: "summary"` [SRC].
   - Response: `Record<string, number|null>`; keys used by RoGold: purchasesTotal, salesTotal, affiliateSalesTotal, affiliatePayoutTotal, groupPayoutsTotal, currencyPurchasesTotal, tradeSystemEarningsTotal, tradeSystemCostsTotal, premiumStipendsTotal, premiumPayoutsTotal, groupPremiumPayoutsTotal, adSpendTotal, developerExchangeTotal, individualToGroupTotal, csAdjustmentTotal, adsRevsharePayoutsTotal, groupAdsRevsharePayoutsTotal, subscriptionsRevshareTotal (+Outgoing), groupSubscriptionsRevshareTotal (+Outgoing), publishingAdvanceRebatesTotal, licensingPaymentTotal (+ClawbackOutgoing), incomingRobuxTransferTotal, outgoingRobuxTransferTotal, robloxSelectIncomingTotal/OutgoingTotal, privateServerEngagementPayoutsTotal. Roxtra shows any numeric key, with a friendly label for known ones. Whether totals are signed: UNVERIFIED (Roxtra shows abs for out-type fields).
3. Transaction types available: `GET https://apis.roblox.com/transaction-records/v1/users/{userId}/transaction-types` -> `Record<string, boolean>` with keys `HasPurchase`, `HasSale`, ... (flag per type) [SRC]. Not used by Roxtra v1 (a fixed type list is offered).

## `transactionType` values [SRC, list `jI`]
direction out: Purchase, AdSpend, DevEx, IndividualToGroup, RobloxSelectTransfer.
direction in: Sale, AffiliateSale, AffiliatePayout, GroupPayout, CurrencyPurchase, PremiumStipend, EngagementPayout, GroupEngagementPayout, CSAdjustment, AdsRevsharePayout, GroupAdsRevsharePayout, SubscriptionsRevsharePayout, GroupSubscriptionsRevsharePayout, PublishingAdvanceRebates, LicensingPayment, PrivateServerEngagementPayout.
mixed (sign decides): TradeRobux, CurrencyTransfer.
(RoGold's "direction" is its own label; Roxtra uses it only to pick spent vs earned.)

## Group transactions (not built)
`GET https://apis.roblox.com/transaction-records/v1/groups/{groupId}/transactions` same query and row shape [SRC]; `GET https://economy.roblox.com/v1/groups/{groupId}/revenue/summary/{day|week|month|year}` (lowercase enum) [SRC]. Out of scope for this slice.

## Private-server subscriptions [SRC, chunk-188 + main-1.js]
`GET https://games.roblox.com/v1/private-servers/my-private-servers?privateServersTab={0|1}&itemsPerPage={n}&cursor={c}` (itemsPerPage default 25).
Response `{previousPageCursor?, nextPageCursor?, data: [{active?: boolean, universeId?, placeId, name, ownerId?, ownerName?, priceInRobux?: number|null, privateServerId, expirationDate?: string, willRenew?: boolean, universeName?}]}`.
UNVERIFIED: which tab (0 or 1) lists servers the user pays for. Roxtra fetches both on demand (button click) and merges by `privateServerId`. Cancel endpoint `/v1/vip-servers/{id}/subscription` (POST) exists in RoGold; Roxtra does not call it (read-only).

## CORS
No `host_permissions` in the manifest; the content script fetches cross-origin from www.roblox.com with `credentials: "include"`, same as trades. UNVERIFIED that `apis.roblox.com` answers with `access-control-allow-origin: https://www.roblox.com` plus credentials for these paths (RoGold calls them from a content script, so very likely).

## Roxtra design
Floating pill "Spending" -> panel. Fetches page 1 (limit 100) when opened; "Load more" fetches one more page per click, capped at 10 pages (1000 rows). Totals and private servers load only on user action. Filters (date range, search, type) work on loaded rows. CSV exports the filtered rows.

## Live check 2026-12-15 [RUN] (owner's logged-in Chrome, read-only GET, amounts not recorded)
- `GET apis.roblox.com/transaction-records/v1/users/{id}/transactions?limit=10&transactionType=Purchase&itemPricingType=All&sortOrder=Desc` -> 200 from a roblox.com page (CORS ok with credentials). Row keys: id, idHash, transactionType, created (24-char ISO), isPending, agent{id,name,type}, details{name,type,place{...}}, currency{amount,type}, purchaseToken, transactionSubtype(null). Wrapper: data[], nextPageCursor, previousPageCursor.
- `GET .../transaction-totals?timeFrame=Month&transactionType=summary` -> 200, 35 numeric `*Total` fields (e.g. purchasesTotal, salesTotal, incomingRobuxTotal, outgoingRobuxTotal, tradeSystemCostsTotal...).
- `economy.roblox.com/v2/users/{id}/transactions` also still returns 200.
- Sign: Purchase rows come back with amount 0 (free) or negative. The code's type-based sign (-abs for outgoing types) is consistent.
- NOT checked: private-server subscription endpoint, the real /transactions page with the panel mounted.
