// Single source of truth for every user setting. The options page is generated
// from this list, so adding a feature = adding an entry here + reading it in a script.

export type Choice = { value: string; label: string };
export type Opt = {
  id: string;
  group: string;
  label: string;
  desc?: string;
  type: "toggle" | "select" | "color" | "range" | "textarea";
  default: boolean | string | number;
  choices?: Choice[];
  min?: number;
  max?: number;
  step?: number;
};

export const GROUPS = ["Avatar", "Games", "Items", "Trading", "Spending", "Friends", "Groups", "Profiles", "Appearance", "Layout", "Performance", "Cleanup", "Advanced"] as const;

export const OPTIONS: Opt[] = [
  // ── Avatar ──────────────────────────────────────────────
  { id: "peek.enabled", group: "Avatar", type: "toggle", default: true,
    label: "Hover preview on players",
    desc: "Hover any player's name or avatar (friends, server lists, search…) to see what they're wearing, without joining their game." },
  { id: "peek.delay", group: "Avatar", type: "range", default: 350, min: 100, max: 1000, step: 50,
    label: "Hover delay (ms)", desc: "How long to hover before the preview opens." },
  { id: "profile.inspector", group: "Avatar", type: "toggle", default: true,
    label: "Avatar Inspector on profiles",
    desc: "Full list of worn items grouped by type with prices and Limited info, plus the player's public outfits." },
  { id: "profile.prices", group: "Avatar", type: "toggle", default: true,
    label: "Show prices in the inspector", desc: "Looks up price / Limited status for worn items (one batched request)." },
  { id: "banned.profile", group: "Avatar", type: "toggle", default: true,
    label: "Profiles of banned players",
    desc: "Roblox shows a 404 for banned players. Roxtra shows their name, join date, a mock outfit (item list from their avatar) and public games instead." },

  // ── Games ───────────────────────────────────────────────
  { id: "servers.enabled", group: "Games", type: "toggle", default: true,
    label: "Server browser on game pages",
    desc: "Sort by fewest/most players or best ping, hide full servers, one-click join. Loads only when you open the Servers tab." },

  { id: "playtime.track", group: "Games", type: "toggle", default: false,
    label: "Track my playtime (local, background)",
    desc: "Checks once a minute whether you are in a Roblox game and adds the minutes to a log on this device (daily totals for 400 days). Nothing is uploaded. Needs you to be logged in to Roblox in this browser. See the Playtime page for the heatmap and top games." },
  { id: "playtime.chip", group: "Games", type: "toggle", default: true,
    label: "\"Played X h\" on game pages",
    desc: "A small chip by the game title with your tracked time in that game. Uses local data only; hidden when you have none." },
  { id: "item.insights", group: "Games", type: "toggle", default: true,
    label: "Market insights on Limited item pages",
    desc: "365-day price history, price vs RAP, trend, 30/90/365-day low/high/average and sales volume." },

  // ── Items ───────────────────────────────────────────────
  { id: "items.extras", group: "Items", type: "toggle", default: true,
    label: "\"More details\" strip on item pages",
    desc: "A compact strip under the item's price block on catalog and bundle pages. Master switch for the options below. Loads only when you scroll to it." },
  { id: "items.priceFloor", group: "Items", type: "toggle", default: true,
    label: "Price floor",
    desc: "Roblox's minimum creator price for this kind of item, and whether the item sells at the floor. Logged in only." },
  { id: "items.fee", group: "Items", type: "toggle", default: true,
    label: "Robux you receive after the 30% fee",
    desc: "What a seller keeps of the listed or resale price, plus a small box to try any price." },
  { id: "items.owned", group: "Items", type: "toggle", default: true,
    label: "Owned since / last equipped",
    desc: "On items you own: a button looks up when you got it and when you last wore it (reads your own inventory list, only when you click). Logged in only." },
  { id: "items.bundles", group: "Items", type: "toggle", default: true,
    label: "Bundles an item comes in",
    desc: "Lists the bundles that contain this item, with links and prices." },
  { id: "items.recent", group: "Items", type: "toggle", default: true,
    label: "Recently viewed items",
    desc: "Remembers the last 30 items you opened and lists them (with price changes) in the strip and on the catalog page. Stored on this device only." },

  { id: "games.subplaces", group: "Games", type: "toggle", default: true,
    label: "Subplaces tab on game pages",
    desc: "Adds a Subplaces tab listing every place of the experience (sort, search, version numbers). Loads only when you open the tab. On a subplace page it also shows a link to the main place." },
  { id: "games.bookmarks", group: "Games", type: "toggle", default: true,
    label: "Game bookmarks",
    desc: "Bookmark button and a Bookmarks list on game pages, with your own categories. Stored on this device only: no sync, no account, nothing uploaded." },
  { id: "games.badgeSort", group: "Games", type: "toggle", default: true,
    label: "Sort badges on game pages",
    desc: "A sort menu on the badge list (rarest, most won, newest, name...). Loads the full badge list only when you pick a sort." },
  { id: "games.badgeDate", group: "Games", type: "toggle", default: true,
    label: "Badge earned date",
    desc: "On badges you own, shows when you earned them. One batched request for the listed badges. Logged in only." },
  { id: "games.badgeOwnership", group: "Games", type: "toggle", default: true,
    label: "Dim badges you don't own",
    desc: "Fades the badges you have not earned yet, so the ones you have stand out. Logged in only." },
  { id: "games.botDetector", group: "Games", type: "toggle", default: false,
    label: "Bot warning on game pages",
    desc: "When a game page is open, looks at the player avatars in its fullest servers (one server-list request plus small headshots) and shows a chip if many look identical, a common sign of bots. It is only a guess, and the result is remembered for 30 minutes." },
  { id: "games.friendsPlayed", group: "Games", type: "toggle", default: true,
    label: "Friends who played",
    desc: "A chip on game pages listing which of your friends have played the experience and when. Logged in only." },

  // ── Trading ─────────────────────────────────────────────
  { id: "trades.insights", group: "Trading", type: "toggle", default: true,
    label: "Trade insights on /trades",
    desc: "Shows what each inbound trade is worth (RAP, Robux after the 30% tax) and flags lopsided ones. Read-only: it never accepts or declines anything." },
  { id: "trades.fairBand", group: "Trading", type: "range", default: 5, min: 1, max: 25, step: 1,
    label: "Fair-trade band (%)", desc: "A trade within this percentage either way counts as fair." },
  { id: "trades.rules", group: "Trading", type: "toggle", default: false,
    label: "Trade rules (auto-decline, dry run)",
    desc: "Adds a Rules tab to Trade insights. Inbound trades that break your rules are flagged \"would decline\" and written to an audit log. Nothing is declined unless you also enable live mode and confirm." },
  { id: "trades.live", group: "Trading", type: "toggle", default: false,
    label: "Trade rules: allow live declines",
    desc: "Off = dry run only. On = a \"Decline flagged trades\" button appears; it lists exactly which trades will be declined and only acts after you confirm. Never runs by itself." },
  { id: "trades.filter", group: "Trading", type: "toggle", default: true,
    label: "Search and filter trades",
    desc: "A search box and filters in the Trade insights panel: search by player, item name, item id or trade number, and filter by verdict or risk. Works on the trades already loaded; no extra requests." },
  { id: "trades.risk", group: "Trading", type: "toggle", default: true,
    label: "Trade risk score",
    desc: "Scores how risky the items you would receive are (price spikes or drops, unusual volume, RAP vs recent sales, low serials you give away) with a plain-language reason. Looks up item sales history only when you open a trade or press Score risk. Read-only." },
  { id: "trades.pills", group: "Trading", type: "toggle", default: true,
    label: "Colour pills on trade rows",
    desc: "Shows the profit/loss as a green or red pill and the risk level as a coloured pill on each trade row." },
  { id: "trades.completedDate", group: "Trading", type: "toggle", default: true,
    label: "Completed date on finished trades",
    desc: "Adds a Find completed dates button on the Completed tab. It reads your Roblox inbox and trade Robux records to find when each trade finished (the list only has the sent date). Results are remembered on this device. Read-only." },
  { id: "trades.recentItems", group: "Trading", type: "toggle", default: true,
    label: "Recent trade items on the Completed tab",
    desc: "Lists the items you most recently gave and received in completed trades; click one to filter the list to trades with it. Uses trades already loaded." },

  // ── Spending ────────────────────────────────────────────
  { id: "transactions.panel", group: "Spending", type: "toggle", default: true,
    label: "Spending panel on /transactions",
    desc: "A floating panel with spend totals, a per-day or per-month chart, date and search filters, top items, private-server subscriptions and CSV download. Loads 100 transactions when opened and more only when you click Load more. Read-only." },

  // ── Friends ─────────────────────────────────────────────
  { id: "friends.tools", group: "Friends", type: "toggle", default: true,
    label: "Friend tools on the Friends page",
    desc: "A floating panel to sort and filter inbound friend requests (name, date, mutual friends) and to pin friends locally. Read-only." },
  { id: "friends.bulkUnfriend", group: "Friends", type: "toggle", default: true,
    label: "Bulk unfriend",
    desc: "Select several friends in the panel and remove them in one go. Always asks you to confirm the exact list first; nothing is removed until you confirm." },
  { id: "friends.unfriendNotice", group: "Friends", type: "toggle", default: true,
    label: "Tell me who is no longer my friend",
    desc: "Remembers your friends list on your machine and, when you open the panel, lists people who have disappeared from it. No background checking." },

  // ── Groups ──────────────────────────────────────────────
  { id: "groups.createdDate", group: "Groups", type: "toggle", default: true,
    label: "Created date on community pages", desc: "Shows when the community was created, under the owner's name." },
  { id: "groups.placeVisits", group: "Groups", type: "toggle", default: true,
    label: "Total place visits on community pages", desc: "Adds a pill with the combined visits of the community's public games (up to 500 games)." },
  { id: "groups.fundsPill", group: "Groups", type: "toggle", default: true,
    label: "Community funds pill", desc: "If your role lets you see the community's Robux, shows the balance as a pill. Read-only." },
  { id: "groups.viewerRole", group: "Groups", type: "toggle", default: true,
    label: "Show my role on community pages", desc: "A pill with your role in the community you are looking at." },
  { id: "groups.hiddenGames", group: "Groups", type: "toggle", default: true,
    label: "Hidden games button", desc: "Lists a community's games that are not in its public games list, with sorting. Loads only when you click it." },
  { id: "groups.memberCheck", group: "Groups", type: "toggle", default: true,
    label: "Member check (flag suspicious members)", desc: "A button that scans the newest members for repeated display names and near-identical avatars and lists the likely bots. Read-only: it never bans or kicks anyone." },
  { id: "groups.bulkLeave", group: "Groups", type: "toggle", default: false,
    label: "Bulk leave communities",
    desc: "Adds a button on the communities list to leave several communities in one go. Communities you own are never listed. It shows the exact list and only acts after you confirm, one community at a time." },

  // ── Profiles ────────────────────────────────────────────
  { id: "profileExtras.enabled", group: "Profiles", type: "toggle", default: true,
    label: "\"Roxtra details\" card on profiles",
    desc: "A compact card under the profile header. Each part below can be switched off separately. Read-only, loads only when you open a profile." },
  { id: "profileExtras.friends", group: "Profiles", type: "toggle", default: true,
    label: "Friends since and mutual friends",
    desc: "How long you've been friends with this player and which friends you share (click the chip to list them). Needs you to be logged in." },
  { id: "profileExtras.notes", group: "Profiles", type: "toggle", default: true,
    label: "Private notes",
    desc: "Write a short note about another player. Stored only in this browser, never sent anywhere." },
  { id: "profileExtras.social", group: "Profiles", type: "toggle", default: true,
    label: "Social links", desc: "Shows the YouTube / Twitch / Discord / X links a player added to their profile, if any." },
  { id: "profileExtras.creator", group: "Profiles", type: "toggle", default: true,
    label: "Creator stats (playing now)",
    desc: "How many people are playing a player's experiences right now, total visits, and members of the communities they own. Up to 200 experiences, a few cached requests." },
  { id: "profileExtras.extras", group: "Profiles", type: "toggle", default: true,
    label: "Joined date, age band, most-played-together game",
    desc: "Account age from the public profile; verified age band and your most-played game together come from Roblox's own friend insights (logged in, friends only)." },

  // ── Appearance ──────────────────────────────────────────
  { id: "theme.amoled", group: "Appearance", type: "toggle", default: false,
    label: "AMOLED black (when Roblox is in dark mode)",
    desc: "Pure-black backgrounds. Switch Roblox itself to dark theme in Roblox Settings → Account Info → Theme." },
  { id: "theme.accentOn", group: "Appearance", type: "toggle", default: false, label: "Custom accent color" },
  { id: "theme.accent", group: "Appearance", type: "color", default: "#7c5cff", label: "Accent color" },
  { id: "theme.roundness", group: "Appearance", type: "select", default: "default",
    label: "Corner roundness",
    choices: [{ value: "default", label: "Roblox default" }, { value: "sharp", label: "Sharp" }, { value: "round", label: "Extra round" }] },
  { id: "theme.font", group: "Appearance", type: "select", default: "default", label: "Font",
    choices: [{ value: "default", label: "Roblox default" }, { value: "system", label: "System UI" }, { value: "mono", label: "Monospace" }] },
  { id: "layout.width", group: "Appearance", type: "range", default: 100, min: 80, max: 140, step: 5,
    label: "Page width (%)", desc: "Widen or narrow the main content column." },

  // ── Layout ──────────────────────────────────────────────
  { id: "layout.editor", group: "Layout", type: "toggle", default: true,
    label: "\"Edit layout\" button",
    desc: "A small button at the bottom-left of Roblox pages. Reorder or hide sidebar and top-bar links, add your own roblox.com links, reorder Home sections. Your layout is kept even if you turn the button off." },
  { id: "retro.header", group: "Layout", type: "toggle", default: false,
    label: "Retro: classic blue top bar", desc: "The old-school solid blue Roblox header." },
  { id: "retro.corners", group: "Layout", type: "toggle", default: false,
    label: "Retro: square corners", desc: "Removes rounded corners from cards, thumbnails, buttons and inputs." },
  { id: "retro.flat", group: "Layout", type: "toggle", default: false,
    label: "Retro: flat bordered buttons", desc: "Buttons get a 1px border, no shadow." },
  { id: "retro.font", group: "Layout", type: "toggle", default: false,
    label: "Retro: Verdana font", desc: "Classic Verdana/Tahoma text. Overrides the Appearance font choice." },
  { id: "retro.compact", group: "Layout", type: "toggle", default: false,
    label: "Retro: tighter spacing", desc: "Smaller gaps between sidebar links, cards and sections." },

  // ── Performance ─────────────────────────────────────────
  { id: "perf.reduceMotion", group: "Performance", type: "toggle", default: false,
    label: "Reduce animations", desc: "Turns off transitions and animations. Noticeably snappier on low-end machines." },
  { id: "perf.skipOffscreen", group: "Performance", type: "toggle", default: true,
    label: "Skip rendering off-screen sections",
    desc: "Uses content-visibility so the browser doesn't lay out or paint parts of long pages until you scroll to them." },
  { id: "perf.lowPowerThumbs", group: "Performance", type: "toggle", default: false,
    label: "Lazy-decode images", desc: "Decodes images asynchronously so scrolling stays smooth." },

  // ── Cleanup ─────────────────────────────────────────────
  { id: "ui.hideAds", group: "Cleanup", type: "toggle", default: true, label: "Hide ads" },
  { id: "ui.hideUpsells", group: "Cleanup", type: "toggle", default: false,
    label: "Hide Premium / verification upsell banners" },
  { id: "ui.hideChat", group: "Cleanup", type: "toggle", default: false, label: "Hide the chat window" },

  // ── Advanced ────────────────────────────────────────────
  { id: "coexist.rogold", group: "Advanced", type: "select", default: "auto",
    label: "When RoGold is also installed",
    desc: "Auto: Roxtra steps aside on features where RoGold's version is equal or better (server list, spending panel, friend tools, banned profiles) so the page never gets two competing panels. Run everything: Roxtra always runs all its features. Chrome/Brave only.",
    choices: [{ value: "auto", label: "Auto (step aside on overlapping features)" }, { value: "run", label: "Run everything" }] },
  { id: "adv.customCss", group: "Advanced", type: "textarea", default: "",
    label: "Custom CSS", desc: "Applied on every Roblox page. Stays on your machine." },
];

export type Settings = Record<string, boolean | string | number>;

export const DEFAULTS: Settings = Object.fromEntries(OPTIONS.map((o) => [o.id, o.default]));

const KEY = "roxtra.settings";

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get(KEY);
  return { ...DEFAULTS, ...((got[KEY] as Settings) ?? {}) };
}

export async function saveSettings(patch: Settings): Promise<void> {
  const cur = await loadSettings();
  await chrome.storage.local.set({ [KEY]: { ...cur, ...patch } });
}

export async function resetSettings(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

export function watchSettings(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) cb({ ...DEFAULTS, ...(changes[KEY].newValue as Settings) });
  });
}
