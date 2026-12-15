# Rolimons item values: research and terms check (2026-12-15)

Status: **STOPPED at step 1. Nothing was built.** Rolimons' written terms appear to forbid this use (see "Terms"). Owner decision needed.

## Endpoint (observed, 2 requests total, 1 curl with gzip off, 1 with gzip on)
`GET https://api.rolimons.com/items/v2/itemdetails` (no auth, no key).
- Observed 2026-12-15: HTTP 200, `application/json`, 185,649 bytes (181.3 KB) raw, 61,057 bytes (59.6 KB) gzip, 2590 items.
- Top level: `{ "success": true, "item_count": 2590, "items": { "<assetId>": [ ...11 values... ] } }`.
- Each row has **11** values, not 10: `[name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]`.
  - `value` is -1 when the item is not valued (only 553 of 2590 have a value); `default_value` equals `value` when valued, else RAP. So "value or RAP" = `default_value`, or `value > 0 ? value : rap`.
  - `demand`: -1 unassigned, 0 Terrible, 1 Low, 2 Normal, 3 High, 4 Amazing (observed: -1 x2020, 0 x305, 1 x141, 2 x68, 3 x33, 4 x23).
  - `trend`: -1 unassigned, 0 Lowering, 1 Unstable, 2 Stable, 3 Raising, 4 Fluctuating (observed -1, 0, 1, 2 only).
  - `projected`, `hyped`, `rare`: 1 = true, -1 = false (observed projected 1 x122, hyped always -1, rare 1 x255).
  - `limitedVersion`: 1 = Limited, 2 = Limited U (observed 1 x2514, 2 x76).
  - Labels for demand/trend/flags/version come from the community `roli` crate source, matched against the observed value sets; Rolimons publishes no schema.
- Response headers: `Cache-Control: public, max-age=60`, weak `ETag`, served from Cloudflare cache, `Access-Control-Allow-Origin: https://www.rolimons.com` only. A content script on roblox.com therefore cannot read it cross-origin; a service worker with host permission `https://api.rolimons.com/*` can.
- No `X-RateLimit-*` headers returned.

## Rate limit / caching (unofficial)
- `roli` crate source comment: "the rate limit is 10 requests per minute, the owner will ban people who continually abuse this api" and "cached on the server for 60 seconds". https://docs.rs/crate/roli/latest/source/src/items.rs
- Community wrapper docs say nothing on limits: https://shiawase.gitbook.io/rolimons-api-wrapper-docs/items
- DevForum module thread (July 2024 move to the new API host): https://devforum.roblox.com/t/rolimons-api-module/2015062
- No official API documentation page was found. https://www.rolimons.com/about has no API section.

## Terms
Rolimons Terms of Service, last updated Aug 21, 2025: https://www.rolimons.com/termsandprivacy (fetched; the fetch tool limits verbatim quoting, so paraphrase plus short quotes).
- Data is "provided for informational, personal use only".
- Use License bars: copying, scraping or "systematically collect[ing] the materials or data"; commercial use; public display; mirroring.
- Data Access bars: using "any robot, spider, scraper, or automated tool to access, extract, or interact with data"; and "systematically collect, copy, or distribute any portion of the website's data for display on another website, app, or service".
- Scope sentence: the restrictions apply to "all services and data accessed through the rolimons.com domain, including its subdomains and APIs".
- Commercial use needs prior written consent. No API terms, no key scheme, no contact route for permission is given on that page (contact page exists: https://www.rolimons.com/contact).

## Why this is a stop
The planned feature is an extension (an automated tool) that downloads the whole table and shows it inside another app. That matches the "automated tool" and "display on another ... app" clauses on their face, even for a private, non-commercial use, and the terms say they cover APIs. The endpoint being publicly reachable and widely used by other tools does not change the written terms. Not decided by the agent.

## Options for the owner
1. Ask Rolimons for written permission (https://www.rolimons.com/contact), then build as planned (design is ready: background fetch once per 10 min, cached in `chrome.storage.local`, serve stale on failure, lazy).
2. Skip Rolimons; keep RAP (Roblox) only. Trade panel already works on RAP.
3. Manual, user-driven variant: no automatic fetch; the owner pastes or imports a value list themselves. Weaker, and still their data use.
4. Link-only: show an "Open on Rolimons" link per item (no data pulled). Needs no permission.

Notes for whoever builds it later: RoValra's Rolimons data comes from `apis.rovalra.com/v1/rolimons/limiteds` (forbidden by the reuse brief), so there is nothing to reuse; Roxtra's `tradeRisk.ts` already dropped RoValra's projected-flag and Value-vs-RAP branches, to be re-added from this data.

## Owner decision
- Owner-stated 2026-12-15, not independently verified: Rolimons gives public access to this API (said on their Discord). Build approved on that basis; terms text above is unchanged and unresolved. Limits kept far under the unofficial 10 req/min: one table fetch per 10 min at most, only when a page asks, If-None-Match with stored ETag, stale cache on any failure, 30 min back-off after 429/403.
