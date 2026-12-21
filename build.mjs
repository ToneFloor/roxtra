// node build.mjs [chrome|firefox|all] [--watch]
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { makeIcon } from "./scripts/icons.mjs";
import { genDefaults } from "./scripts/gen-defaults.mjs";
import { motdPlugin } from "./scripts/motd.mjs";

// the server-region lookup's one network rule (src/shared/regionRule.ts): bundled once, written to rules/region.json, listed in the manifest
const { REGION_RULE, REGION_RULESET } = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: ["src/shared/regionRule.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));

// ROXTRA theme tokens (src/shared/theme.ts): written once to content/theme.css, injected by the manifest with core (every page),
// linked by the extension pages that draw ROXTRA UI. Feature bundles keep only class names and var(--rx-*) references.
const { THEME_CSS } = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: ["src/shared/theme.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const targets = process.argv[2] && !process.argv[2].startsWith("--") && process.argv[2] !== "all" ? [process.argv[2]] : ["chrome", "firefox"];
const watch = process.argv.includes("--watch");
const theme = await esbuild.transform(THEME_CSS, { loader: "css", minifyWhitespace: !watch });
const SITE = "https://www.roblox.com/*";
// Roblox sometimes prefixes the path with a language (/de/games/1, /pt-br/home). A match pattern has no one-character wildcard, so its
// "/*/<path>" twin also covers deeper pages; include_globs ("?" = one character) keeps only the plain path and the language forms.
const withLocale = (cs) => {
  if (cs.matches.includes(SITE) || !cs.matches.some((m) => m.startsWith("https://www.roblox.com/"))) return cs; // other hosts (create.roblox.com) have no locale paths
  const under = (dir) => cs.matches.map((m) => m.replace("https://www.roblox.com/", `https://www.roblox.com/${dir}/`));
  return { ...cs, matches: [...cs.matches, ...under("*")], include_globs: cs.include_globs ?? [...cs.matches, ...under("??"), ...under("??-??")] };
};

const catalog = "https://www.roblox.com/catalog";
// A query like ?return=/catalog can match the localized list rule. In globs, "?" matches any character.
// Use the same digit prefixes to include items and exclude them from the list.
const itemGlobs = withLocale({ matches: [..."0123456789"].map(digit => `${catalog}/${digit}*`) }).include_globs;
const catalogList = [catalog, catalog + "?*", catalog + "/", catalog + "/?*"];

const manifest = (target) => ({
  manifest_version: 3,
  name: "Roxtra",
  version: pkg.version,
  description: "ROXTRA: private Roblox website upgrades. Everything stays on this device.",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  // cookies: only for the local account switcher (src/background/accounts.ts), which stays inert until its setting is on
  // contextMenus + clipboardWrite: the right-click "Copy ID / Copy clean link" items (src/background/contextmenu.ts, content/copyhelper.ts)
  permissions: ["storage", "webNavigation", "alarms", "notifications", "cookies", "contextMenus", "clipboardWrite", "declarativeNetRequestWithHostAccess"],
  // declarativeNetRequestWithHostAccess + the gamejoin host below: only the server-region rule (src/shared/regionRule.ts), which sets the Roblox app User-Agent on Roxtra's own tagged lookups and on nothing else
  // playtime: presence/users for the 1-minute poll, games/thumbnails for names and icons on the Playtime page
  // *.roblox.com: the live MCP bridge sends authenticated Roblox API requests (groups, Cloud API keys, roblox.fetch) from the worker
  host_permissions: ["https://presence.roblox.com/*", "https://users.roblox.com/*", "https://games.roblox.com/*", "https://thumbnails.roblox.com/*", "https://api.rolimons.com/*", "https://trades.roblox.com/*", "https://catalog.roblox.com/*", "https://friends.roblox.com/*", "https://devforum.roblox.com/*", "https://www.roblox.com/*", "https://gamejoin.roblox.com/*", "https://privatemessages.roblox.com/*", "https://*.roblox.com/*", "https://*.rbxcdn.com/*"], // rbxcdn: the avatar editor page downloads Roblox's mesh/texture files (fts.rbxcdn.com) from an extension origin
  declarative_net_request: { rule_resources: [REGION_RULESET] },
  action: { default_title: "Roxtra", default_popup: "options/popup.html", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  options_ui: { page: "options/options.html", open_in_tab: true },
  web_accessible_resources: [{ resources: [...Object.keys(lazy).map(name => name + ".js"), ...Object.keys(lazyCss).map(name => name + ".css")], matches: [SITE] },
    { resources: ["options/settings-assets/Inter.woff2", ...Array.from({ length: 9 }, (_, i) => `options/settings-assets/outfit-${i}.png`)], matches: ["https://www.roblox.com/*"] },
    { resources: ["options/switcher.html"], matches: ["https://www.roblox.com/*"] },
    { resources: ["avatar/page/index.html"], matches: ["https://www.roblox.com/*"] }, // the ROXTRA Avatar Editor page (src/avatarapp), framed on /my/avatar by content/avatar-app.js while avatar.studio is on
    { resources: ["content/explorer-ui.js"], matches: ["https://create.roblox.com/*"] }], // the Switch Accounts window, framed on roblox.com only; accounts.html is never web-accessible
  content_scripts: [
    // always-on: core = global + streamer + layout (start), coreidle = peek gate + Power Search hook + lazy gate for robuxconv / outfit rotator (idle); see src/content/core*.ts
    { matches: [SITE], js: ["content/core.js"], css: ["content/theme.css"], run_at: "document_start" },
    { matches: [SITE], js: ["content/coreidle.js"], run_at: "document_idle" },
    // ONE bundle per page group (src/content/pages/*.ts), so shared modules load once per page. Each URL matches at most one
    // group: a feature on several groups is imported by each. Off-by-default features are ES modules the group import()s.
    { matches: ["https://www.roblox.com/games/*"], js: ["content/page-game.js"], run_at: "document_idle" },
    { matches: [catalog + "/*"], include_globs: itemGlobs, js: ["content/page-item.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/bundles/*"], js: ["content/page-bundle.js"], run_at: "document_idle" },
    { matches: catalogList, exclude_globs: itemGlobs, js: ["content/page-catalog.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/page-profile.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/home*"], js: ["content/page-home.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/my/avatar*"], js: ["content/page-avatar.js"], run_at: "document_idle" },
    // the one PAGE-world script (src/content/avatarMain.ts): corrects the list Roblox's editor sends to set-wearing-assets while avatar.gridMulti is on (inert until pages/avatar.ts says so)
    { matches: ["https://www.roblox.com/my/avatar*"], js: ["content/avatar-main.js"], run_at: "document_start", world: "MAIN" },
    { matches: ["https://www.roblox.com/my/account*"], js: ["content/page-account.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/charts*", "https://www.roblox.com/discover*"], js: ["content/page-discover.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/my/messages*", "https://www.roblox.com/private-server/*"], js: ["content/page-misc.js"], run_at: "document_idle" }, // messages view + private server overview, both lazy (pages/misc.ts)
    // pages with one feature keep their own script
    { matches: ["https://www.roblox.com/game-pass/*", "https://www.roblox.com/library/*"], js: ["content/buyhelpers.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/trades*"], js: ["content/trades.js"], run_at: "document_idle" },
    { matches: ["https://create.roblox.com/*"], js: ["content/createstore.js"], run_at: "document_idle" }, // Download on Creator Store / creations pages (createStore.ts)
    { matches: ["https://www.roblox.com/banned-users/*", "https://www.roblox.com/request-error*"], js: ["content/banned.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/transactions*"], js: ["content/transactions.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/friends*", "https://www.roblox.com/users/*/friends*"], js: ["content/friends.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/communities*", "https://www.roblox.com/groups*"], js: ["content/groupextras.js"], run_at: "document_idle" },
    // community page layout (groups.layout): ~2 KB, CSS only, before Roblox draws the page (src/content/communityEarly.ts)
    { matches: ["https://www.roblox.com/communities*", "https://www.roblox.com/groups*"], js: ["content/communityearly.js"], run_at: "document_start" },
    { matches: ["https://www.roblox.com/users/*/inventory*", "https://www.roblox.com/users/*/favorites*"], js: ["content/inventory.js"], run_at: "document_idle" },
  ].map(withLocale),
  ...(target === "firefox"
    ? { background: { scripts: ["background.js"] }, browser_specific_settings: { gecko: { id: "roxtra@localhost", strict_min_version: "128.0" } } }
    // nativeMessaging (Chromium only, optional): asked for on the popup's Connect MCP click; the local role-report helper scripts/mcp.mjs
    : { background: { service_worker: "background.js" }, optional_permissions: ["nativeMessaging"] }),
});

const idle = {
  "content/coreidle": "src/content/coreidle.ts",
  "content/page-game": "src/content/pages/game.ts",
  "content/page-item": "src/content/pages/item.ts",
  "content/page-bundle": "src/content/pages/bundle.ts",
  "content/page-catalog": "src/content/pages/catalog.ts",
  "content/page-profile": "src/content/pages/profile.ts",
  "content/page-home": "src/content/pages/home.ts",
  "content/page-avatar": "src/content/pages/avatar.ts",
  "content/page-account": "src/content/pages/account.ts",
  "content/page-discover": "src/content/pages/discover.ts",
  "content/page-misc": "src/content/pages/misc.ts",
  "content/buyhelpers": "src/content/buyhelpers.ts",
  "content/trades": "src/content/trades.ts",
  "content/banned": "src/content/banned.ts",
  "content/transactions": "src/content/transactions.ts",
  "content/friends": "src/content/friends.ts",
  "content/groupextras": "src/content/groupextras.ts",
  "content/inventory": "src/content/inventory.ts",
};
const standalone = {
  "content/core": "src/content/core.ts",
  "content/avatar-main": "src/content/avatarMain.ts", // MAIN world on /my/avatar (avatar.gridMulti)
  "content/communityearly": "src/content/communityEarly.ts", // document_start on community pages: saved section order/hiding as CSS (groups.layout)
  "options/options": "src/options/main.ts",
  "content/createstore": "src/content/createStore.ts", // create.roblox.com (no core.js there): bundles its own settings reader
  "options/popup": "src/options/popup.ts",
  "options/playtime": "src/options/playtime.ts",
  "options/activity": "src/options/activity.ts",
  "options/accounts": "src/options/accounts.ts",
  "options/switcher": "src/options/switcher.ts",
  background: "src/background/background.ts",
};

const lazy = {
  "content/card-preview": "src/content/cardPreview.ts",
  "content/emote-preview": "src/content/emotePreview.ts",
  "content/view3d": "src/content/view3d.ts",
  "content/itemvalue-ui": "src/content/itemValue.ts", // Limited value card + chart (Rolimons strip, resellers, RAP/value lines), imported by content/item.ts once the Market insights panel is near the screen
  "content/ugctester-ui": "src/content/ugcTester.ts", // UGC Tester (try asset ids / item links on your avatar in 3D, read only), imported by item3dUi.ts / itemextras.ts / the Avatar Studio on click
  "content/item3d-ui": "src/content/item3dUi.ts", // item/bundle page 3D view + try-on, imported by content/item3d.ts once the item picture is on screen
  "content/avatar-grid": "src/content/avatarGrid.ts", // multi-accessory clicks in Roblox's item grid + the Advanced panel, imported by pages/avatar.ts on card hover/click or the Advanced click
  "content/avatar-aved": "src/content/aved.ts", // the ROXTRA avatar editor (staged 3D editing, gizmo, Currently Wearing, Recently Equipped/Added), imported by pages/avatar.ts on idle while avatar.aved is on
  "content/avatar-app": "src/content/avatarApp.ts", // frames the ROXTRA Avatar Editor (avatar/page/index.html) in place of Roblox's editor, imported by pages/avatar.ts while avatar.studio is on
  "content/avatar-studio": "src/content/avatareditor.ts", // the Avatar Studio, imported by pages/avatar.ts when its ROXTRA tab is hovered or clicked
  "content/plus-ui": "src/content/plus.ts", // Plus prices on /my/avatar, imported by pages/avatar.ts once a priced card exists (item/catalog pages bundle plus.ts directly)
  "content/avatar-outfits": "src/content/avatarOutfits.ts", // outfits with deleted items on /my/avatar, imported by pages/avatar.ts once an outfit card exists
  "content/powersearch-ui": "src/content/powersearchUi.ts",
  "content/navsuggest-ui": "src/content/navSuggest.ts", // top-bar search suggestions, imported by powersearch.ts on the first focus of Roblox's search box
  "content/searchbanned-ui": "src/content/searchBanned.ts", // banned users in People search, imported by powersearch.ts on /search/users only
  "content/viewoutfits-ui": "src/content/viewOutfits.ts", // the View outfits dialog on profiles, imported by profileOutfits.ts on the first click
  "content/copyoutfit-ui": "src/content/copyOutfit.ts", // the Copy outfit panel, imported by profileOutfits.ts / viewOutfits.ts on its click
  "content/tradesnative-ui": "src/content/tradesNative.ts", // values on Roblox's own trade page, imported by trades.ts when trades.native is on
  "content/inventory-ui": "src/content/inventoryPanel.ts", // the inventory / favorites panel, imported by inventory.ts on the first click (or on load in page mode)
  "content/limiteds-ui": "src/content/limitedsUi.ts", // Limiteds value card on profiles (pages/profile.ts, profile.limiteds; reads only once on screen)
  "content/settings-header": "src/content/accountHeader.ts",
  "content/settings-ui": "src/content/settingsPanel.ts",
  "content/themecreator-ui": "src/shared/themeCreatorUi.ts", // Theme creator, imported by shared/themePackUi.ts on "Create a theme" / "Edit in creator" (options page and settings tab)
  "content/robuxconv-ui": "src/content/robuxconv.ts",
  "content/navbal-ui": "src/content/navbal.ts",
  "content/bundleids-ui": "src/shared/bundleids.ts", // "Items in this bundle", imported by itemextras.ts on bundle pages only
  "content/outfitrotator-ui": "src/content/outfitrotator.ts",
  "content/creator-ui": "src/content/creatorUi.ts",
  "content/grouplist-ui": "src/content/groupList.ts", // Communities list: folders, pins, sort, search, badges; imported by groupextras.ts
  "content/grouplayout-ui": "src/content/groupLayoutUi.ts", // community page "Edit layout" button + editor (groups.layout); the CSS is applied by core (communityEarly.ts)
  "content/groupconfig-ui": "src/content/groupConfig.ts", // Configure page Community tools; imported by groupextras.ts on /communities/configure
  "content/revenue-ui": "src/content/revenueUi.ts", // /transactions Revenue analytics; imported by transactions.ts on "Show"
  "content/explorer-ui": "src/content/explorer.ts",
  "content/layout-ui": "src/content/layoutEditor.ts",
  "content/accounts-ui": "src/content/accountsWindow.ts",
  "content/peek-ui": "src/content/peek.ts",
  "content/friendextras-ui": "src/content/friendExtras.ts", // Cancel request + Trusted friend on profiles (both default OFF), imported by friendactions.ts only while one is on
  "content/outfitpergame-ui": "src/content/outfitpergame.ts",
  "content/gamestore-ui": "src/content/gamestoreUi.ts", // Store tools (toolbar in Roblox's Store tab, or the fallback tab), imported by gamestore.ts when a store view first opens
  "content/watch-ui": "src/content/watch.ts",
  "content/queuejoin-ui": "src/content/queuejoin.ts",
  "content/completion-ui": "src/content/completion.ts",
  "content/copy-universe": "src/content/copyUniverse.ts",
  "content/banned-ui": "src/content/bannedPanel.ts",
  "content/launch-notice": "src/shared/launchNotice.ts",
  "content/roblox-launch": "src/shared/robloxLaunch.ts", // game launcher (auth ticket + roblox-player:), imported by shared/launch.ts joinGame() on a Play/Join click
  "content/dock": "src/shared/dock.ts", // floating placement clear of Roblox's chat, imported by shared/inpage.ts only when something floats
  "content/tile-ui": "src/content/tileButtons.ts", // game tile hover buttons, imported by tileHover.ts on the first tile hover
  "content/motd-ui": "src/content/homeGreeting.ts",
  "content/homelayout": "src/content/homeSections.ts", // Home section order/hiding + the "Customize Home" button, loaded on every /home visit by pages/home.ts
  "content/homeplus": "src/content/homePlus.ts", // Games you develop + Edit in Studio, friends order/pinned row/wheel, Home title + width; imported by pages/home.ts while one is on
  "content/bars": "src/content/bars.ts", // sidebar modes, top-bar age group + voice ban, game card size / lock scroll; imported by global.ts while a bar.*/list.* setting is on
  "content/motd-data": "src/content/motdData.ts", // built from messages/motd.txt (scripts/motd.mjs)
  "content/quickbuy-ui": "src/content/quickBuy.ts", // Marketplace card Buy button + confirm, imported by quickBuyGate.ts on the first card hover
  "content/chat-ui": "src/content/chatRead.ts", // chat "Mark all as read" + hide unread badges, imported by coreidle.ts while a chat setting is on
  "content/roulette-ui": "src/content/roulette.ts", // Discovery Roulette banner + Simple Charts, imported by pages/discover.ts while discover.roulette / discover.simple is on
  "content/updated-ui": "src/content/gameUpdated.ts", // live "Updated 12 minutes ago" on game pages, imported by pages/game.ts while games.updatedAgo is on
  "content/overview-ui": "src/content/gameOverview.ts", // game overview strip + live stats + creator row, imported by pages/game.ts while games.overview / games.liveStats is on
  "content/gamemore-ui": "src/content/gameMore.ts", // small thumbnail, tab order, badges tab, hidden badges, top songs, all-ages notice (pages/game.ts)
  "content/psconfirm-ui": "src/content/psConfirm.ts", // confirm before a private server link launches (pages/game.ts, only when core.ts held one back)
  "content/messages-ui": "src/content/messages.ts", // clean messages view on /my/messages, imported by pages/misc.ts while messages.view is on
  "content/profilemore-ui": "src/content/profileMore.ts", // social links, Follows you, ID verification, community roles on profiles (RoValra ports), imported by pages/profile.ts
  "content/profiletools-ui": "src/content/profileTools.ts", // download picture, 3D avatar, passes, hidden experiences, community sort, avatar card, name colour (RoValra ports), imported by pages/profile.ts
  "content/status-ui": "src/content/statusBubble.ts", // status bubble on profiles and Home (RoValra port), imported by pages/profile.ts and pages/home.ts
  "content/friendorigin-ui": "src/content/friendOrigin.ts", // "Friended from ..." (RoValra port), imported by pages/profile.ts and friends.ts
  "content/invbulk-ui": "src/content/invBulk.ts", // bulk badge removal / private servers on your inventory (default OFF), imported by inventory.ts
  "content/avatarplus-ui": "src/content/avatarPlus.ts", // sticky preview, grid search/filters, R6 warning on Roblox's own editor (RoValra ports), imported by pages/avatar.ts
  "content/profileplaytime-ui": "src/content/profilePlaytime.ts", // your tracked playtime on your own profile (RoValra port), imported by pages/profile.ts
  "content/gametools-ui": "src/content/gameTools.ts", // ALT text, free badge quota, server restart/shutdown on game pages (RoValra ports), imported by pages/game.ts
  "content/rvtrade-ui": "src/content/rvTrade.ts", // RoValra trade lane: trade page tools, Send Trade / Send Robux, Plus page (coreidle.ts, pages/profile.ts, pages/game.ts)
  "content/rvnav-ui": "src/content/rvNav.ts", // RoValra trade lane: top-bar buttons, funds, age theme, imported by bars.ts
  "content/looks": "src/content/looks.ts", // full restyle of Roblox (look.*), imported by global.ts while a look is chosen
  "content/sitemisc": "src/content/sitemisc.ts", // site-wide extras (scrollbar, favicon, Google font, background, login notice, verified badge...), imported by global.ts
  "content/thumb-main": "src/content/thumbMain.ts", // PAGE world, added by sitemisc only while headshot backgrounds / profile frames are off
  "content/richlinks": "src/content/richLinks.ts", // pill links in descriptions, imported by sitemisc
  "content/presence-ui": "src/content/presenceUi.ts", // appear offline / in Studio (default OFF, asks first), imported by sitemisc
  "content/accountmisc": "src/content/accountMisc.ts", // /my/account rows + theme switcher, imported by pages/account.ts
  "content/friendarrows": "src/content/friendArrows.ts", // app-style friends row, imported by pages/home.ts
  "content/privateserver-ui": "src/content/privateServer.ts", // private server overview on /private-server/configure, imported by pages/misc.ts while servers.privatePage is on
  "content/hero-ui": "src/content/heroUnits.ts", // Marketplace hero banners (catalog.heroUnits), pages/catalog.ts
  "content/prevprice-ui": "src/content/previousPrice.ts", // previous price on item pages and off-sale cards, pages/item|bundle|catalog.ts
  "content/friendsince-ui": "src/content/friendSince.ts", // "When did they get it?", imported by itemextras.ts once friends who own it are shown
  "content/aithumb-ui": "src/content/aiThumb.ts", // "likely AI generated with Build" notice, pages/game.ts
  "content/attrs-ui": "src/content/itemAttributes.ts", // extra item attributes, pages/item.ts
  // RoValra ports, game pages (2026-12-21), each imported only while its setting is on:
  "content/gameevents-ui": "src/content/gameEvents.ts", // events tab / section
  "content/trailer-ui": "src/content/gameTrailer.ts", // trailer button + video streamer
  "content/quickoutfits-ui": "src/content/quickOutfits.ts", // quick outfits dialog
  "content/badgegrid-ui": "src/content/badgeGrid.ts", // badge List/Grid
  "content/shopwidgets-ui": "src/content/shopWidgets.ts", // in-game shop + discounts in the Store tab
  "content/passes-ui": "src/content/restrictedPasses.ts", // passes of private games, by buyhelpers.ts
  "content/privatequick-ui": "src/content/quickPlayPrivate.ts", // private servers beside Quick Play
  "content/psnew-ui": "src/content/psNew.ts", // friends allowed on a new private server
  "content/psnew-hook": "src/content/psNewHook.ts", // its PAGE-world listener, a <script> tag added only while it is on
  "content/joininfo-ui": "src/content/joinInfo.ts", // server details in the launch notice
};
// Stylesheets pulled in with @import only while their setting is on (web_accessible, never in a manifest injection):
const lazyCss = {
  "content/motion": "src/content/css/motion.css", // "Smoother animations" (ui.smoothMotion), @import-ed by global.ts
  "content/avtabs": "src/content/css/avtabs.css", // "Show all avatar editor tabs" (avatar.wrap), @import-ed by pages/avatar.ts
  "content/classicicons": "src/content/css/classicicons.css", // "Classic default place icons" (ui.classicPlaceIcons), @import-ed by global.ts
  "content/lighter": "src/content/css/lighter.css", // "Lighter visuals" (perf.lighter), @import-ed by global.ts
  "content/robuxbonus": "src/content/css/robuxbonus.css", // "Hide the Buy Robux bonus banner" (ui.hideRobuxBonus), @import-ed by global.ts
  "content/looks": "src/content/css/looks.css", // the ROXTRA looks (look.*), linked by content/looks.ts
  "content/hide": "src/content/css/hide.css", // the hide.* Cleanup switches (RoValra ports), @import-ed by global.ts while one is on
};

// Only manifest idle scripts share core's isolated world. Keep the worker, extension
// pages and dynamically imported ES modules independently executable.
const reuseCore = {
  name: "reuse-core",
  setup(build) {
    build.onLoad({ filter: /[\\\/]shared[\\\/](settingsCore|shared)\.ts$/ }, () => ({
      contents: "export const { shared, loadSettings, saveSettings, watchSettings } = globalThis.__rxCore;",
    }));
  },
};

await genDefaults(); // slim settings defaults, derived from OPTIONS (scripts/gen-defaults.mjs)

// Keep the unpacked extension at its original path so its ID and settings stay the same.
let root = process.env.RX_OUT ?? "dist";
if (!process.env.RX_OUT && fs.existsSync("dist/chrome.roxtra-updates")) {
  root = "dist-dev";
  console.log("Roxtra auto-updates are on. Building in dist-dev. Set RX_OUT=dist-dev for browser tests.");
}
for (const target of targets) {
  const out = path.join(root, target);
  if (fs.existsSync(out + ".roxtra-updates")) throw new Error("Cannot overwrite an auto-updated install.");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "icons"), { recursive: true });
  fs.mkdirSync(path.join(out, "options"), { recursive: true });
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest(target), null, 2));
  fs.mkdirSync(path.join(out, "rules"), { recursive: true });
  fs.writeFileSync(path.join(out, REGION_RULESET.path), JSON.stringify([REGION_RULE], null, 2));
  for (const s of [16, 32, 48, 128]) fs.writeFileSync(path.join(out, "icons", `${s}.png`), makeIcon(s));
  for (const file of ["options.html", "popup.html", "options.css", "playtime.html", "activity.html", "accounts.html", "switcher.html"]) {
    fs.copyFileSync(path.join("src/options", file), path.join(out, "options", file));
  }
  fs.cpSync("src/options/settings-assets", path.join(out, "options/settings-assets"), { recursive: true });
  fs.mkdirSync(path.join(out, "content"), { recursive: true });
  fs.writeFileSync(path.join(out, "content/theme.css"), theme.code);
  for (const [name, src] of Object.entries(lazyCss)) fs.writeFileSync(path.join(out, name + ".css"), (await esbuild.transform(fs.readFileSync(src, "utf8"), { loader: "css", minify: !watch })).code);

  for (const group of [
    { entryPoints: standalone, format: "iife" },
    { entryPoints: idle, format: "iife", plugins: [reuseCore] },
    { entryPoints: lazy, format: "esm", loader: { ".html": "text", ".css": "text" }, plugins: [motdPlugin] },
  ]) {
    const options = { ...group, outdir: out, bundle: true, target: "es2022", minify: !watch, legalComments: "none" };
    if (watch) await (await esbuild.context(options)).watch();
    else await esbuild.build(options);
  }
  // The ROXTRA Avatar Editor (setting avatar.studio): RoAvatar's React editor + roavatar-renderer (both GPL-3.0, see CREDITS.md) as an
  // extension page, avatar/page/index.html. Never injected anywhere: only content/avatar-app.js frames it, and only while avatar.studio is on.
  {
    const page = path.join(out, "avatar/page");
    fs.mkdirSync(page, { recursive: true });
    const options = { entryPoints: { app: "src/avatarapp/main.tsx" }, outdir: page, bundle: true, format: "iife", target: "es2022",
      jsx: "automatic", external: ["../assets/*", "/options/*"], minify: !watch, legalComments: "none", define: { "process.env.NODE_ENV": watch ? '"development"' : '"production"' }, logLevel: "error" };
    if (watch) await (await esbuild.context(options)).watch();
    else await esbuild.build(options);
    fs.copyFileSync("src/avatarapp/index.html", path.join(page, "index.html"));
    // the renderer's own worker (its generic-worker.ts, shipped inline as a string for a blob: URL, which an extension page may not start):
    // the same code as a file. This is what RoAvatar's src/renderer-worker.ts builds to, without bundling the whole renderer a second time.
    const rr = fs.readFileSync("node_modules/roavatar-renderer/dist/index.js", "utf8"), wm = /\nvar jsContent = ("(?:[^"\\]|\\.)*");\n/.exec(rr);
    if (!wm) throw new Error("roavatar-renderer: worker source not found (renderer updated?)");
    fs.writeFileSync(path.join(page, "worker.js"), JSON.parse(wm[1].replace(/\t/g, "\\t")));
    fs.copyFileSync("node_modules/roavatar-renderer/dist/thirdparty/draco/javascript/draco_decoder.js", path.join(page, "draco_decoder.js"));
    fs.cpSync("src/avatarapp/public", path.join(out, "avatar/assets"), { recursive: true });
  }
}
console.log(`built: ${targets.join(", ")}`);
