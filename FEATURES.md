# ROXTRA: feature list

ROXTRA is a private extension for the Roblox website. The Firefox build still needs a browser check.
ROXTRA keeps your settings and saved data on this device. Some features query Roblox and third-party services such as Rolimons.
Choose **ROXTRA settings** from the gear menu. The toolbar popup has switches for the current page. A new install opens a welcome card. Alt+Shift+S toggles Streamer mode.

✅ means implemented. Some features need an account, permissions or specific page content. A stand-in test checks simulated data only. See [setting defaults](src/shared/settingsDefaults.ts) for the full list of switches and [known limits](#not-done-or-not-possible) for live gaps.

## Home
- ✅ Show the name and avatar on banned friend tiles when Roblox supplies them. Detection uses a known placeholder or the English “Account Deleted” label.
- ✅ An accurate Continue row that can include private games
- ✅ Friends row layout: one row, two rows, or all rows
- ✅ Quick Play on supported Home, Charts and Search cards. Hover or focus a game to see Play.
- ✅ Hide ads: the ad boxes on pages and the Marketplace ads in the notifications tray
- ✅ Hide the sidebar promo: the event picture Roblox puts in the left menu under Buy Gift Cards (on by default; selector from Roblox's Navigation script, not yet checked on a signed-in page)
- ✅ Hide Premium, verification, phone-number and desktop-app banners (off by default)
- ✅ Pause autoplay on game pages (off by default). A recent click or key press can allow playback.
- ✅ A playtime strip from your tracked hours
- ✅ Continue and Favorites right under the friends row; only the order changes (the default until you arrange Home yourself)
- ✅ Hide the event banner Roblox shows under your friends (on by default; the same switch as the banner's row in Customize Home)
- ✅ Customize Home: a button next to the Home title opens the Layout editor's Home tab. It lists the real sections by name (Friends, Continue, Favorites, Recommended For You, Standout Games, the event banner, ROXTRA's panels and greeting, and any other section Roblox shows). You can drag them or use the arrows, show or hide them, use "Reset to Roblox's order" and use "ROXTRA default". Sections Roblox adds later appear below the ones you placed. ROXTRA's greeting and panels stay on top unless you move them. Only CSS order and display change: ROXTRA tags the sections and never moves Roblox's nodes, uses no `:has()` and watches only the section wrapper's own children. A stand-in test checks a Home with 300 tiles and 160 friends; the real Home still needs a check
- ✅ Player counts on Home game tiles that show none; a friend's game name opens that game's page (tested with stand-in pages; needs a check on the real Home page)
- ✅ Retro home greeting (off by default): your avatar and a big "Hello, <name>!" at the top of Home, with a new message of the day on every visit (built-in list in `messages/motd.txt`, your own list, both or none; {name} {username} {time} placeholders). Streamer mode blurs it (tested with stand-in pages; needs a check on the real Home page)

## Friends
- ✅ On Home only: @username under names; status text (game, Studio, last online); names the subplace a friend is in
- ✅ Select friends for confirmed bulk removal (off by default). Use Roblox’s Trusted filter when available. ROXTRA’s fallback depends on an unverified endpoint.
- ✅ Tell me who is no longer my friend: a list of people missing from your Friends page, above the list; one request per visit
- ✅ Show when friends were last seen: "Seen 3 h ago" for friends you watch, written during the existing presence check
- ✅ On Roblox's Requests tab: "Sent 3 days ago" under each request and a small sort/filter panel (needs a check on the real Requests tab)
- ✅ Verified, New account, Veteran and Mutual tags show only in the friend requests panel
- ✅ Ask before removing a friend on their profile. This and the pending request control rely on English button labels.
- ✅ Cancel a friend request you sent: a button next to Pending, asks first (off by default; both buttons tested with stand-in pages only)
- ✅ Friends since and mutual friends; friends who played a game
- ✅ Friend activity notifications and quiet hours (both off by default)
- ✅ Organise friends: pins, Best friends, your own categories, titles and filters

## Profiles
- ✅ Tags on profiles: Roblox Staff, Video Star, Banned, plus your own coloured tags
- ✅ Banned profiles show their public details, Currently Wearing (3D view and one row of worn items), Friends, Groups and Games, like a normal profile (each only when Roblox shares it)
- ✅ Compact Currently Wearing on profiles (category tabs, one scrolling row with arrows, prices, total cost); Friends above Communities; Communities arrow centred on the thumbnails
- ✅ Rolimon's value and RAP below profile counts link to the player's graph. One cached request per profile.
- ✅ Friends row on profiles that have none, between Currently Wearing and Communities
- ✅ Outfits on profiles. About shows age band, most-played-together game and a join date when Roblox omits it.
- Missing from ROXTRA — profile social links (Discord, YouTube, Twitch and more). Native coverage is unverified.
- ✅ Private notes on any user; hover preview on players
- ✅ Queue to join from a profile (off by default). ROXTRA waits up to an hour for a matching friend server with a confirmed opening. Full servers stay queued. Unknown capacity increases the delay and five consecutive failed checks stop the queue. A spot is not reserved.
- ✅ Inventory section on profiles (accessories, clothing, heads and body, emotes, gear, places, creations; 25 per page; private inventories say so)

## Games
- ✅ Server browser: friends marked, server health chips, a Join link on every server that has room, recent servers with the start of their ID
- ✅ Subplaces tab
- ✅ Badge extras on game pages (one switch with four parts):
  - Sort badges: rarest, most won, newest, name
  - Badge earned date, and a "You have 12 of 40" line
  - Dim badges you don't own
  - Compact badge stats: rarity as a plain percentage, award counts with separators
- ✅ Store tab with a sale filter for passes and developer products; the total you've spent in that game
- ✅ Developer products show their dates in the Store tab
- ✅ Quick-join menu on the Play button and an optional bot warning (off by default). Creator stats appear on profiles.
- ✅ "Opening Roblox…" notice after ROXTRA's own Quick Play, server Join, quick join and Queue to join launches: the game, automatic or selected server, and a friend or region only when known (Streamer Mode hides names). It never says the game opened. After a server Join it lasts until Roblox's start page loads.
- ✅ Hidden or private games show their public details
- ✅ Private servers block: pin, hide, save links people gave you; your own servers show renewal date, price and Copy invite link
- ✅ Regenerate private-server invite link: new link, old one stops working; asks first (off by default)
- ✅ Server region (off by default). City names need a successful lookup. Join closest chooses the lowest reported ping.
- ✅ Automatic lookups start as cards appear when Server region is enabled. Turn them off for manual checks. Limit of 12 automatic lookups per page.
- ✅ Avatar type note above Play: says your avatar will change when a game forces R6 or R15
- ✅ Exact numbers on game stats: hover Active, Favorites, Visits or the like bar
- ✅ Playtime tracking (off until you turn it on): a Playtime page with a heatmap and totals
- ✅ "Played X h" chip on game pages: last 7 days from Roblox's own screen time; falls back to your tracked total

## Discover and Charts
- ✅ Sort and filter chart cards, exact like ratio, price on paid games
- ✅ Hide experiences with an X on chart cards, with a Hidden list to bring them back
- ✅ Block list: hide experiences and Catalog items by keyword or by creator
- ✅ Local playlists: save games into your own lists; the built-in Bookmarks playlist comes first and holds your old bookmarks
- ✅ Hover buttons on game tiles (Home rows, Charts, Discover): Add to playlist, Hide from recommendations (folds the tile away, Undo), Random server, Play, game info, View Servers, and avatars of friends playing it with a player card; each button and the friends stack can be turned off. Replaces Quick play's button on those tiles. A stand-in test checks the signed-in Home tiles; logged-out Charts tiles were checked live

## Avatar
- ✅ Accessory plans, layered clothing order, body scales and colours, emote slots and shareable look codes. Multi-equip, advanced body controls and emotes start off.
- ✅ Live 3D preview. Saving and overwriting outfits are off by default.
- ✅ Outfit roller tab in the avatar tools: roll an outfit slot by slot, and lock the slots you like
- ✅ Outfit rotator and outfit per game (both off by default)
- ✅ 3D preview button on item pages, now with correct textures

## Items and inventory
- ✅ Recently viewed items appear in History on item pages.
- ✅ Market insights on Limiteds: one-year price chart, RAP, lowest listing against RAP, 14-day trend, sales per day, and low, high and average over 30, 90 and 365 days
- ✅ Price floor, and the Robux you keep after Roblox's 30% fee; details of hidden or moderated items
- ✅ Item alerts for price drops and sales (off by default). The Activity page keeps a log.
- ✅ Remove favourites from the grid after confirmation (off by default)
- ✅ Bundles an item comes in; owned since and last equipped
- ✅ ROXTRA inventory and favourites panel with archive
- ✅ "Owned" tick on marketplace cards of items you own (tested with stand-in answers; needs a logged-in check)
- ✅ "Hide owned" switch on the catalog: hides the cards that carry the Owned tick; your choice is remembered
- ✅ "12 left" on limited cards: copies still in stock, or Sold out; works logged out
- ✅ Friends who own this: a link in the Details row; asks about up to 100 friends only when you click
- ✅ Price on items you own, which Roblox hides
- ✅ RAP after you buy: an estimate of RAP if you bought at the lowest resale price
- ✅ Hidden sale timer: "Leaves sale in 3d 4h" on limited-time items
- ✅ Also sold in these games: the experiences where an item can be bought
- ✅ Wear / Take off from the item page: opens a confirm card first (off by default)
- ✅ Item pages: Updated date and sales under Roblox's Created row; a File row with Download (.rbxm), Content (the images and meshes an item uses) and Explorer (what is inside the file, as a tree)
- ✅ Version list with Save on items you created (needs a check on your own item)

## Trades
- ✅ Rolimons values, a fair-trade band, a risk score and colour pills on trade rows
- ✅ Search and filter trades; completed dates; recent items
- ✅ Trade rules start in simulation mode when enabled. Live mode allows confirmed batches of inbound declines or outbound cancellations. Both switches start off. Automatic declines are unavailable.
- ✅ Block button on inbound trades and trade notifications (both off by default)

## Money
- ✅ Exact Robux balance on hover and estimated balance after a purchase. Currency conversion starts off.
- ✅ Roblox Plus prices and discount (auto or manual tier)
- ✅ Spending panel on Transactions: chart, filters, CSV download, private-server subscriptions, and an estimate of your pending Robux

## Creator
- ✅ Creator dashboard (gear menu → "Creator dashboard", Power Search, or `/my/account?roxtra=creator`): up to 200 experiences per owner (you and communities you own) with icon, playing now, visits, favourites, likes and like ratio, created and updated dates and a Creator Hub link; totals, sorting, filter and CSV download. Built and tested with stand-in data; needs a check on a real creator account
- ✅ Your Robux totals per day, week, month or year, creator income and what it is worth at the DevEx rate
- ✅ Community money where your role permits (checks up to 25 other communities): funds, pending Robux, revenue summary and recent transactions (hidden quietly when Roblox says no)

The read-only dashboard loads data on demand. Cache times range from 1 to 10 minutes by data type. The dashboard does not refresh automatically.

## Communities
- ✅ Hidden games button on a community
- ✅ Community creation date, visits and funds where permitted. Roblox supplies the role. Bulk leave starts off.
- ✅ Member check that flags suspicious members
- ✅ Folders and drag order for the Communities list; kept on this computer only (off by default)
- ✅ Pending join requests list at the end of the Communities list

## Search and shortcuts
- ✅ Power Search (Ctrl+K): users, games, items, communities, Creator Docs, DevForum and your own games
- ✅ Right-click a supported link on Roblox (game, item, player, community, badge, pass): Copy ID or Copy clean link; on a game, Copy universe ID

## Accounts
- ✅ Local account switcher (on by default). Turn it off in Accounts settings to use Roblox's own switcher.
- ✅ Optional paste-a-cookie switcher
- ✅ When enabled, ROXTRA opens from the sidebar arrow beside your profile or "Switch Accounts" in the gear menu
- ✅ Saved logins need a passphrase and are encrypted with it; ROXTRA refuses to save one without it

## Privacy and streaming
- ✅ Streamer mode hides your balance, names, chat, email, phone and birthday (off by default)
- ✅ Quick privacy buttons ask before changing account settings (off by default)
- ✅ Bulk unblock asks for confirmation (off by default)

## Look and speed
- ✅ Follow Roblox’s theme and adjust corner roundness, font and page width. AMOLED black and custom accents start off.
- ✅ Theme packs (Appearance > Theme packs): one JSON file re-colours the whole site (34 colour tokens on Roblox's own variables and parts, corners, page width, fonts, 7 image slots, 25 icon slots, optional CSS the user must allow). Import a file or pasted JSON, preview with contrast notes, apply, remove, export your current look. Built in: Classic 2012, Midnight Red, Paper, Terminal. Every pack is sanitized (colours, rbxcdn/data images only, SVG allow-list, CSS without @import/foreign url()/ROXTRA targets) and injected at page start with no flash. Guide for people and AI chats: [docs/THEMING.md](docs/THEMING.md). Logged-in sidebar and top-bar icon slots are not yet checked on a real session.
- ✅ Shared section headers with shortcuts to feature settings. Shared type styles start at 12px. Native controls can inherit smaller text.
- ✅ Retro options: classic top bar, flat buttons, tighter spacing (off by default)
- ✅ Use Layout in the gear menu (or Customize Home on the Home page) to edit sidebar and top-bar links, arrange or hide Home sections and import or export layouts. Hide chat starts off.
- ✅ Custom CSS and reduced animations (reduced animations start off)
- ✅ Skip drawing off-screen sections, cache requests and share waits for page elements. Individual lists still watch for changes.

## Not done or not possible
- The 40% method: waiting for your go.
- Roblox refused the original region lookup on December 16. City results and the effect of lookup requests on running sessions remain unverified.
- Limited hold period: skipped.
- Community joined date is unavailable. API requirements are unverified.
- Firefox builds successfully. Browser behavior is unverified.
- Roblox Plus tier: Roblox doesn't tell the site which tier you have, so it's set by hand or assumed.
- BTRoblox features still missing (small chat button, hide friend activity on tiles, bulk remove from inventory, and a few others): see docs/port/specs/btroblox-gap.md for why.

## Desktop item previews

- Hover over a Marketplace or Inventory card, or focus it with the keyboard, for 350 ms. Supported emotes play in the card. Items rotate in 3D. Classic clothing appears on a mannequin. Bundles need a renderable outfit.
- Roblox's own animations take priority. Unavailable previews keep the original image. Reduced motion disables ROXTRA playback. Turn off **Preview items on hover** under **Items** to keep only native previews. The item page's 3D button is separate.
