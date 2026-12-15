# Server region: investigation and a decision for the owner

Status (2026-12-15): **region is NOT built in Roxtra.** Nothing in the extension calls `gamejoin.roblox.com`. This file records how RoValra and RoGold get a region, why Roxtra did not copy that, and what would be needed if the owner decides to.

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
