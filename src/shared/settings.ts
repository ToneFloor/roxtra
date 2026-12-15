// Single source of truth for every user setting. The options page is generated
// from this list, so adding a feature = adding an entry here + reading it in a script.

import { streamerOptions } from "./streamerParts";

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
  /** Options page only: id of the option this one depends on. Disabled and nested under it while that option is off. */
  parent?: string;
  /** With `parent`: the parent is a select, and this option is active only while the select has this value (or one of these). */
  parentValue?: string | string[];
  /** Options page only: "acts-on-account" changes the Roblox account (always after a confirm), "background" runs outside page loads. Presets never enable either. */
  risk?: "acts-on-account" | "background";
  /** Options page only: only does something while logged in to Roblox. */
  needs?: "login";
  /** Options page only: the Roblox page it works on, e.g. "/trades". */
  page?: string;
  /** Options page only: extra words the search matches (everyday words for what the option does). */
  keywords?: string;
};

export const GROUPS = ["Avatar", "Games", "Items", "Roblox Plus", "Trading", "Spending", "Friends", "Notifications", "Home", "Groups", "Profiles", "Search", "Appearance", "Layout", "Performance", "Cleanup", "Privacy", "Advanced"] as const;

export const OPTIONS: Opt[] = [
  // ── Avatar ──────────────────────────────────────────────
  { id: "peek.enabled", keywords: "hover preview avatar outfit wearing see what wearing clothes", group: "Avatar", type: "toggle", default: true,
    label: "Hover preview on players",
    desc: "Hover any player's name or avatar (friends, server lists, search…) to see what they're wearing, without joining their game." },
  { id: "peek.delay", parent: "peek.enabled", group: "Avatar", type: "range", default: 350, min: 100, max: 1000, step: 50,
    label: "Hover delay (ms)", desc: "How long to hover before the preview opens." },
  { id: "profile.inspector", page: "/profile", keywords: "worn items clothes accessories inspect", group: "Avatar", type: "toggle", default: true,
    label: "Avatar Inspector on profiles",
    desc: "Full list of worn items grouped by type with prices and Limited info, plus the player's public outfits." },
  { id: "profile.prices", parent: "profile.inspector", group: "Avatar", type: "toggle", default: true,
    label: "Show prices in the inspector", desc: "Looks up price / Limited status for worn items (one batched request)." },
  { id: "outfits.cost", parent: "profile.prices", group: "Avatar", type: "toggle", default: true,
    label: "Total cost of an avatar or outfit",
    desc: "Adds up the Robux value of the worn avatar (profile header) and of each outfit you open: on-sale prices plus Limiteds at their lowest resale price. Off-sale and unfindable items are counted but never priced. Needs \"Show prices\"." },
  { id: "peek.outfits", parent: "peek.enabled", group: "Avatar", type: "toggle", default: true,
    label: "\"Show outfits\" row in the hover preview",
    desc: "Adds a row to the hover card. Nothing is loaded until you click it; then one request fetches the outfit list and the first few thumbnails." },
  { id: "outfit3d.enabled", needs: "login", page: "/profile", group: "Avatar", type: "toggle", default: true,
    label: "\"View in 3D\" on profiles",
    desc: "A 3D section under the profile header shows any player's current avatar, and any saved outfit that another Roxtra panel sends to it, as a model you can turn and zoom. Needs you to be logged in (Roblox only builds 3D models for signed-in viewers). Nothing is requested until you click." },
  { id: "banned.profile", page: "/profile", group: "Avatar", type: "toggle", default: true,
    label: "Profiles of banned players",
    desc: "Roblox shows a 404 for banned players. Roxtra shows their name, join date, a mock outfit (item list from their avatar) and public games instead." },
  { id: "avatar.tools", needs: "login", page: "/my/avatar", keywords: "avatar editor outfits wear", group: "Avatar", type: "toggle", default: true,
    label: "Roxtra avatar tools on the avatar editor",
    desc: "A button on roblox.com/my/avatar opens a panel with your worn items grouped with prices, total outfit cost and Limited value, body colours and scales; your outfits with item count, cost and what would change if you wore each; and a search of the items you own by name, type and creator. Read-only. Loads nothing until you open it; outfit details load 10 at a time and owned items one page per click. Roblox's own editor is not changed." },
  { id: "avatar.wearOutfit", parent: "avatar.tools", risk: "acts-on-account", needs: "login", page: "/my/avatar", group: "Avatar", type: "toggle", default: false,
    label: "Wear outfits from the avatar tools",
    desc: "Adds a Wear button on each outfit. It lists exactly what will be taken off, put on and switched (R6/R15, colours, scales) and only changes your avatar after you confirm. Needs the avatar tools." },
  { id: "avatar.multiEquip", parent: "avatar.tools", risk: "acts-on-account", needs: "login", page: "/my/avatar", group: "Avatar", type: "toggle", default: false,
    label: "Equip multiple accessories (wear plan)",
    desc: "Adds a Wear plan tab: pick owned items, tick worn items to take off, and apply the whole list in one request so several accessories of the same type can be worn at once (up to 10 accessories and 10 layered items; Roblox refuses what it cannot wear). Confirm lists every change. Needs the avatar tools." },
  { id: "avatar.saveOutfit", parent: "avatar.tools", risk: "acts-on-account", needs: "login", page: "/my/avatar", group: "Avatar", type: "toggle", default: false,
    label: "Save and overwrite outfits from the avatar tools",
    desc: "Adds \"Save current look as new outfit\" and \"Replace with current look\" on each outfit. Both ask you to confirm after listing what will be saved or lost. Needs the avatar tools." },
  { id: "avatar.bodyAdvanced", parent: "avatar.tools", risk: "acts-on-account", needs: "login", page: "/my/avatar", group: "Avatar", type: "toggle", default: false,
    label: "Exact body scales and colours",
    desc: "Adds a Body tab: type exact scale values (within Roblox's allowed ranges) and exact body colours by hex or BrickColor number, per part or for all parts. Confirm shows the before and after. Needs the avatar tools." },

  // ── Games ───────────────────────────────────────────────
  { id: "servers.enabled", page: "/games", keywords: "server list browser ping lag region fps join", group: "Games", type: "toggle", default: true,
    label: "Server browser on game pages",
    desc: "Sort by fewest/most players, ping, fps or health, hide full / near-empty / laggy servers, min and max players, one-click join. Loads only when you open the Servers tab. Roblox allows only 3 server lookups per minute, so everything else is sorted and filtered on the servers already loaded." },
  { id: "servers.quick", parent: "servers.enabled", page: "/games", keywords: "join random smallest emptiest fullest", group: "Games", type: "toggle", default: true,
    label: "Quick join buttons next to Play",
    desc: "Random server, Join smallest, Join emptiest with at least N players, Join fullest with room. Nothing joins by itself: you click, Roxtra picks from the servers it has loaded (one server lookup if it has none yet) and opens Roblox's normal join link." },
  { id: "servers.health", parent: "servers.enabled", page: "/games", group: "Games", type: "toggle", default: true,
    label: "Server health chips",
    desc: "Colour chips and a Laggy warning on each server from the fps, ping and player count Roblox reports, plus the hide-laggy and hide-near-empty filters. Hints only: Roblox does not publish what its ping figure measures." },
  { id: "servers.recent", parent: "servers.enabled", page: "/games", group: "Games", type: "toggle", default: true,
    label: "Recent servers",
    desc: "Remembers the servers you joined from Roxtra's buttons (game, server id, time; 15 per game) on this device only, and offers Rejoin while the server still appears in the loaded list. Roblox's own Play button is not tracked." },
  { id: "servers.friends", parent: "servers.enabled", needs: "login", page: "/games", group: "Games", type: "toggle", default: true,
    label: "Mark servers with friends",
    desc: "Logged in only. Adds a Friends' servers list and marks servers that contain friends, with one extra request to Roblox's friends-in-servers list when the server browser loads. Roblox's public server list does not say who is in a server." },
  { id: "servers.private", parent: "servers.enabled", needs: "login", page: "/games", keywords: "vip private server", group: "Games", type: "toggle", default: true,
    label: "Private servers: pin and hide",
    desc: "Logged in only. A Private servers button in the server browser lists the private servers you can see on this game, with Pin (keeps it on top) and Hide. Stored on this device only; nothing changes on your Roblox account. Roblox's own private-server list is not altered." },

  { id: "playtime.track", risk: "background", needs: "login", keywords: "time played hours tracker stats", group: "Games", type: "toggle", default: false,
    label: "Track my playtime (local, background)",
    desc: "Checks once a minute whether you are in a Roblox game and adds the minutes to a log on this device (daily totals for 400 days). Nothing is uploaded. Needs you to be logged in to Roblox in this browser. See the Playtime page for the heatmap and top games." },
  { id: "playtime.chip", keywords: "hours played time", group: "Games", type: "toggle", default: true,
    label: "\"Played X h\" on game pages",
    desc: "A small chip by the game title with your tracked time in that game. Uses local data only; hidden when you have none." },
  { id: "item.insights", page: "/catalog", keywords: "price history rap chart limited value", group: "Games", type: "toggle", default: true,
    label: "Market insights on Limited item pages",
    desc: "365-day price history, price vs RAP, trend, 30/90/365-day low/high/average and sales volume." },

  // ── Items ───────────────────────────────────────────────
  { id: "items.extras", page: "/catalog", group: "Items", type: "toggle", default: true,
    label: "\"More details\" strip on item pages",
    desc: "A compact strip under the item's price block on catalog and bundle pages. Master switch for the options below. Loads only when you scroll to it." },
  { id: "items.priceFloor", parent: "items.extras", needs: "login", page: "/catalog", group: "Items", type: "toggle", default: true,
    label: "Price floor",
    desc: "Roblox's minimum creator price for this kind of item, and whether the item sells at the floor. Logged in only." },
  { id: "items.fee", parent: "items.extras", page: "/catalog", keywords: "tax cut seller 30 percent", group: "Items", type: "toggle", default: true,
    label: "Robux you receive after the 30% fee",
    desc: "What a seller keeps of the listed or resale price, plus a small box to try any price." },
  { id: "items.owned", parent: "items.extras", needs: "login", page: "/catalog", group: "Items", type: "toggle", default: true,
    label: "Owned since / last equipped",
    desc: "On items you own: a button looks up when you got it and when you last wore it (reads your own inventory list, only when you click). Logged in only." },
  { id: "items.bundles", parent: "items.extras", page: "/catalog", group: "Items", type: "toggle", default: true,
    label: "Bundles an item comes in",
    desc: "Lists the bundles that contain this item, with links and prices." },
  { id: "item3d.enabled", needs: "login", page: "/catalog", keywords: "3d model view rotate", group: "Items", type: "toggle", default: true,
    label: "3D preview button on item pages",
    desc: "A 3D button on the item thumbnail shows the item worn on a plain mannequin or on your own avatar. Needs you to be logged in. Roblox builds the model on request and limits how often, so nothing is built until you click, and each combination is built once per visit." },
  { id: "item3d.on", parent: "item3d.enabled", group: "Items", type: "select", default: "mannequin",
    label: "Show the 3D preview on",
    desc: "Mannequin: a plain grey avatar. My avatar: what you are wearing now, with this item replacing the worn item of the same kind. You can switch in the preview too.",
    choices: [{ value: "mannequin", label: "A plain mannequin" }, { value: "me", label: "My own avatar" }] },
  { id: "items.recent", parent: "items.extras", page: "/catalog", group: "Items", type: "toggle", default: true,
    label: "Recently viewed items",
    desc: "Remembers the last 30 items you opened and lists them (with price changes) in the strip and on the catalog page. Stored on this device only." },
  { id: "inventory.panel", page: "/inventory", keywords: "items sort rap value csv", group: "Items", type: "toggle", default: true,
    label: "Roxtra inventory and favorites panel",
    desc: "A button under the title of inventory and favorites pages opens a faster searchable grid: sort by name, date, price or RAP, Limited-only filter, acquired dates, total RAP of your limiteds and CSV export. Roblox's own page is not changed. Loads 100 items on click and more only on Load more. Read-only." },
  { id: "inventory.archive", parent: "inventory.panel", page: "/inventory", group: "Items", type: "toggle", default: true,
    label: "Archive items in the Roxtra inventory grid",
    desc: "Hide items you do not care about from Roxtra's inventory grid, with a Show archived switch. Stored on this device only; Roblox is not told and nothing is changed on your account." },
  { id: "inventory.unfavorite", parent: "inventory.panel", risk: "acts-on-account", needs: "login", page: "/favorites", keywords: "favourite remove", group: "Items", type: "toggle", default: false,
    label: "Unfavorite from the favorites grid",
    desc: "Adds an Unfavorite button on each item in Roxtra's favorites grid (your own favorites only). It asks to confirm every item and only then removes it from your Roblox favorites." },

  // ── purchase and visibility helpers (src/content/buyhelpers.ts) ──
  { id: "buy.balanceAfter", keywords: "robux left afford purchase buy", group: "Items", type: "toggle", default: true,
    label: "Balance after purchase",
    desc: "When Roblox's purchase confirmation opens, adds \"Balance after: R$ X\" under the price, or a red warning with how many Robux you are short when the price is above your balance. It only reads the dialog: it never clicks Buy or Confirm." },
  { id: "buy.plusPrice", parent: "buy.balanceAfter", group: "Items", type: "toggle", default: true,
    label: "Show the Plus price in the purchase dialog",
    desc: "Adds \"With Plus: R$ X\" and the balance you would have with it, using the tier from the Roblox Plus settings. Not shown for resale prices, items over 1,000,000 Robux, or when the dialog already shows a Plus discount. Needs \"Balance after purchase\"." },
  { id: "items.hidden", group: "Items", type: "toggle", default: true,
    label: "Hidden and moderated items: show public details",
    desc: "When Roblox answers an item page with \"Page not found\", adds a card with what Roblox's public records still say: name, creator, type, created and updated dates, last known price and picture (if not removed). One to three requests, only on such pages." },
  { id: "games.paidPrice", group: "Games", type: "toggle", default: true,
    label: "Price on paid-access experience cards",
    desc: "Shows the Robux price of paid-access experiences on their card on Charts, Discover and Home. Cards are looked up only as they scroll into view, up to 50 per request, and remembered for 10 minutes. Experiences you can already play get no tag." },
  { id: "games.restricted", group: "Games", type: "toggle", default: true,
    label: "Restricted and private experiences: show public details",
    desc: "When Roblox says an experience is not accessible (unrated, under review, private), adds a card with its public records: name, creator, status, created and updated dates, visits, root place. It does not open or play the experience." },

  // ── Roblox Plus ─────────────────────────────────────────
  { id: "plus.tier", keywords: "premium subscription discount", group: "Roblox Plus", type: "select", default: "auto",
    label: "My Roblox Plus discount",
    desc: "Shows the with-Plus price on item pages, the catalog and the avatar shop. Roblox only tells Roxtra whether you have Plus, not your tier: Auto uses the percentage Roblox sends for an item if it sends one, otherwise assumes 10%. Set 10% (first two months) or 20% (third month on) to be exact. Each browser profile has its own setting, so family members can differ. Resold limiteds, free items and items over 1,000,000 Robux get no discount. The rounding of odd prices is an unverified guess (rounded down).",
    choices: [{ value: "auto", label: "Auto (10% assumed unless Roblox says)" }, { value: "10", label: "10% (first two months)" }, { value: "20", label: "20% (third month onward)" }, { value: "off", label: "Off (never show Plus prices)" }] },
  { id: "plus.showFor", keywords: "premium subscription", group: "Roblox Plus", type: "select", default: "member",
    label: "Show Plus prices",
    desc: "Only when I have Plus: checked once per tab session through your profile, nothing is shown without Plus. Always: show what Plus would cost even without a subscription.",
    choices: [{ value: "member", label: "Only when I have Plus" }, { value: "always", label: "Always show what Plus would cost" }] },

  { id: "games.subplaces", keywords: "places teleports", group: "Games", type: "toggle", default: true,
    label: "Subplaces tab on game pages",
    desc: "Adds a Subplaces tab listing every place of the experience (sort, search, version numbers). Loads only when you open the tab. On a subplace page it also shows a link to the main place." },
  { id: "games.bookmarks", keywords: "save favourite", group: "Games", type: "toggle", default: true,
    label: "Game bookmarks",
    desc: "Bookmark button and a Bookmarks list on game pages, with your own categories. Stored on this device only: no sync, no account, nothing uploaded." },
  { id: "games.badgeSort", group: "Games", type: "toggle", default: true,
    label: "Sort badges on game pages",
    desc: "A sort menu on the badge list (rarest, most won, newest, name...). Loads the full badge list only when you pick a sort." },
  { id: "games.badgeDate", needs: "login", group: "Games", type: "toggle", default: true,
    label: "Badge earned date",
    desc: "On badges you own, shows when you earned them. One batched request for the listed badges. Logged in only." },
  { id: "games.badgeOwnership", needs: "login", group: "Games", type: "toggle", default: true,
    label: "Dim badges you don't own",
    desc: "Fades the badges you have not earned yet, so the ones you have stand out. Logged in only." },
  { id: "games.botDetector", keywords: "bots fake players", group: "Games", type: "toggle", default: false,
    label: "Bot warning on game pages",
    desc: "When a game page is open, looks at the player avatars in its fullest servers (one server-list request plus small headshots) and shows a chip if many look identical, a common sign of bots. It is only a guess, and the result is remembered for 30 minutes." },
  { id: "games.friendsPlayed", needs: "login", group: "Games", type: "toggle", default: true,
    label: "Friends who played",
    desc: "A chip on game pages listing which of your friends have played the experience and when. Logged in only." },
  { id: "discover.roulette", page: "/charts", keywords: "random surprise pick game", group: "Games", type: "toggle", default: true,
    label: "Discovery roulette (Surprise me)",
    desc: "A Surprise me button on the Charts and Discover pages picks a random experience from Roblox's lists, with filters for players and rating and options to skip experiences you bookmarked, already played (needs playtime tracking) or hid. It shows a preview with Reroll and Open and never joins anything by itself. Roblox's lists are fetched only when you click." },
  { id: "discover.playlists", group: "Games", type: "toggle", default: true,
    label: "Local playlists",
    desc: "Make your own lists of experiences with a name, order and notes. Add from a game page or a Charts card, browse them in a Playlists window, and import or export them as a JSON file. Stored on this device only; nothing is uploaded and your Roblox account is not touched." },
  { id: "discover.chartTools", page: "/charts", group: "Games", type: "toggle", default: true,
    label: "Sort and filter chart cards",
    desc: "A bar on Charts and Discover to sort the cards already on the page by players, rating or name and to filter them by name, minimum players and minimum rating. Works on what is loaded; no extra requests." },
  { id: "discover.hide", page: "/charts", keywords: "hide remove games charts", group: "Games", type: "toggle", default: true,
    label: "Hide experiences from Charts",
    desc: "A small X on each chart card hides that experience from the page, with a Hidden list to bring them back. Stored on this device only; Roblox is not told, so this does not change what Roblox recommends." },
  { id: "discover.likeRatio", page: "/charts", group: "Games", type: "toggle", default: true,
    label: "Exact like ratio on chart cards",
    desc: "Hover a card's rating to see the exact percentage and vote counts, and cards that show no rating get one. Looks up votes in batches of 100, only for cards that scroll into view, and remembers them for 10 minutes." },
  { id: "events.panel", page: "/games", keywords: "calendar upcoming", group: "Games", type: "toggle", default: true,
    label: "Events list on game pages",
    desc: "An Events button on game pages lists the experience's current and upcoming events with how many people are going, start times in your time zone, and an Add to calendar button that downloads an .ics file. Loads only when you click." },
  { id: "events.reminders", parent: "events.panel", group: "Games", type: "toggle", default: true,
    label: "Event reminders (saved list)",
    desc: "A Remind me button on each event saves it to a reminder list on this device. This only stores the list; it does not send notifications." },
  { id: "events.reminderLead", parent: "events.reminders", group: "Games", type: "select", default: "15",
    label: "Remind me this long before",
    desc: "Minutes before an event starts that a saved reminder is due. Also used as the alarm in the .ics file.",
    choices: [{ value: "5", label: "5 minutes" }, { value: "15", label: "15 minutes" }, { value: "30", label: "30 minutes" }, { value: "60", label: "1 hour" }] },

  { id: "store.passes", page: "/games", keywords: "game pass passes developer products store price shop robux", group: "Games", type: "toggle", default: true,
    label: "Store tools tab on game pages (passes and developer products)",
    desc: "Adds a Store tools tab listing every game pass of the experience (price, owned, on sale, with-Plus price) and, on click, its developer products, with search and sorting by price or name. Nothing is requested until you open the tab. Read-only." },
  { id: "store.saleFilter", parent: "store.passes", page: "/games", keywords: "sale discount off sale", group: "Games", type: "toggle", default: true,
    label: "Sale filter on passes and products",
    desc: "A filter to show on-sale, off-sale, discounted-for-you or owned items. Starts on On sale, like Roblox's own store. Works on the items already loaded; no extra requests." },
  { id: "store.spent", needs: "login", page: "/games", keywords: "spent total robux purchases history", group: "Games", type: "toggle", default: true,
    label: "Total you spent in this game",
    desc: "A button in the Store tools tab adds up the Robux you paid for this experience, from your purchase history (5 pages of 100 purchases per click, up to 2,000). Loaded only when you click. Read-only." },
  { id: "store.privateServers", needs: "login", page: "/games", keywords: "private vip server invite link renew subscription", group: "Games", type: "toggle", default: true,
    label: "Your private servers: renewal and Copy invite link",
    desc: "Lists the private servers you own on this experience with whether they are active, when they renew and for how much, and a Copy invite link button. Loaded only when you click. Read-only. Roblox does not list private servers you only joined." },
  { id: "store.psRegen", parent: "store.privateServers", risk: "acts-on-account", needs: "login", page: "/games", keywords: "regenerate new link reset invite", group: "Games", type: "toggle", default: false,
    label: "Regenerate private-server invite link",
    desc: "Adds a Regenerate link button on your private servers. After you confirm, Roblox creates a new invite link and the old one stops working for everyone who has it." },

  // ── Trading ─────────────────────────────────────────────
  { id: "trades.insights", needs: "login", page: "/trades", keywords: "trade value rap fair lopsided win loss", group: "Trading", type: "toggle", default: true,
    label: "Trade insights on /trades",
    desc: "Shows what each inbound trade is worth (RAP, Robux after the 30% tax) and flags lopsided ones. Read-only: it never accepts or declines anything." },
  { id: "trades.fairBand", parent: "trades.insights", page: "/trades", group: "Trading", type: "range", default: 5, min: 1, max: 25, step: 1,
    label: "Fair-trade band (%)", desc: "A trade within this percentage either way counts as fair." },
  { id: "trades.rules", parent: "trades.insights", needs: "login", page: "/trades", keywords: "auto decline automatic filter", group: "Trading", type: "toggle", default: false,
    label: "Trade rules (auto-decline, dry run)",
    desc: "Adds a Rules tab to Trade insights. Inbound trades that break your rules are flagged \"would decline\" and written to an audit log. Nothing is declined unless you also enable live mode and confirm." },
  { id: "trades.live", parent: "trades.rules", risk: "acts-on-account", needs: "login", page: "/trades", keywords: "auto decline automatic", group: "Trading", type: "toggle", default: false,
    label: "Trade rules: allow live declines",
    desc: "Off = dry run only. On = a \"Decline flagged trades\" button appears; it lists exactly which trades will be declined and only acts after you confirm. Never runs by itself." },
  { id: "trades.filter", parent: "trades.insights", page: "/trades", group: "Trading", type: "toggle", default: true,
    label: "Search and filter trades",
    desc: "A search box and filters in the Trade insights panel: search by player, item name, item id or trade number, and filter by verdict or risk. Works on the trades already loaded; no extra requests." },
  { id: "trades.risk", parent: "trades.insights", page: "/trades", group: "Trading", type: "toggle", default: true,
    label: "Trade risk score",
    desc: "Scores how risky the items you would receive are (price spikes or drops, unusual volume, RAP vs recent sales, low serials you give away) with a plain-language reason. Looks up item sales history only when you open a trade or press Score risk. Read-only." },
  { id: "trades.pills", parent: "trades.insights", page: "/trades", group: "Trading", type: "toggle", default: true,
    label: "Colour pills on trade rows",
    desc: "Shows the profit/loss as a green or red pill and the risk level as a coloured pill on each trade row." },
  { id: "trades.completedDate", parent: "trades.insights", page: "/trades", group: "Trading", type: "toggle", default: true,
    label: "Completed date on finished trades",
    desc: "Adds a Find completed dates button on the Completed tab. It reads your Roblox inbox and trade Robux records to find when each trade finished (the list only has the sent date). Results are remembered on this device. Read-only." },
  { id: "trades.recentItems", parent: "trades.insights", page: "/trades", group: "Trading", type: "toggle", default: true,
    label: "Recent trade items on the Completed tab",
    desc: "Lists the items you most recently gave and received in completed trades; click one to filter the list to trades with it. Uses trades already loaded." },
  { id: "trades.rolimons", parent: "trades.insights", page: "/trades", keywords: "value demand trend projected", group: "Trading", type: "toggle", default: true,
    label: "Rolimons values in trades",
    desc: "Adds Rolimons Value next to RAP for each side of a trade, demand and trend in the opened trade, a Projected warning, and an Open on Rolimons link. The first time you open Trade insights, Roxtra downloads Rolimons' public item list (about 60 KB compressed) through its background worker, at most once every 10 minutes, and keeps it on this device. Nothing about you or your trades is sent to Rolimons. Off = RAP only and no request to Rolimons." },
  { id: "trades.valueBasis", parent: "trades.insights", page: "/trades", group: "Trading", type: "select", default: "value",
    label: "Judge trades by",
    desc: "Which number decides win, fair or lopsided. Value uses Rolimons Value, or its RAP for items it does not value, or Roblox RAP for items it does not list. Both totals are always shown when Rolimons is on. If Rolimons cannot be reached the trade falls back to RAP.",
    choices: [{ value: "value", label: "Rolimons Value (RAP where there is no Value)" }, { value: "rap", label: "RAP" }] },

  // ── Spending ────────────────────────────────────────────
  { id: "transactions.panel", needs: "login", page: "/transactions", group: "Spending", type: "toggle", default: true,
    label: "Spending panel on /transactions",
    desc: "A floating panel with spend totals, a per-day or per-month chart, date and search filters, top items, private-server subscriptions and CSV download. Loads 100 transactions when opened and more only when you click Load more. Read-only." },

  // ── Friends ─────────────────────────────────────────────
  { id: "friends.tools", needs: "login", page: "/friends", keywords: "requests sort pin", group: "Friends", type: "toggle", default: true,
    label: "Friend tools on the Friends page",
    desc: "A floating panel to sort and filter inbound friend requests (name, date, mutual friends) and to pin friends locally. Read-only." },
  { id: "friends.bulkUnfriend", parent: "friends.tools", risk: "acts-on-account", needs: "login", page: "/friends", keywords: "remove delete many friends cleanup", group: "Friends", type: "toggle", default: false,
    label: "Bulk unfriend",
    desc: "Select several friends in the panel and remove them in one go. Always asks you to confirm the exact list first; nothing is removed until you confirm." },
  { id: "friends.unfriendNotice", parent: "friends.tools", needs: "login", page: "/friends", keywords: "who removed me unfriended lost friend", group: "Friends", type: "toggle", default: true,
    label: "Tell me who is no longer my friend",
    desc: "Remembers your friends list on your machine and, when you open the panel, lists people who have disappeared from it. No background checking." },
  { id: "tags.profile", page: "/profile", keywords: "badges chips labels", group: "Friends", type: "toggle", default: true,
    label: "User tags on profiles",
    desc: "Small chips under a player's name on their profile: Roblox Staff, Video Star, Verified, Roblox Plus, Banned, New account, Veteran, mutual friends and your own categories. Public Roblox data only, looked up once per player per day. The toggles below choose which kinds show up, on profiles and in the friend tools." },
  { id: "tags.panel", parent: "friends.tools", page: "/friends", group: "Friends", type: "toggle", default: true,
    label: "Tags and categories in the friend tools",
    desc: "Chips on every friend and friend request, filter and group the lists by tag, put verified people, staff and Video Stars first in requests, and file friends into your own categories (Family, Best friend...). Tags are looked up only for the people on screen, in batches." },
  { id: "tags.staff", group: "Friends", type: "toggle", default: true,
    label: "Tag: Roblox Staff",
    desc: "Shown for members of Roblox's official staff group (\"Official Group of Roblox\"). Roblox's own admin flag is empty for staff, so membership is the only public signal; it is not proof of current employment." },
  { id: "tags.star", group: "Friends", type: "toggle", default: true,
    label: "Tag: Video Star",
    desc: "Shown for members of the \"Roblox Video Stars\" group, Roblox's program for video creators (YouTubers)." },
  { id: "tags.verified", group: "Friends", type: "toggle", default: true, label: "Tag: Verified", desc: "Has Roblox's verified badge." },
  { id: "tags.plus", group: "Friends", type: "toggle", default: true, label: "Tag: Roblox Plus", desc: "Has a Roblox Plus subscription." },
  { id: "tags.banned", group: "Friends", type: "toggle", default: true, label: "Tag: Banned", desc: "Banned accounts, on requests and on the profile page of a banned player." },
  { id: "tags.new", group: "Friends", type: "toggle", default: true, label: "Tag: New account", desc: "Account younger than 30 days. Needs the account's creation date: always on profiles; in the friend tools only while logged in." },
  { id: "tags.veteran", group: "Friends", type: "toggle", default: true, label: "Tag: Veteran", desc: "Account 10 or more years old. Same data as New account." },
  { id: "tags.friend", needs: "login", group: "Friends", type: "toggle", default: true, label: "Tag: Friend", desc: "On a profile, shows that you are friends. Logged in only." },
  { id: "tags.mutual", group: "Friends", type: "toggle", default: true, label: "Tag: mutual friends", desc: "How many friends you share (profiles and friend requests)." },
  { id: "tags.custom", group: "Friends", type: "toggle", default: true, label: "Tag: your own categories", desc: "Show the categories you made (stored on this device only)." },

  // ── Home (src/content/home.ts, logged-in Home page) ─────
  { id: "home.usernames", page: "/home", group: "Home", type: "toggle", default: true,
    label: "@username under friends' names",
    desc: "Shows each friend's @username under their display name in the Home friends row. One friends-list request, made once when the row scrolls into view." },
  { id: "home.status", needs: "login", page: "/home", group: "Home", type: "toggle", default: true,
    label: "Friend status text (game, Studio, last online)",
    desc: "Under each friend: the game they are playing, Studio, Online, or how long ago they were last online. One batched presence request, made once when the row scrolls into view; no refreshing in the background." },
  { id: "home.rows", page: "/home", group: "Home", type: "select", default: "1",
    label: "Friends row layout",
    desc: "One scrolling row (Roblox default), two rows that scroll together, or every friend in wrapped rows with no sideways scrolling.",
    choices: [{ value: "1", label: "One row (default)" }, { value: "2", label: "Two rows, scroll together" }, { value: "wrap", label: "All rows, no scrolling" }] },
  { id: "home.pins", page: "/home", keywords: "star favourite friends", group: "Home", type: "toggle", default: true,
    label: "Pinned friends first",
    desc: "A star on each friend tile pins them to the front of the row. The same pins as the Friends page tools; stored on this device only." },
  { id: "home.playing", needs: "login", page: "/home", group: "Home", type: "toggle", default: true,
    label: "Who's playing what",
    desc: "A panel under the friends row that groups friends who are in a game by game, each with a Join button that opens the Roblox app on their server. It only shows a Join button when Roblox shares the server; nothing joins until you click." },
  { id: "home.privacy", risk: "acts-on-account", needs: "login", page: "/home", keywords: "who can join online status privacy", group: "Home", type: "toggle", default: false,
    label: "Quick privacy buttons (changes your account settings)",
    desc: "Two buttons under the friends row: who can join you in experiences, and who can see your online status. Picking an option shows exactly what will change and only changes your Roblox account after you confirm. Nothing is requested until you click a button." },
  { id: "home.develop", page: "/home", group: "Home", type: "toggle", default: true,
    label: "Games you develop",
    desc: "A collapsed row of your own public experiences with icon and visits. Loads only when you open it." },
  { id: "home.playtime", page: "/home", group: "Home", type: "toggle", default: true,
    label: "Playtime summary strip",
    desc: "Today, 7-day and 30-day play time and your top games, from the local Playtime log. Shown only after Playtime tracking (Games settings) has recorded something; the data never leaves this device." },

  // ── Groups ──────────────────────────────────────────────
  { id: "groups.createdDate", page: "/communities", group: "Groups", type: "toggle", default: true,
    label: "Created date on community pages", desc: "Shows when the community was created, under the owner's name." },
  { id: "groups.placeVisits", page: "/communities", group: "Groups", type: "toggle", default: true,
    label: "Total place visits on community pages", desc: "Adds a pill with the combined visits of the community's public games (up to 500 games)." },
  { id: "groups.fundsPill", needs: "login", page: "/communities", group: "Groups", type: "toggle", default: true,
    label: "Community funds pill", desc: "If your role lets you see the community's Robux, shows the balance as a pill. Read-only." },
  { id: "groups.viewerRole", page: "/communities", group: "Groups", type: "toggle", default: true,
    label: "Show my role on community pages", desc: "A pill with your role in the community you are looking at." },
  { id: "groups.hiddenGames", page: "/communities", group: "Groups", type: "toggle", default: true,
    label: "Hidden games button", desc: "Lists a community's games that are not in its public games list, with sorting. Loads only when you click it." },
  { id: "groups.memberCheck", page: "/communities", keywords: "bots scan members", group: "Groups", type: "toggle", default: true,
    label: "Member check (flag suspicious members)", desc: "A button that scans the newest members for repeated display names and near-identical avatars and lists the likely bots. Read-only: it never bans or kicks anyone." },
  { id: "groups.bulkLeave", risk: "acts-on-account", needs: "login", page: "/communities", keywords: "leave many groups communities cleanup", group: "Groups", type: "toggle", default: false,
    label: "Bulk leave communities",
    desc: "Adds a button on the communities list to leave several communities in one go. Communities you own are never listed. It shows the exact list and only acts after you confirm, one community at a time." },

  // ── Profiles ────────────────────────────────────────────
  { id: "profileExtras.enabled", page: "/profile", group: "Profiles", type: "toggle", default: true,
    label: "\"Roxtra details\" card on profiles",
    desc: "A compact card under the profile header. Each part below can be switched off separately. Read-only, loads only when you open a profile." },
  { id: "profileExtras.friends", parent: "profileExtras.enabled", group: "Profiles", type: "toggle", default: true,
    label: "Friends since and mutual friends",
    desc: "How long you've been friends with this player and which friends you share (click the chip to list them). Needs you to be logged in." },
  { id: "profileExtras.notes", parent: "profileExtras.enabled", keywords: "notes private", group: "Profiles", type: "toggle", default: true,
    label: "Private notes",
    desc: "Write a short note about another player. Stored only in this browser, never sent anywhere." },
  { id: "profileExtras.social", parent: "profileExtras.enabled", group: "Profiles", type: "toggle", default: true,
    label: "Social links", desc: "Shows the YouTube / Twitch / Discord / X links a player added to their profile, if any." },
  { id: "profileExtras.creator", parent: "profileExtras.enabled", group: "Profiles", type: "toggle", default: true,
    label: "Creator stats (playing now)",
    desc: "How many people are playing a player's experiences right now, total visits, and members of the communities they own. Up to 200 experiences, a few cached requests." },
  { id: "profileExtras.extras", parent: "profileExtras.enabled", group: "Profiles", type: "toggle", default: true,
    label: "Joined date, age band, most-played-together game",
    desc: "Account age from the public profile; verified age band and your most-played game together come from Roblox's own friend insights (logged in, friends only)." },

  // ── Search (src/content/powersearch.ts) ─────────────────
  { id: "search.enabled", keywords: "find quick search command palette", group: "Search", type: "toggle", default: true,
    label: "Power Search",
    desc: "A fast search window for Roblox: users, experiences, marketplace items, communities, pages and your own recent items, in one box. Prefixes: @ users, # experiences, $ items, & communities, > pages and commands; paste a number or a roblox.com link to open it. Costs nothing until you open it." },
  { id: "search.shortcut", parent: "search.enabled", keywords: "keyboard hotkey", group: "Search", type: "select", default: "ctrl+k",
    label: "Power Search shortcut",
    desc: "Works anywhere on Roblox, also while typing in a box. Plain keys never open it, so typing is never taken over.",
    choices: [{ value: "ctrl+k", label: "Ctrl+K (Cmd+K on Mac)" }, { value: "alt+k", label: "Alt+K" }, { value: "ctrl+/", label: "Ctrl+/ (Cmd+/ on Mac)" }, { value: "off", label: "Off (use the button only)" }] },
  { id: "search.button", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Search button in the top bar", desc: "A small magnifier button next to your account icons that opens Power Search." },
  { id: "search.users", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Search users", desc: "Exact @username lookup first, then name matches. One request each per search." },
  { id: "search.games", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Search experiences", desc: "Roblox's own experience search, without the ads." },
  { id: "search.items", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Search marketplace items", desc: "Items and bundles with creator and price. Roblox allows only about 12 of these a minute, so Roxtra spaces them out." },
  { id: "search.groups", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Search communities", desc: "Communities by name, with member counts." },
  { id: "search.local", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Pages, bookmarks and recently viewed",
    desc: "Also search Roblox pages and Roxtra's own pages, your bookmarked experiences and the items you viewed recently. Read from this device only; nothing is requested for them." },
  { id: "search.history", parent: "search.enabled", group: "Search", type: "toggle", default: true,
    label: "Remember recent searches",
    desc: "Keeps your last 50 searches on this device only. Turn this off to stop saving them (clear them any time with > clear in Power Search)." },

  // ── Appearance ──────────────────────────────────────────
  { id: "theme.amoled", keywords: "dark black night oled", group: "Appearance", type: "toggle", default: false,
    label: "AMOLED black (when Roblox is in dark mode)",
    desc: "Pure-black backgrounds. Switch Roblox itself to dark theme in Roblox Settings → Account Info → Theme." },
  { id: "theme.accentOn", keywords: "colour color highlight", group: "Appearance", type: "toggle", default: false, label: "Custom accent color", desc: "Tints Roblox's highlight colour (buttons, links, switches) with your own colour. Pick the colour below." },
  { id: "theme.accent", parent: "theme.accentOn", keywords: "colour color highlight", group: "Appearance", type: "color", default: "#7c5cff", label: "Accent color", desc: "The colour to use. Needs the switch above to be on." },
  { id: "theme.roundness", keywords: "corners round square", group: "Appearance", type: "select", default: "default",
    label: "Corner roundness", desc: "Make the corners of cards and buttons sharper or rounder than Roblox's.",
    choices: [{ value: "default", label: "Roblox default" }, { value: "sharp", label: "Sharp" }, { value: "round", label: "Extra round" }] },
  { id: "theme.font", keywords: "typeface text", group: "Appearance", type: "select", default: "default", label: "Font", desc: "Change the text font used on Roblox pages.",
    choices: [{ value: "default", label: "Roblox default" }, { value: "system", label: "System UI" }, { value: "mono", label: "Monospace" }] },
  { id: "layout.width", keywords: "wide narrow page size", group: "Appearance", type: "range", default: 100, min: 80, max: 140, step: 5,
    label: "Page width (%)", desc: "Widen or narrow the main content column." },

  // ── Layout ──────────────────────────────────────────────
  { id: "layout.editor", keywords: "sidebar links reorder hide menu", group: "Layout", type: "toggle", default: true,
    label: "\"Edit layout\" button",
    desc: "A small button at the bottom-left of Roblox pages. Reorder or hide sidebar and top-bar links, add your own roblox.com links, reorder Home sections. Your layout is kept even if you turn the button off." },
  { id: "retro.header", keywords: "old classic blue", group: "Layout", type: "toggle", default: false,
    label: "Retro: classic blue top bar", desc: "The old-school solid blue Roblox header." },
  { id: "retro.corners", group: "Layout", type: "toggle", default: false,
    label: "Retro: square corners", desc: "Removes rounded corners from cards, thumbnails, buttons and inputs." },
  { id: "retro.flat", group: "Layout", type: "toggle", default: false,
    label: "Retro: flat bordered buttons", desc: "Buttons get a 1px border, no shadow." },
  { id: "retro.font", keywords: "old classic verdana", group: "Layout", type: "toggle", default: false,
    label: "Retro: Verdana font", desc: "Classic Verdana/Tahoma text. Overrides the Appearance font choice." },
  { id: "retro.compact", group: "Layout", type: "toggle", default: false,
    label: "Retro: tighter spacing", desc: "Smaller gaps between sidebar links, cards and sections." },

  // ── Performance ─────────────────────────────────────────
  { id: "perf.reduceMotion", keywords: "animations slow computer faster", group: "Performance", type: "toggle", default: false,
    label: "Reduce animations", desc: "Turns off transitions and animations. Noticeably snappier on low-end machines." },
  { id: "perf.skipOffscreen", keywords: "faster speed lag slow computer", group: "Performance", type: "toggle", default: true,
    label: "Skip rendering off-screen sections",
    desc: "Uses content-visibility so the browser doesn't lay out or paint parts of long pages until you scroll to them." },
  { id: "perf.lowPowerThumbs", keywords: "faster speed images laptop battery", group: "Performance", type: "toggle", default: false,
    label: "Lazy-decode images", desc: "Decodes images asynchronously so scrolling stays smooth." },

  // ── Cleanup ─────────────────────────────────────────────
  { id: "ui.hideAds", keywords: "advertisement banner remove block", group: "Cleanup", type: "toggle", default: true, label: "Hide ads", desc: "Removes the advertisement banners and boxes Roblox shows on pages." },
  { id: "ui.hideUpsells", keywords: "premium popup banner remove nag", group: "Cleanup", type: "toggle", default: false,
    label: "Hide Premium / verification upsell banners", desc: "Removes the banners that ask you to get Premium or verify your account." },
  { id: "ui.hideChat", keywords: "message remove", group: "Cleanup", type: "toggle", default: false, label: "Hide the chat window", desc: "Hides the chat box in the bottom-right corner of Roblox pages." },

  // ── Notifications (src/background/notify.ts; all OFF, all local, browser notifications) ──
  { id: "notify.friends", risk: "background", needs: "login", keywords: "alert popup friend online playing", group: "Notifications", type: "toggle", default: false,
    label: "Friend activity notifications (background)",
    desc: "A pop-up when a friend you picked, or a pinned friend, starts a game (or comes online, see below). Clicking it opens the game's page; nothing ever joins for you. Uses the same once-a-minute presence check as Playtime tracking (up to 50 friends in one request), so it adds no second timer. Needs you to be logged in to Roblox in this browser. Every event is also kept in a local activity log (500 rows, 30 days) on the Activity page. Nothing is uploaded." },
  { id: "notify.friendsPinned", parent: "notify.friends", group: "Notifications", type: "toggle", default: true,
    label: "Include pinned friends",
    desc: "Watch the friends you pinned in the Friends tools, plus the ones you choose on the Activity page. Up to 50 in total." },
  { id: "notify.friendEvents", parent: "notify.friends", group: "Notifications", type: "select", default: "game",
    label: "Notify me when a friend",
    desc: "Starts a game only, or also when they come online.",
    choices: [{ value: "game", label: "Starts a game" }, { value: "both", label: "Starts a game or comes online" }] },
  { id: "notify.trades", risk: "background", needs: "login", keywords: "alert popup trade", group: "Notifications", type: "toggle", default: false,
    label: "Trade notifications (background)",
    desc: "A pop-up for a new inbound trade and when a trade you sent is completed or declined. Checks at most every 5 minutes: one small trade-count request, and the trade lists only when a count changed. Clicking opens your trades. Read-only: it never accepts or declines anything." },
  { id: "notify.items", risk: "background", keywords: "alert popup price drop watch sale", group: "Notifications", type: "toggle", default: false,
    label: "Item notifier (background)",
    desc: "Shows a \"Watch this item\" button on item pages. For the items you watch (up to 20) you get a pop-up when the price drops (below your target, if you set one), when it comes back on sale, or when a new lowest resale price appears. One batched request per 10 minutes for all watched items. Manage the list on the Activity page." },
  { id: "notify.quiet", keywords: "do not disturb night silent mute", group: "Notifications", type: "toggle", default: false,
    label: "Quiet hours",
    desc: "No pop-ups between the two hours below (your local time). The friend activity log still records events; trade and item alerts that happen meanwhile are not shown later." },
  { id: "notify.quietFrom", parent: "notify.quiet", group: "Notifications", type: "range", default: 22, min: 0, max: 23, step: 1,
    label: "Quiet hours start (hour of day)", desc: "0 to 23, local time. Quiet from this hour..." },
  { id: "notify.quietTo", parent: "notify.quiet", group: "Notifications", type: "range", default: 8, min: 0, max: 23, step: 1,
    label: "Quiet hours end (hour of day)", desc: "...until this hour. Start equal to end means never quiet. 22 to 8 runs overnight." },

  // ── Privacy (generated from src/shared/streamer.ts) ─────
  ...streamerOptions(),

  // ── Advanced ────────────────────────────────────────────
  { id: "coexist.rogold", keywords: "other extension conflict", group: "Advanced", type: "select", default: "auto",
    label: "When RoGold is also installed",
    desc: "Auto: Roxtra steps aside on features where RoGold's version is equal or better (server list, spending panel, friend tools, banned profiles) so the page never gets two competing panels. Run everything: Roxtra always runs all its features. Chrome/Brave only.",
    choices: [{ value: "auto", label: "Auto (step aside on overlapping features)" }, { value: "run", label: "Run everything" }] },
  { id: "adv.customCss", keywords: "style code stylesheet", group: "Advanced", type: "textarea", default: "",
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
