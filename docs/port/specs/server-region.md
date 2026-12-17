# Server region

**Current behavior**

Server region starts off. Importing settings cannot enable it. Once enabled, visible cards trigger up to 12 automatic join-info requests per page unless you disable automatic lookups. Manual checks are also available. Roblox refused the original browser requests. City detection remains unverified, and a lookup might affect an active session. Join closest uses reported ping.

Sections 1–5 record the original investigation. Section 6 describes the first implementation. The final update covers automatic lookups.

Tags: [OBS] observed by Roxtra's own tests, [SRC] read in the pinned reference clones (RoValra @284a706, RoGold 2.1.2), UNVERIFIED = not seen.

## 1. What Roblox's public server list returns (and does not)
[OBS 2026-12-15, `GET games.roblox.com/v1/games/920587237/servers/Public?sortOrder=Desc&limit=10&excludeFullGames=false`, logged out, `x-ratelimit-limit: 3, 3;w=60`]

Per server row: `id` (UUID), `maxPlayers`, `playing`, `playerTokens` (empty array logged out), `players` (empty array), `fps`, `ping`. No region, no IP, no data-center id, no uptime, no place version.

- `playerTokens` are only filled for a signed-in caller [SRC RoValra `features/games/about/botDetector.js`, `privateGames.js` use them for thumbnails]. They are opaque tokens that map to headshots through `thumbnails.roblox.com/v1/batch` (`type: "PlayerToken"`), not to user ids. So the public list cannot say who is in a server.
- Friends in servers therefore come from a different endpoint, `servers/Friend` (signed in), whose rows carry `players` with names [SRC RoValra `privateGames.js` ~l.119-133]. That is what Roxtra uses (mock only, see the report).
- `fps` and `ping` are real fields but Roblox does not document whose ping it is; Roxtra shows them as hints.

## 2. How RoValra and RoGold get a region
Both use the same trick: a **join-info probe**.

`POST https://gamejoin.roblox.com/v2/join-game-instance` (RoGold: `/v1/join-game-instance`), JSON body `{ placeId, gameId: <server id>, gameJoinAttemptId: <uuid> }`, cookie auth plus CSRF (and the bound-auth-token header where Roblox requires it).
[SRC RoValra `core/apis/serverApi.js` l.180-300, `features/games/serverlist/recentservers.js` l.162, `core/utils/location.js` l.95; RoGold `main-1.js` `postJoinGameInstance`]

The answer is a "join script": `status` (2 = ready, 22 = ready via queue per RoValra; 5 and 12 are other outcomes it handles; the full code table is UNVERIFIED), and `joinScript` with `DataCenterId` (a number), `UdmuxEndpoints[0].Address` and `MachineAddress` (server IP), `ServerClaimedTime` (RoValra derives uptime from it), `PlaceVersion`, `SessionId` (a JSON string that also holds the **caller's** latitude and longitude, which RoValra's `location.js` reads to learn the user's own location).

Roblox tells the caller the numeric `DataCenterId` directly. What neither extension gets from Roblox is the id-to-place table. Both fetch it from their own backends:
- RoValra: `apis.rovalra.com /v1/datacenters/list` (its terms forbid replacement projects using it; the brief forbids it) [SRC `core/regions.js` l.8-60].
- RoGold: `info/server_region?centers=<ids>` and `games/servers/{place}/locate` on its own service (rogold.live) [SRC `main-1.js`, functions around `Pa`, `yl`].

Probing pattern: RoGold probes servers in batches of 5, 1 s apart (`vl(t, 5, 1000, ...)`), for every server it wants a region for. RoValra probes per visible server row.

## 3. What the probe does to the account (why Roxtra does not call it)
It is the same request the Play button makes: "I want to join this server". Per call, Roblox:
- creates a join attempt for the signed-in account (`gameJoinAttemptId`) and returns a signed join ticket (the join script carries authentication material for the client);
- for a server with room, reserves a seat for that attempt for some seconds (the exact reservation behaviour is UNVERIFIED), and for a full server may put the account in a queue (`status 22`);
- is rate-limited and can return 429 or a verification/challenge response (RoGold's schema lists 429 "too many requests"); doing it in bulk looks like join spam on the account;
- may show in the account's presence/"recently played" signals (UNVERIFIED).
It is a POST that changes server-side state, which breaks the project rule against state-changing calls on the owner's account (AGENT-BRIEF rule 2). It cannot be tested with mocks only; testing needs a real signed-in account.

## 4. What would be needed (if the owner approves)
1. **Endpoint and trigger:** `POST gamejoin.roblox.com/v2/join-game-instance`, only on an explicit click of a "Show region" button on ONE server row (never in batches, never on load), result cached in `chrome.storage.local` per server id (a server never moves). Read `joinScript.DataCenterId` and `UdmuxEndpoints[0].Address`; ignore everything else; never store the ticket.
2. **Account effect:** as in section 3: one join attempt per click, possible seat reservation, rate limits. The UI must say so before the first use ("this asks Roblox to start a join; nothing launches"), default OFF, behind a setting.
3. **Id/IP to place mapping (the real blocker):** there is no Roblox-published table. Options:
   - a table the owner builds and ships inside Roxtra: collect `DataCenterId` plus IP from the owner's own joins and look the IPs up once by hand (UNVERIFIED which ids exist; RoValra's list has several hundred entries because some cities have many ids);
   - IP geolocation of `UdmuxEndpoints[0].Address` through a bundled offline database (for example MaxMind GeoLite2, licence and attribution terms apply, adds several MB), or through a third-party web service (rejected: it would send server IPs and the account's activity to a third party);
   - nothing else is free and local: the public list has no location field and the `ping` value does not identify a place.
4. **Cheaper partial answers without any join call (what Roxtra does instead):** sort and filter by the reported `ping` and `fps`, health chips, "Best ping" ordering. These do not name a region but do steer the user to servers that respond well.

## 5. Decision for the owner
- **A (current): no region.** Zero account risk. Ping/fps/health hints only.
- **B: opt-in per-server "Show region"** with a bundled, hand-built id/IP table, default OFF, one click = one join probe, cached. Needs the owner's explicit acceptance of section 3 and a signed-in test pass done by the owner.
- **C: not recommended:** bulk or automatic probing like RoGold's 5-at-a-time loop, or any external geo service.

## 6. What was built (2026-12-16) and the city table: sources
Code: `src/shared/regions.ts` (table + lookup), `src/shared/servers.ts` (probe body, join-script parsing, answer book, batch picking), `src/content/servers.ts` (UI), setting `servers.region` (logged in only, default on, the button is the only trigger). Tests: `test/unit/servers.test.mjs`, `test/e2e-servers.mjs` (mock only for gamejoin; the live logged-out run proves the button stays hidden).

Request (copied from RoGold's list probe, chunk-210.js ~8190): `POST https://gamejoin.roblox.com/v1/join-game-instance`, JSON `{placeId, gameId}` (no gameJoinAttemptId, as in that probe), cookie + CSRF via `api.ts`. Read: `status`, `message`, `queuePosition`, `joinScript.DataCenterId`, `joinScript.MachineAddress` (and `UdmuxEndpoints[0].Address` as a second address for the lookup). RoGold: status 22 = queued, 12 = private/reserved. The ticket and the address are never stored; the session cache holds only status, message, data-centre id, queue position and the resolved city.
Rules enforced in code and tests: no request without a click; one request per server id per tab session (sessionStorage, survives a page reload; two clicks at once share one request); 429 or a network failure is not remembered (so the next click may retry after the cool-down), any answer Roblox itself gives is; 401/403 are not remembered; the run skips full servers (Roblox may queue the account for them) but a click on a full server's own button is allowed and shows the queue position; nothing is ever launched.

### City table: sources (checked 2026-12-15 / 2026-12-16)
Bundled table: **34 entries, all IPv4 /24 prefixes; 0 DataCenterId entries.** Anything else shows "Unknown (data centre <id>)".
- **A (all 34 entries):** GoodNameOnly, "[Roblox Server Region] A list of Roblox IP ranges and its location ...", DevForum, posted 2024-07-30: https://devforum.roblox.com/t/roblox-server-region-a-list-of-roblox-ip-ranges-and-its-location-so-you-dont-need-to-use-outdatedbrokenexpensive-apis/3094401 (read through the forum JSON, `/t/3094401.json`). The author states he rounded each range to the nearest big city, that since late 2022 servers share a few IPs per region, that free geo-IP services therefore label many ranges wrongly, and that "Dallas" labels are not really Dallas. The UI tooltip says the city is approximate.
- **B (corroboration, not used on its own):** TheShowCaseMaker / GoodNameOnly, "All ROBLOX server IPs and ranges", DevForum, 2022-05-23 (updated 2022-08-09): https://devforum.roblox.com/t/all-roblox-server-ips-and-ranges/1802411. Marked "comically outdated"; its geo-IP labels differ from A for nine ranges (128.116.21, .22, .30, .31, .32, .33, .48, .53, .55). A is the author's own updated version and explains the difference, so A wins; those nine entries are therefore the least certain. B agrees with A on 128.116.51 (Sydney) and 209.206.42/43 (San Jose).
- **C (context only, no entries):** "All ROBLOX server locations", DevForum, 2022-04-13 (city list without ranges): https://devforum.roblox.com/t/all-roblox-server-locations/1753936; Roblox AS22697 announced prefixes (no locations): https://bgp.he.net/AS22697 ; CAIDA hostname geolocation for roblox.net (network hostnames, not game servers): https://www.caida.org/~mjl/rnc/geo/202402-geo/roblox.net.html.
- **Left out on purpose:** 128.116.95.0/24 (A calls it Dallas, but A's own text says Dallas labels are unreliable).
- **DataCenterId -> place:** searched 2026-12-15 (DevForum threads on server region, RoValra/RoGold references, general web). No public source ties Roblox's numeric DataCenterId to a place; RoValra and RoGold both fetch that table from their own backends (not allowed here). The table is empty until someone documents one here with a link.
- Entries by place (A): Seattle 1, Los Angeles 3, Chicago 2, Atlanta 2, Miami 2, Ashburn 2, New York 1, London 2, Amsterdam 1, Paris 2, Frankfurt 3, Warsaw 2, Mumbai 1, Tokyo 2, Singapore 2, Sydney 1, Hong Kong 2 (A marks it "Decommissioned?"), San Jose 3 = 34.
Not proven: whether Roblox's `MachineAddress` sits in these prefixes (A talks about server IP ranges; the community list was built from game and traceroute data); real signed-in behaviour of the request (mock only). If an address is outside the table the row says Unknown, which is the safe failure.

## Live check 2026-12-16 [RUN] (owner's logged-in Chrome, owner-approved, 2 requests total, no game launched)
`POST gamejoin.roblox.com/v1/join-game-instance` from a www.roblox.com page with the session cookie + CSRF:
- body `{placeId, gameId}` (RoGold's exact body) -> HTTP 200, `status: 12`, `message: "Unable to join Game 311"`, `joinScript: null`, `queuePosition: 0`.
- body `{placeId, gameId, isTeleport:false, gameJoinAttemptId:<uuid>}` -> same: status 12, no joinScript.
Both on public, non-full Adopt Me servers. Top-level keys returned: jobId, status, statusData, joinScriptUrl, authenticationUrl, message, joinScript, joinTicket, queuePosition (+1 redacted).
Conclusion: from a browser page, Roblox currently refuses to hand out the join script, so DataCenterId / MachineAddress are not obtainable this way (the browser no longer looks like a game client). RoGold's region feature is therefore also not working from the web today, or it needs something not visible in its code. Region by this route is NOT feasible; the feature must show Roblox's refusal message and stay hidden by default.

## Update 2026-12-16 (second owner decision): lazy lookups, app User-Agent on tagged requests, Join closest
The owner said yes to showing the city on every public server card plus a "Join closest" button. This **extends the first rule** ("a click and nothing else"): lookups can now also start by themselves, for cards on screen. The limits that replace "click only":
- **Lazy:** an IntersectionObserver asks about a card only after it is on screen. Full servers and servers already answered are skipped. One request at a time, 1.5 s apart (`REGION_BATCH_PAUSE_MS`), at most 12 per page load (`REGION_AUTO_CAP`), answers cached per server id for the tab session (`RegionBook`). A 429 starts the shared cool-down and the queue waits for it. Three answers in a row without a location stop the automatic lookups for the page (`AutoRegion`). The setting `servers.regionAuto` (default on, child of `servers.region`) turns the automatic part off; the buttons stay.
- **The one network rule** (`src/shared/regionRule.ts`, written by build.mjs to `rules/region.json`, manifest `declarative_net_request`): sets `User-Agent: Roblox/WinInet` (Guess: the value the app sends; not verified live) on a request that is **all of**: `POST`, `xmlhttprequest`, host `gamejoin.roblox.com`, URL `https://gamejoin.roblox.com/v1/join-game-instance?...rxdc=1...` (the marker is Roxtra's own query tag, `REGION_JOIN_URL`). Nothing else gets the header: Roblox's own Play-button request has no tag. Permissions added: `declarativeNetRequestWithHostAccess` (no install warning, only works on hosts the extension may access) and host `https://gamejoin.roblox.com/*`. `test/unit/regionrule.test.mjs` runs the rule's regex against 30 untagged or look-alike URLs and fails if any matches.
- **City:** only the bundled `src/shared/regions.ts` (34 address ranges, 0 data-centre ids). Never RoSeal's, RoValra's or RoGold's server.
- **Join closest:** opens the open server with the lowest `ping` Roblox gave for the account, on click only. Roxtra does not know where the viewer is, so ping is the nearest signal. The card's city is informational.
- **Not verified live (no browser here):** whether Roblox, given the app User-Agent, now returns a `joinScript` (before: `status 12`, "Unable to join Game 311"). If it still refuses, cards show Roblox's message and automatic lookups stop after three. `servers.region` stays default off until someone checks this in a signed-in browser. Also unknown: whether Roblox treats such a lookup as a real join attempt (e.g. reserves a seat or ends a running session).
