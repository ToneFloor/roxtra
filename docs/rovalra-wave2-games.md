# RoValra port, wave 2, lane "games" (2026-12-21)

All verified on **mocked** pages only (`test/e2e-rovalra-games.mjs`, 24/24; `test/unit/rovalra-games.test.mjs`). Nothing was checked logged in on
live Roblox, so every "check live" below is open. No RoValra server is contacted.

| RoValra setting | ROXTRA setting | Default | Status | Files | Check live (logged in) |
|---|---|---|---|---|---|
| EnableImprovedEvents + eventsTabEnabled | `games.events`, `games.eventsTab`, `games.eventNotify` | on, on, **off** | done (own Events tab / About section; Roblox's own events block is left alone) | content/gameEvents.ts | https://www.roblox.com/games/920587237#!/events : Upcoming/Past, going counts, pictures; with Notify on, Notify me asks first |
| EnableGameTrailer + autoplay | `games.trailer`, `games.trailerAutoplay` | off, off | done as a "Play trailer" overlay, not a takeover of the first slide. RoValra has it locked ("Roblox made its own version"): the button hides where Roblox already shows a video | content/gameTrailer.ts | a game page with an uploaded (not YouTube) trailer: button shows, video plays, full screen. The media / asset-delivery answer shapes are taken from RoValra's code |
| QuickOutfitsEnabled | `games.quickOutfits` (acts on account) | off | done (same plan + wear flow as Outfit per game) | content/quickOutfits.ts | any https://www.roblox.com/games/ page: Quick outfits under Play, confirm, avatar changes |
| whatamIJoiningEnabled | `games.joinInfo` | on | done, smaller: public/private + server ID; city only if `servers.region` already looked that server up (joining sends no extra gamejoin request). "Any server" IDs come from your own presence (6, 13, 22 s after the click) and need presence visible to you. The notice stays 30 s instead of 8 | content/joinInfo.ts, shared/launchNotice.ts, shared/launch.ts | press Play from a Home tile or a Join on a server card and watch the bottom-left notice |
| shopWidgetsEnabled, shopOffersEnabled | `store.shopWidgets`, `store.offers` | on, on | done (read-only; Robux packs and auto-buy left out) | content/shopWidgets.ts | https://www.roblox.com/games/920587237#!/store : discounts (if any), Show in-game shop |
| badgeLayoutToggleEnabled | `games.badgeGrid` | on (List view until picked) | done (CSS grid over the loaded rows; no prefetch) | content/badgeGrid.ts | a game with badges: List / Grid in the Badges header, also with a sort picked |
| autoFriendsAllowedEnabled | `servers.psAutoFriends` (acts on account) | off | done; asks before it sends. Uses a page-world listener added only while on | content/psNew.ts, content/psNewHook.ts | create a private server (free one): confirm appears, Friends Allowed turns on. Unverified: that Roblox's page still creates it through `games.roblox.com/v1/games/vip-servers/<universe>` |
| QuickPlay private servers | `discover.quickPlayPrivate` | on | done: a "Private" button on a hovered game picture (not shown if tile buttons use both free corners) | content/quickPlayPrivate.ts | https://www.roblox.com/home : hover a game with a private server, Private, Join |
| gamePassViewerEnabled | `games.restrictedPasses` | on | done (pass list on the unavailable game page; public record on a pass error page; no buy button) | content/restrictedPasses.ts, content/buyhelpers.ts | a private game's page, and https://www.roblox.com/game-pass/<id> of one of its passes |

Also touched: `build.mjs` (lazy entries), `shared/settings.ts`, `options/labels.ts`, `content/pages/{game,home,discover}.ts`,
`test/unit/bytebudget.test.mjs` (home, discover, friends, transactions raised; dated comment). `docs/rovalra-parity.md` rows not edited (shared with other lanes).
