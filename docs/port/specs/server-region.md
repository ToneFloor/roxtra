# Server region: what we measured, and where the city table comes from

Server region is off as shipped. Whether Roblox gives a place away at all is open (see "Tried on Roblox").

## What Roblox's public server list says
Read on 2026-12-15, signed out, `GET games.roblox.com/v1/games/{place}/servers/Public`: `id`, `maxPlayers`, `playing`, `playerTokens` and `players` (both empty signed out), `fps`, `ping`. No region, no address, no data centre, no start time, no version. Roblox doesn't say whose ping it is.

## City table: sources (checked 2026-12-15 and 2026-12-16)
34 address ranges (`game/regionTable.ts`), no data centre numbers. Anything else shows "Unknown".
- **A, all 34 entries:** "A list of Roblox IP ranges and its location", DevForum, 2024-07-30: https://devforum.roblox.com/t/3094401. Its author rounded each range to the nearest big city, and says that free address services label many ranges wrongly and that "Dallas" is not really Dallas. So the page calls the city approximate.
- **B, only to compare:** "All ROBLOX server IPs and ranges", DevForum, 2022: https://devforum.roblox.com/t/all-roblox-server-ips-and-ranges/1802411. Older, by the same people. It disagrees for nine ranges (128.116.21, .22, .30, .31, .32, .33, .48, .53, .55): those are the least certain.
- **Left out on purpose:** 128.116.95 (A calls it Dallas, see above).
- **Data centre number to place:** no public source found. That table stays empty until somebody adds an entry with a link.
- Not proven: that the address Roblox names for a server lies in these ranges. One that doesn't reads "Unknown", which is the safe way to be wrong.

## Tried on Roblox (2026-12-16, signed in, two requests, no game started)
`POST gamejoin.roblox.com/v1/join-game-instance` from a page, for public servers with room: both answers were `status: 12`, "Unable to join Game 311", without a `joinScript`. From a browser page Roblox does not say where a server is.

After that the owner chose: look a card up when it comes on screen (one at a time, 1.5 s apart, 12 a page, stop after three without a place), and send that one request with the app's `User-Agent` (`game/regionRule.ts`; Guess: `Roblox/WinInet`). Never tried signed in since. Also unknown: whether such a question counts as a real attempt to join.
