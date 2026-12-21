// /games/N: every game-page feature in ONE content script (document_idle), so shared modules are bundled once per page.
// Import order = the old manifest order. Off by default: the per-game outfit prompt, imported only when its setting is on.
import "../servers";
import "../gameextras";
import "../buyhelpers";
import "../playtime";
import "../btrBadges";
import "../gamestore";
import { lazyWhen } from "./lazy";

lazyWhen("content/outfitpergame-ui.js", (s) => !!s["avatar.tools"] && !!s["avatar.outfitPerGame"]);
lazyWhen("content/updated-ui.js", (s) => !!s["games.updatedAgo"]); // live "Updated 12 minutes ago" in the game stats (gameUpdated.ts)
lazyWhen("content/overview-ui.js", (s) => !!s["games.overview"] || !!s["games.liveStats"]); // stats strip, sparkline, live stats, creator row (gameOverview.ts)
lazyWhen("content/gamemore-ui.js", (s) => ["games.smallThumb", "games.tabOrder", "games.badgeTab", "games.hiddenBadges", "games.topSongs", "games.allAges"].some((k) => !!s[k])); // gameMore.ts
// a private server link core.ts held back at document_start: ask before Roblox launches it (psConfirm.ts)
if (sessionStorage.getItem("rx.psInvite")) lazyWhen("content/psconfirm-ui.js", () => true);
// RoValra ports (2026-12-21): events, trailer, quick outfits, badge grid, in-game shop / discounts, friends on new private servers
lazyWhen("content/gameevents-ui.js", (s) => !!s["games.events"]);
lazyWhen("content/trailer-ui.js", (s) => !!s["games.trailer"]);
lazyWhen("content/quickoutfits-ui.js", (s) => !!s["games.quickOutfits"]);
lazyWhen("content/badgegrid-ui.js", (s) => !!s["games.badgeGrid"]);
lazyWhen("content/shopwidgets-ui.js", (s) => !!s["store.shopWidgets"] || !!s["store.offers"]);
lazyWhen("content/psnew-ui.js", (s) => !!s["servers.psAutoFriends"]);
lazyWhen("content/rvtrade-ui.js", (s) => !!s["plus.psTooltip"]); // original price of a free Plus private server (rvPlus.ts)
lazyWhen("content/gametools-ui.js", (s) => ["games.altText", "games.badgeQuota", "games.serverControls"].some((k) => !!s[k])); // ALT text, free badge quota, server controls (RoValra ports, gameTools.ts)
lazyWhen("content/aithumb-ui.js", (s) => !!s["games.aiThumbNotice"]); // "likely AI generated with Build" (aiThumb.ts)
