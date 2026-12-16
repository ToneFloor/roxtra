# ROXTRA: feature list

Private Roblox website extension (Chrome, Brave, Edge; Firefox build untested).
Everything is saved on this computer. Nothing goes to a ROXTRA server, because there isn't one.
Every feature can be turned on or off in **Settings → ROXTRA** inside Roblox (gear menu → ROXTRA settings). The ROXTRA button in the browser toolbar opens a small panel with Streamer mode and on/off switches for the page you are on. A new install opens the settings page once, with a welcome card. Alt+Shift+S turns Streamer mode on and off; it does not open settings.

Status key: ✅ built and passing its tests (most also checked on the real site) · 🔧 built but not finished

## Home
- ✅ Banned friends show their real name, @username and avatar instead of "Account Deleted", with a small "Banned" tag
- ✅ An accurate Continue row that can include private games
- ✅ Friends row layout: one row, two rows, or all rows
- ✅ The built-in Bookmarks playlist (saved games), recently viewed items and recent servers
- ✅ Hide ads: the ad boxes on pages and the Marketplace ads in the notifications tray
- ✅ Hide Premium, verification, phone-number and desktop-app banners
- ✅ Stop videos on game pages from playing by themselves (off by default)
- ✅ A playtime strip from your tracked hours
- ✅ Continue and Favorites right under the friends row; only the order changes
- ✅ Hide the Event banner Roblox shows under your friends
- ✅ Player counts on Home game tiles that show none; a friend's game name opens that game's page (tested with stand-in pages; needs a check on the real Home page)

## Friends
- ✅ On Home only: @username under names; status text (game, Studio, last online); names the subplace a friend is in
- ✅ On your Friends page, above Roblox's own list: Select friends to remove (confirmed bulk unfriend), a Trusted friends filter
- ✅ Tell me who is no longer my friend: a list of people missing from your Friends page, above the list; one request per visit
- ✅ Show when friends were last seen: "Seen 3 h ago" for friends you watch, written during the existing presence check
- ✅ On Roblox's Requests tab: "Sent 3 days ago" under each request and a small sort/filter panel (needs a check on the real Requests tab)
- ✅ Verified, New account, Veteran and Mutual tags show only in the friend requests panel
- ✅ Ask before Unfriend on profiles: a Yes / No box before Roblox removes the friend
- ✅ Cancel a friend request you sent: a button next to Pending, asks first (off by default; both buttons tested with stand-in pages only)
- ✅ Friends since and mutual friends; friends who played a game
- ✅ Friend activity notifications (comes online, starts a game), with quiet hours
- ✅ Organise friends: pins, Best friends, your own categories, titles and filters

## Profiles
- ✅ Tags on profiles: Roblox Staff, Video Star, Banned, plus your own coloured tags
- ✅ Banned profiles show their public details, avatar and 3D view
- ✅ Compact Currently Wearing on profiles (category tabs, one scrolling row with arrows, prices, total cost); Friends above Communities; Communities arrow centred on the thumbnails
- ✅ Rolimons value on profiles: a pill with value and RAP, linking to the player's Rolimons page; one request per profile
- ✅ Friends row on profiles that have none, between Currently Wearing and Communities
- ✅ Outfits on profiles; joined date, age band and most-played-together game
- ✅ Social links (Discord, YouTube, Twitch and more) shown on profiles
- ✅ Private notes on any user; hover preview on players
- ✅ Queue to join when a friend's server is full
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
- ✅ Bot warning, creator stats, quick-join menu on the Play button
- ✅ Hidden or private games show their public details
- ✅ Private servers block: pin, hide, save links people gave you; your own servers show renewal date, price and Copy invite link
- ✅ Regenerate private-server invite link: new link, old one stops working; asks first (off by default)
- ✅ Server region: city on each server and a Join closest button (off by default until checked live)
- ✅ Look up regions as servers scroll into view: 12 per page load at most; only when Server region is on
- ✅ Avatar type note above Play: says your avatar will change when a game forces R6 or R15
- ✅ Exact numbers on game stats: hover Active, Favorites, Visits or the like bar
- ✅ Playtime tracking (off until you turn it on): a Playtime page with a heatmap and totals
- ✅ "Played X h" chip on game pages: last 7 days from Roblox's own screen time; falls back to your tracked total

## Discover and Charts
- ✅ Sort and filter chart cards, exact like ratio, price on paid games
- ✅ Hide experiences with an X on chart cards, with a Hidden list to bring them back
- ✅ Block list: hide experiences and Catalog items by keyword or by creator
- ✅ Local playlists: save games into your own lists; the built-in Bookmarks playlist comes first and holds your old bookmarks

## Avatar
- ✅ ROXTRA avatar tools: wear several accessories (wear plan), layered clothing order, exact body scales and colours, emote slots, look codes you can copy and paste
- ✅ Live 3D preview; save or overwrite outfits
- ✅ Outfit roller tab in the avatar tools: roll an outfit slot by slot, and lock the slots you like
- ✅ Outfit rotator and outfit per game
- ✅ 3D preview button on item pages, now with correct textures

## Items and inventory
- ✅ Market insights on Limiteds: one-year price chart, RAP, lowest listing against RAP, 14-day trend, sales per day, and low, high and average over 30, 90 and 365 days
- ✅ Price floor, and the Robux you keep after Roblox's 30% fee; details of hidden or moderated items
- ✅ Item notifier: alerts on price drops and sales for items you watch, with a log on the Activity page
- ✅ Unfavourite from the favourites grid (asks first)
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
- ✅ Trade rules in dry-run mode (it never declines unless you turn that on)
- ✅ Block button on inbound trades; trade notifications

## Money
- ✅ What your Robux are worth in real money (on hover); balance after a purchase. On your top-bar balance the same hover tip shows the exact number first, then the money value
- ✅ Roblox Plus prices and discount (auto or manual tier)
- ✅ Spending panel on Transactions: chart, filters, CSV download, private-server subscriptions, and an estimate of your pending Robux; DevEx value for creators

## Creator
- ✅ Creator dashboard (gear menu → "Creator dashboard", Power Search, or `/my/account?roxtra=creator`): every experience you and your communities own with icon, playing now, visits, favourites, likes and like ratio, created and updated dates and a Creator Hub link; totals, sorting, filter and CSV download. Built and tested with stand-in data; needs a check on a real creator account
- ✅ Your Robux totals per day, week, month or year, creator income and what it is worth at the DevEx rate
- ✅ Community money where your role may see it: funds, pending Robux, revenue summary and recent transactions (hidden quietly when Roblox says no)
- Read-only, nothing loads until you open it, and numbers are kept for 5 minutes

## Communities
- ✅ Hidden games button on a community
- ✅ Bulk leave; your role, created date, total visits and funds
- ✅ Member check that flags suspicious members
- ✅ Folders and drag order for the Communities list; kept on this computer only (off by default)
- ✅ Pending join requests list at the end of the Communities list

## Search and shortcuts
- ✅ Power Search (Ctrl+K): users, games, items, communities, Creator Docs, DevForum and your own games
- ✅ Right-click any Roblox link (game, item, player, community, badge, pass): Copy ID or Copy clean link; on a game, Copy universe ID

## Accounts
- ✅ Account switcher that works on this computer only and is saved here
- ✅ Optional paste-a-cookie switcher
- ✅ Roblox's own "Switch Accounts" opens the ROXTRA switcher when it is on
- ✅ Saved logins need a passphrase and are encrypted with it; ROXTRA refuses to save one without it

## Privacy and streaming
- ✅ Streamer mode hides your balance, names, chat, email, phone and birthday
- ✅ Quick privacy buttons (they ask before changing account settings)
- ✅ Bulk unblock on account settings (asks before it unblocks anyone)

## Look and speed
- ✅ Follows Roblox's light and dark mode; AMOLED black; accent colour; corner roundness; font; page width
- ✅ One header style for every ROXTRA section (server browser, profile cards, Home cards), with a button that opens that feature's settings; no ROXTRA text below 12px
- ✅ Retro options: classic top bar, flat buttons, tighter spacing (off by default)
- ✅ "Layout" item in the gear menu: hide or reorder sidebar and top-bar links, add your own; Hide chat
- ✅ Custom CSS; reduce animations
- ✅ Speed: one "Skip drawing off-screen parts" switch (long page sections are not drawn until you scroll near them), one shared page watcher, cached requests

## Not done or not possible
- The 40% method: waiting for your go.
- Server region: Roblox refused the request from browsers on 2026-12-16, so it's off by default until checked live.
- Limited hold period: skipped.
- Community joined date: needs a developer API key (Guess).
- Firefox: built but untested.
- Roblox Plus tier: Roblox doesn't tell the site which tier you have, so it's set by hand or assumed.
- BTRoblox features still missing (small chat button, hide friend activity on tiles, bulk remove from inventory, and a few others): see docs/port/specs/btroblox-gap.md for why.
