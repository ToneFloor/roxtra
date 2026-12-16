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
- ✅ Hide ads (also the Marketplace ads in the notifications tray) and Premium, verification, phone-number and desktop-app banners; stop game-page videos from playing by themselves
- ✅ A playtime strip from your tracked hours
- ✅ Home order: friends, Continue and Favorites first, Roblox's Event banner hidden (CSS only)
- ✅ Player counts on Home game tiles that show none; a friend's game name opens that game's page (tested with stand-in pages; needs a check on the real Home page)

## Friends
- ✅ On Home only: @username under names; status text (game, Studio, last online); names the subplace a friend is in
- ✅ On your Friends page, above Roblox's own list: Select friends to remove (confirmed bulk unfriend), a list of who unfriended you, a Trusted friends filter, "Seen 3 h ago" for friends you watch (written during the existing presence check)
- ✅ On Roblox's Requests tab: "Sent 3 days ago" under each request and a small sort/filter panel (needs a check on the real Requests tab)
- ✅ On a profile: a Yes / No box before Unfriend; an optional Cancel request button next to Pending (both match on button text, tested with stand-in pages only)
- ✅ Friends since and mutual friends; friends who played a game
- ✅ Friend activity notifications (comes online, starts a game), with quiet hours
- ✅ Organise friends: pins, Best friends, your own categories, titles and filters

## Profiles
- ✅ Tags: Verified, Roblox Staff, Video Star, Veteran, New account, Banned, Friend, mutual friends, plus your own coloured tags
- ✅ Banned profiles show their public details, avatar and 3D view
- ✅ Compact Currently Wearing on profiles (category tabs, one scrolling row with arrows, prices, total cost); Friends above Communities; Communities arrow centred on the thumbnails
- ✅ Rolimons value (and RAP) pill on profiles, linking to the player's Rolimons page
- ✅ Outfits on profiles; joined date, age band and most-played-together game
- ✅ Social links (Discord, YouTube, Twitch and more) shown on profiles
- ✅ Private notes on any user; hover preview on players
- ✅ Queue to join when a friend's server is full
- ✅ Inventory section on profiles (accessories, clothing, heads and body, emotes, gear, places, creations; 25 per page; private inventories say so)

## Games
- ✅ Server browser: friends marked, server health chips, a Join link on every server that has room, recent servers with the start of their ID
- ✅ Subplaces tab, sortable badges with earned dates, dim badges you don't own
- ✅ Store tab with a sale filter for passes and developer products; the total you've spent in that game
- ✅ Bot warning, creator stats, quick-join menu on the Play button
- ✅ Hidden or private games show their public details
- ✅ Private servers: pin, hide, and make a new invite link
- ✅ Playtime tracking (off until you turn it on): a Playtime page with a heatmap and totals, and a "Played X h" chip on game pages
- ✅ Compact badge stats: rarity as a plain percentage, award counts with separators

## Discover and Charts
- ✅ Sort and filter chart cards, exact like ratio, price on paid games
- ✅ Hide games you don't want
- ✅ Local playlists: save games into your own lists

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
- ✅ Look: Corner roundness (incl. Square) and Font (incl. Verdana classic) in Appearance; Retro options: classic top bar, flat buttons, tighter spacing
- ✅ "Edit layout" button: hide or reorder sidebar and top-bar links, add your own; Hide chat; Retro tighter spacing
- ✅ Custom CSS; reduce animations
- ✅ Speed: one "Skip drawing off-screen parts" switch (long page sections are not drawn until you scroll near them), one shared page watcher, cached requests

## Not done or not possible
- The 40% method: waiting for your go.
- Server region: Roblox blocks that request from browsers, so it's off by default.
- Firefox: built but untested.
- Roblox Plus tier: Roblox doesn't tell the site which tier you have, so it's set by hand or assumed.
- BTRoblox features still missing (small chat button, hide friend activity on tiles, bulk remove from inventory, and a few others): see docs/port/specs/btroblox-gap.md for why.
