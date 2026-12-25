# ROXTRA: feature list

ROXTRA is an extension for the Roblox website. The Firefox build still needs a browser check.
ROXTRA keeps your settings and saved data on this device. Some features query Roblox and third-party services such as Rolimons.
Choose **ROXTRA settings** from the gear menu. The toolbar popup has switches for the current page. A new install opens the settings page. Alt+Shift+S toggles Streamer mode.

✅ means implemented. Some features need an account, permissions or specific page content. A stand-in test checks simulated data only. The `settings.ts` of each area in [src/features](src/features) holds its switches and defaults; see [known limits](#not-done-or-not-possible) for live gaps.

## Home
- ✅ Show the name and avatar on banned friend tiles when Roblox supplies them. Detection uses a known placeholder or the English “Account Deleted” label.
- ✅ Continue refreshes when you come back from playing, at most once a minute
- ✅ Arrows on the friends row, like in the Roblox app (off by default, one-row layout)
- ✅ An accurate Continue row that can include private games (those come from your tracked hours, so playtime tracking has to be on)
- ✅ Friends row layout: one row, two rows, or all rows
- ✅ Quick Play on game cards on Home, Charts, community pages, profiles and Favorites. Hover or focus a game to see Play.
- ✅ Private servers on game pictures (on by default, logged in): a small lock on a hovered game on Home, Charts, a community page, a profile or Favorites lists the private servers you can join, with Join. Your pins and hidden servers count. Nothing is asked before the press
- ✅ Hide ads: the ad boxes on pages and the Marketplace ads in the notifications tray
- ✅ Hide the sidebar promo: the event picture Roblox puts in the left menu under Buy Gift Cards (off by default; selector from Roblox's Navigation script, not yet checked on a logged-in page)
- ✅ Hide Premium, verification, phone-number and desktop-app banners (off by default)
- ✅ Pause autoplay on game pages (off by default). A recent click or key press can allow playback.
- ✅ A playtime strip from your tracked hours
- ✅ Continue and Favorites right under the friends row; only the order changes (the default until you arrange Home yourself)
- ✅ Hide the event banner Roblox shows under your friends (on by default; the same switch as the banner's row in Customize Home)
- ✅ Customize Home: a button next to the Home title opens the Layout editor's Home tab. It lists the real sections by name (Friends, Continue, Favorites, Recommended For You, Standout Games, the event banner, ROXTRA's panels and greeting, and any other section Roblox shows). You can drag them or use the arrows, show or hide them, use "Reset to Roblox's order" and use "ROXTRA default". Sections Roblox adds later appear below the ones you placed. ROXTRA's greeting and panels stay on top unless you move them. Only CSS order and display change: ROXTRA tags the sections and never moves Roblox's nodes, uses no `:has()` and watches only the section wrapper's own children. A stand-in test checks a Home with 300 tiles and 160 friends; the real Home still needs a check
- ✅ Player counts on Home game tiles that show none; a friend's game name opens that game's page (tested with stand-in pages; needs a check on the real Home page)
- ✅ Friends row order by status (Studio / in game / online / offline, four orders), pinned friends in their own row, mouse wheel over the friends row scrolls the page, hide the Home heading, Home width (wide / wider / fill). All off by default (tested on a stand-in Home with 150 friends and 300+ tiles, needs a check on the real Home page)
- ✅ Retro home greeting (off by default): your avatar and a big "Hello, <name>!" at the top of Home, with a new message of the day on every visit (built-in list in `messages/motd.txt`, your own list, both or none; {name} {username} {time} placeholders). Streamer mode blurs it (tested with stand-in pages; needs a check on the real Home page)

## Friends
- ✅ On Home only: @username under names; status text (game, Studio, last online); names the subplace a friend is in
- ✅ Select friends for confirmed bulk removal (off by default). Use Roblox’s Trusted filter when available. ROXTRA’s fallback depends on an unverified endpoint.
- ✅ Tell me who is no longer my friend: a list of people missing from your Friends page, above the list; one request per visit
- ✅ Show when friends were last seen: "Seen 3 h ago" for friends you watch, written during the existing presence check
- ✅ On Roblox's Requests tab: "Sent 3 days ago" under each request and a sort/filter panel that opens at the side (needs a check on the real Requests tab)
- ✅ Verified, New account, Veteran and Mutual tags show only in the friend requests panel
- ✅ Ask before removing a friend on their profile. This and the pending request control rely on English button labels.
- ✅ Cancel a friend request you sent: a button next to Pending, asks first (off by default; both buttons tested with stand-in pages only)
- ✅ Trusted friend on a friend's profile: shows the status; send, accept, decline or remove after a confirm (off by default; stand-in pages only)
- ✅ Friends since and mutual friends; friends who played a game
- ✅ Friend activity alerts and Mute alerts on a schedule (both off by default)
- ✅ New message notifications (off by default): a pop-up when a new message reaches your inbox; one unread-count check every 5 minutes, the inbox only when the count rises; never marks anything read (tested with a mocked Roblox; needs a logged-in check)
- ✅ Organise friends: pins, Best friends, your own categories, titles and one Filter menu

## Profiles
- ✅ Tags on profiles: Roblox Staff, Video Star, Banned, plus your own colored tags (the Category button is not on your own profile)
- ✅ Banned profiles show their public details, Currently Wearing (3D view and one row of worn items), Friends, Communities and Games, each with Show all, like a normal profile (each only when Roblox shares it)
- ✅ Compact Currently Wearing on profiles (category tabs, one row of whole cards, one press of an arrow is one full page, prices, total cost); Friends above Communities; Communities arrow centred on the thumbnails
- ✅ What a player is worth, in a card beside the name on every profile: Rolimons value and RAP, linked to the player's Rolimons page. Rolimons doesn't know them: the RAP Roblox lists. Private inventories say so. One cached request per profile.
- ✅ Limiteds card at the end of a profile: total Value, RAP, number of limiteds and the most valuable items with Rolimons links. Reads nothing until it is scrolled to, public inventories only, one paginated read cached for 10 minutes. Its tiles have the size and text of Roblox's own, and play the moving item preview.
- ✅ US dollars next to limited values (on by default, setting "US dollars next to limited values": off, cost to buy, DevEx): on the trade card, a Limited's item page, the Limiteds card and the inventory. Fixed rates; it says that it is not a sale price
- ✅ Friends row on profiles that have none (banned friends show as “Unavailable” cards), between Currently Wearing and Communities
- ✅ Collections, Favorites, Store, Games and Badges of a profile as tabs, one at a time, with Roblox's link to the whole list at the right (stand-in pages only)
- ✅ Outfits on profiles. About shows age band, most-played-together game and a join date when Roblox omits it.
- ✅ View outfits on profiles: a button in the Currently Wearing header and an item in the profile's "..." menu open the player's public outfits in a dialog. Nothing loads until you click (stand-in test; needs a check on a real profile's "..." menu)
- ✅ Copy outfit on profiles (next to View outfits, in the "..." menu, and on each outfit in View outfits): every item of the look with what you own, prices, Plus estimate, Limited resale price, balance after; Wear what I own (with an optional Save as new outfit) and Buy missing (one item at a time with a fresh price check, ticks per item, Limiteds only when ticked), each behind a confirm, with a second question above the Robux limit you set or 30 items; a link to one outfit (`#rx-outfit-<id>`) opens it (mocked tests; live purchase not yet tried)
- ✅ Social links on profiles (YouTube, Twitch, X, Discord and more) as buttons under the bio, from Roblox's own profile data (logged in only); "Follows you" after the @username; the player's role under each community tile. All on by default, read-only (stand-in tested; needs a logged-in check of the live header markup)
- ✅ Private notes on any user; hover preview on players and communities, also on Home and the Friends page (community card: emblem, owner, members, visits, description, shout)
- ✅ Inventory section on profiles (accessories, clothing, heads and body, emotes, gear, places, creations; the same cards and arrows as Currently Wearing; more items load as you go right; "See all" opens the inventory window; private inventories say so)
- ✅ "Explore" beside the friend counts on a profile: the avatar in 3D, the avatar picture as a file (full, bust or head), passes the player sells, and games their profile does not list. Nothing loads until you open one (stand-in pages only)
- ✅ Quick links in "Explore" (on by default): the player's inventory and favorites in a window, their Rolimons page, and Copy ID. "3D avatar" is left out while Roblox's own header shows the avatar in 3D
- ✅ Trade button on a profile when Roblox says you can trade; it opens Roblox's own trade page (stand-in pages only)
- ✅ Status messages: the "s:" line of a player's About text as a bubble on their profile, and in the hover card on Home. Writing your own is off by default; it shows your whole new About text before it saves (stand-in pages only)
- ✅ Sort communities on a profile by name, or show all of them in a grid; an outline around the avatar; the @username in its classic chat color (off by default)
- ✅ Where you became friends ("Friended from a game"), on your friends list and in About; "Age checked" in About
- ✅ Your playtime on your own profile: the last half year and your most played games, from the log on this computer
- ✅ Remove several badges from your own inventory after a question that names each one (off by default, stand-in pages only)
- ✅ Game completion on profiles, a window behind a button beside the Badges heading: for every game the player has a badge in, owned vs total badges (obtainable only, or all), search, sort by completion, badge count, name or recently earned; open a game for its earned and missing badges. Reads only when you open it, can be stopped, stops when you close it, kept on this computer for 7 days (tested with stand-in data; needs a check on a real profile)

## Games
- ✅ Server browser: friends marked, server health chips, a Join link on every server that has room, recent servers with the start of their ID (forget one or clear all); sort by fewest, most, ping, fps or health; hide full, near-empty and laggy servers, set min and max players, friends only; the emptiest server with at least N players; show regions in a batch, with Stop; copy a link to one exact server
- ✅ Subplaces tab with search and version numbers, and a “Subplace of this experience” line on a subplace's page; a Playlist button on the game page
- ✅ Badge extras on game pages (one switch, with a switch for each part):
  - Sort badges ten ways, among them rarest, most won, newest and name
  - Badge earned date, and a "You have 12 of 40" line
  - Dim badges you don't own
  - Compact badge stats: rarity as a plain percentage, award counts with separators
- ✅ Store tab with a sale filter for passes and developer products; the total you've spent in that game
- ✅ Developer products show their dates in the Store tab
- ✅ Quick-join menu on the Play button and an optional bot warning (off by default). Creator stats appear on profiles.
- ✅ "Opening Roblox…" notice after ROXTRA's own Quick Play, server Join and quick join launches: the game, automatic or selected server, and a friend or region only when known (Streamer Mode hides names). It never says the game opened.
- ✅ Server details in that notice (on by default): public or private, and the server's ID with Copy. After a normal Play the ID comes from your own online status, a few seconds later; joining sends no extra request to Roblox's join service. Streamer Mode covers the ID
- ✅ One game launcher for every ROXTRA Play/Join (Quick Play, tile Play and random server, server Join/quick join/dice/Join closest/default join mode, private server Join, private link confirm): Roblox's own launch (fresh auth ticket + `roblox-player:` URI, `src/features/servers/launch/`), started inside the click; the `roblox://` deep link only if no ticket comes back.
- ✅ Hidden or private games show their public details
- ✅ Private servers block: pin, hide, save links people gave you; your own servers show renewal date, price and Copy invite link; hiding a server and removing a saved link can be undone
- ✅ Private server overview on the Configure Private Server page (on by default, read-only): game, status, renewal, price, friends access, link and allowed players; rename, on/off, friends, remove a player and renewal only with "Edit from the server summary" (off by default) and a confirm
- ✅ Regenerate private-server invite link: new link, old one stops working; asks first (off by default)
- ✅ Ask to let friends into a new private server (off by default): right after you create one, asks whether your friends may join it. Not yet checked on a real purchase
- ✅ Bulk private servers (off by default): on your inventory's Private Servers tab, pick several and turn them on or off after a confirm that lists them, with a Stop button. Expired servers are skipped, never renewed. Not yet checked on real servers
- ✅ Private server price without Plus (on by default, Roblox Plus members): an info mark beside the price
- ✅ Server region (off by default). City names need a successful lookup. Join closest chooses the lowest reported ping.
- ✅ Automatic lookups start as cards appear when Server region is enabled. Turn them off for manual checks. Limit of 12 automatic lookups per page.
- ✅ Avatar type note above Play: says your avatar will change when a game forces R6 or R15
- ✅ Exact numbers on game stats: hover Active, Favorites, Visits or the like bar
- ✅ Live "Updated" time on game pages (on by default, setting "Live \"Updated\" time on game pages"): Roblox's Updated stat reads "12m ago" / "3h ago" / "Yesterday" / the date and keeps counting while the page is open, exact time in the tooltip. One games API read at load, then one timer (30 s under an hour, 5 min after, paused while the tab is hidden) and a re-read every 5 min while visible to catch a new upload. Not on game cards (the tile hover card already shows the Updated date). Tested on a stand-in game page with the live stat markup
- ✅ Game details under the title (on by default): one line with your playtime chip and Details, which opens the exact created / updated times, how the players changed while the page is open, Copy place ID / universe ID, and Creator Hub + Analytics links when you can manage the game. It repeats nothing that Roblox's like bar and stats table show (2026-12-22). One games read a minute, only while the tab is visible
- ✅ Live game stats (on by default): Roblox's Active / Favorites / Visits follow the same once-a-minute read
- ✅ More from this creator (on by default) and Top songs (on by default): rows at the end of About, loaded only when scrolled to
- ✅ Random server button next to Play (on by default) and "What Play does" (default Roblox's pick; random, fewest players, fullest with room, lowest ping)
- ✅ Copy the full server ID from a server card; badge pages (Previous / Next) and Roblox's rarity words on sorted badges
- ✅ Off by default: Badges in their own tab, Organizable game tabs (drag), Smaller game thumbnail, Private server quick options (Active / Friends can join, changes your server; each switch asks first)
- ✅ Find hidden badges you earned (button, logged in), show friends who can join your private server, All-ages review notice (managers only)
- ✅ Ask before a private server link opens Roblox (on by default): a ?privateServerLinkCode= link waits for Join before Roblox starts
- ✅ ALT button on game pictures that carry a description (on by default, no request); the free badges left today in the stats row (off by default); restart outdated servers and shut down all servers in the game's ... menu on games you manage (off by default, asks first, Creator Hub's own request; stand-in tested only, never run against a real game)
- ✅ Past events (on by default): a small button beside Roblox's own Events block, or at the end of About when there is none, opens the events that are over with picture, date and how many went. Upcoming events are only in Roblox's own block (2026-12-22: no Events tab and no Notify me of ours any more)
- ✅ In-game shop categories and your in-game discounts in the Store tab (on by default, read-only)
- ✅ List / Grid switch on a game's badge list (on by default), also for the sorted list
- ✅ Passes of games you can't open, and the public record of a pass whose page only shows an error (on by default). Nothing can be bought there
- ✅ Off by default: Play trailer on the game picture for an uploaded video Roblox does not show (and starting it by itself, without sound), Quick outfits under Play (asks first), a line under the maturity label when a picture was probably made with Roblox's AI tools (a guess). Tested on stand-in pages only
- ✅ Playtime tracking (off until you turn it on): a Playtime page with a heatmap and totals, an account picker, export as JSON and delete per account
- ✅ "Played 1h 36m this week" chip on game pages: last 7 days from Roblox's own screen time; falls back to your tracked total

## Discover and Charts
- ✅ Sort and filter chart cards, in Roblox's own row of filters (also by minimum rating), exact like ratio, price on paid games
- ✅ Hide games with an X on chart cards, with a Hidden list to bring them back
- ✅ Block list: hide games and Catalog items by keyword or by creator
- ✅ Local playlists: save games into your own lists; the built-in Bookmarks playlist comes first and holds your old bookmarks; notes, import and export
- ✅ Hover buttons on game tiles (Home rows, Charts, Discover and its search, game pages (People Also Join, More from this creator), community pages, profiles, Favorites; Hide only on Home and Charts): Add to playlist, Hide from recommendations (folds the tile away, Undo), Random server, Play, game info, View servers, and avatars of friends playing it with a player card; only Play is on by default, each button and the friends stack has its own switch. Replaces Quick play's button on those tiles. A stand-in test checks the logged-in Home tiles; logged-out Charts tiles were checked live
- ✅ Roulette on Charts and Discover, a small button beside Sort and Filter: pick a chart and how far down to look, spin, open a random game (on by default; reads Roblox's chart list only when opened). Simple Charts (off by default) hides the title and filter pills

## Avatar
- ✅ **ROXTRA Avatar Editor** (on by default, setting "ROXTRA Avatar Editor (full editor)"): takes the place of Roblox's editor on /my/avatar. Live 3D preview with Roblox's own meshes, layered clothing and animations (drag turns the avatar, a right drag moves the camera round it, Shift + drag slides it); your inventory and the Marketplace; body colours, scales, head; accessory position, rotation and scale; layer order; emotes; outfits on Roblox and saved on this device (export and import); View others, published looks, look codes, a cart, a screenshot mode, the profile picture, undo and redo. Nothing reaches your account until you click Save, which sends one request on top of what you wear at that moment. "Use Roblox's editor" switches back at once, and if ours cannot load or cannot read your avatar, Roblox's editor is shown. A Tools menu holds the outfit rotator, outfit per game, outfit roller, look code, UGC Tester and Wear by ID, each while its own setting is on. Tested on stand-in pages; needs a logged-in check
- The other lines of this section that change Roblox's own editor (the ROXTRA tab, equip multiple, Advanced, quick tools, all tabs on screen, outfits with deleted items) work only while you use Roblox's editor: with the full editor turned off, or after "Use Roblox's editor".
- ✅ A ROXTRA tab in the tab row of Roblox's editor opens the avatar tools in the page, under the tabs (no floating button or window, nothing over the chat). They load only when you open that tab (tested on a stand-in editor page; needs a logged-in check of Roblox's real tab row)
- ✅ Profile thumbnail camera and pose (Thumbnail tab): field of view, rotation and headshot distance with a live 3D preview next to your current thumbnail, plus the emote pose; Apply and Reset to default only with its setting on (off by default) and after a confirm (tested with stand-in answers; needs a logged-in check)
- ✅ Accessory plans, layered clothing order, body scales and colors, emote slots and shareable look codes. Multi-equip, advanced body controls and emotes start off.
- ✅ Live 3D preview. Saving and overwriting outfits are off by default.
- ✅ Outfit roller tab in the avatar tools: roll an outfit slot by slot, and lock the slots you like
- ✅ Outfit rotator and outfit per game (both off by default)
- ✅ Equip multiple accessories in Roblox's own editor (on by default, setting "Equip multiple accessories in the editor"): clicking a hat, hair, face, neck, shoulder, front, back or waist accessory, or layered clothing, in Roblox's item grid (any tab, Recent included) adds it instead of swapping out the one of the same type, up to the totals in Roblox's avatar rules (10 accessories); clicking a worn one takes it off. Roblox's own editor handles every click; ROXTRA corrects the list it sends from what you really wear and marks the worn cards. Shirts, pants and bodies still replace their slot; outfits, bundles and emotes stay Roblox's (tested on a stand-in editor; needs a logged-in check of Roblox's real request)
- ✅ "Advanced" button under Roblox's avatar preview (on by default, setting "\"Advanced\" button under the avatar preview"): Wear by ID (asset IDs or item links, on top of what you wear, names and errors shown), the worn list with Remove, layered-clothing order by a grip (mouse or keyboard), and Adjust (position / rotation / scale of hats and face, neck, shoulder, front, back accessories within the bounds of Roblox's avatar rules). Each change is one click on its button (tested on a stand-in page; needs a logged-in check)
- ✅ Quick tools below your avatar (on by default, setting "Quick tools below your avatar"; includes the Advanced panel): Save as outfit, Update outfit (pick one, asks first), Copy IDs, Wear by ID / worn list / adjust (folded), R6 / R15, Open ROXTRA avatar tools. Save as outfit is left out while the staged editor is on: its own Save has it. Always visible, also on the Avatars tab
- ✅ Staged editor on Roblox's page (off by default, setting "ROXTRA avatar editor" with sub-switches for the 3D gizmo, Currently Wearing and Recently Equipped / Added): /my/avatar gets a big live 3D preview in place of Roblox's picture, with a move / rotate / scale gizmo (X red, Y green, Z blue, Snap, Shift switches it) on the selected accessory and an editor card (Position, Rotation, Scale sliders + numbers within avatar-rules' bounds, MODIFIED badges, Reset). Every change is STAGED: item cards in Roblox's grid or the Recently Equipped / Recently Added list, take off, layer order, wear by ID and Facial Animation only change the preview; Undo / Redo / Discard send nothing; Save sends one request with the whole list (Save as new outfit in its menu). A View menu: 2D, Thumbnail, Scene, Fullscreen, camera reset. Currently Wearing shows the count, groups, Off Sale badges and Advanced. Icons on Roblox's tabs. If the avatar cannot be read Roblox's editor stays as it was (tested on a stand-in page; needs a logged-in check)
- ✅ All avatar editor tabs on screen (on by default, setting "Show all avatar editor tabs (no sideways scrolling)"): Roblox's tab row wraps onto rows instead of hiding Backgrounds, Animations and ROXTRA behind the arrow scroller, and each tab's category menu wraps its columns into a grid. Styling only, nothing sent (tested on a stand-in editor page; needs a logged-in check of the real arrows and menus)
- ✅ Outfits with deleted items (on by default, setting "Fix outfits with deleted items"): an outfit that shows Roblox's gray placeholder because one of its items was deleted or moderated gets a small "1 item unavailable" badge and a picture of the outfit without those items (rendered by Roblox, cached a day). Only outfits on screen are checked, in one batched request. Clicking it lists the missing items (name and ID) and offers Wear the rest or Cancel; the avatar tools' Wear does the same. Healthy outfits keep Roblox's own click. A picture that fails is asked for again later (detection checked against the real public endpoints, logged out; the editor part tested on a stand-in page; needs a logged-in check)
- ✅ Roblox's own avatar editor, search and filters (on by default, settings "Search the items on the page" and "Filters next to that search"): one bar above the items finds them by name, and filters by creator, price, on or off sale and Limited. It works on the items Roblox has loaded. A search sends nothing; a filter reads the items' details in groups.
- ✅ Roblox's own avatar editor, preview stays in view (on by default, setting "Keep the preview in view"): the avatar stays beside the items while you scroll. It does nothing where Roblox pins it itself.
- ✅ Roblox's own avatar editor, R6 without the warning (off by default, setting "Switch to R6 without the warning"): your own click on the R6 switch also answers Roblox's question. No other dialog is ever answered.
- ✅ Item and bundle pages open in 3D with the item on your own avatar (setting "Open item pages in 3D": On my avatar (default) / Item only / Off). The item replaces what you wear in the same slot; bundles put on every part. Switch "On my avatar / Item only" in the view; "2D" goes back. Roblox's own 3D button opens this view. The 2D picture stays until the model is drawn (no jump). Preview only: your avatar never changes. Renders cached per tab. Logged out: stays 2D (Roblox builds 3D only for logged-in viewers). Emotes play on a stand-in body. (Tested with stand-in answers and logged out live; needs a logged-in check)

## Items and inventory
- ✅ Recently viewed items appear in History on item pages and on the Marketplace, with Copy ID and Clear history. The list says when one got cheaper or dearer, went off sale or came back (own switch).
- ✅ Market insights on Limiteds: one row with the Rolimons Value (against RAP, with Projected / Hyped / Rare), demand, 14-day trend and sales per day. "More" opens the lowest resale against value with the number of resellers, a Rolimons link, a price chart with average sale price, estimated RAP and a Value line, volume bars, 30 / 90 / 180-day ranges and a hover / keyboard tooltip with exact numbers, and low, high and average over 30, 90 and 180 days. The chart is loaded, and the resellers are asked for, only when More is opened; Rolimons is the shared 10-minute cached table (item.rolimons switches that part off)
- ✅ UGC Tester: paste asset IDs, item or bundle links and try them on your avatar or a gray mannequin in 3D, mix several, switch R15 / R6 and one body color; emotes, animations and images are listed with the reason they cannot be shown. Opens from Test on avatar in an item's 3D view, the Tools menu of the avatar editor, or roblox.com/my/avatar#rx-ugc (=ids). Render requests and reads only: your real avatar never changes
- ✅ Price floor; on Limiteds, the Robux you keep when you resell one (70%, or 50% when the community made it); details of hidden or moderated items
- ✅ Item alerts for price drops, sales and a target price (off by default), plus new releases from up to 10 watched creators (players or communities, added on the Activity page). The Activity page keeps a log.
- ✅ Remove favorites from the grid after confirmation (off by default)
- ✅ Bundles an item comes in; owned since and last equipped
- ✅ Items in this bundle: every item of a bundle with its asset ID, Copy on each and Copy all IDs (checked live on a bundle page, logged out)
- ✅ ROXTRA inventory and favorites panel with archive
- ✅ Limiteds values in the inventory panel: total Value, RAP and count, the most valuable items with Rolimons links, Value and demand chips on each card, Value sort, Count all (up to 1,000 limiteds, cached 10 minutes). "Unhide all" brings back everything you hid in this inventory, with Undo. Page mode (off by default) shows the panel in place of Roblox's inventory and favorites pages.
- ✅ "Owned" tick on marketplace cards of items you own (tested with stand-in answers; needs a logged-in check)
- ✅ "Hide owned" switch on the Marketplace: hides the cards that carry the Owned tick; your choice is remembered
- ✅ "12 left" on limited cards: copies still in stock, or Sold out; works logged out
- ✅ Buy from the Marketplace card (on by default): hovering a card shows Buy (Get for free items) next to Roblox's own button, relabelled "Add to cart", so Roblox's cart and bulk checkout keep working. Buy re-reads the price, checks you don't own it, then always asks first: picture, name, seller, exact price, Plus estimate, your balance and the balance after. Only that confirm sends one purchase, the request Roblox's own item page sends. Limiteds open their item page. Clear messages for not enough Robux, price changed, sold out, off sale, already owned. After an unclear answer it says "Not confirmed" and asks before a second try; all tabs and remote control share that memory. Tested with stand-in pages and mocked purchases only; the first real purchase needs a check by you
- ✅ Friends who own this: a link in the Details row; asks about up to 100 friends only when you click
- ✅ When friends got the item: a button under the friends who own it; reads up to 10 inventories, only when you press it (stand-in test; needs a check with a real login)
- ✅ Previous price of off-sale items: "Last on sale Mar 4, 2025 for R$ 75" on the item page and "was R$ 75" on cards (stand-in test)
- ✅ More item attributes: particles, scripts, sounds, lights, fire, smoke, trails and "Can't be sold in games" in the item's facts, read from its file (stand-in test)
- ✅ Featured collections at the top of the Marketplace's front page, one at a time, with when they end (off by default; stand-in test, needs a logged-in check)
- ✅ Price on items you own, which Roblox hides
- ✅ RAP after you buy: an estimate of RAP if you bought at the lowest resale price
- ✅ Hidden sale timer: "Leaves sale in 3 days" on limited-time items
- ✅ Also sold in these games: the games where an item can be bought
- ✅ Wear / Take off from the item page: opens a confirm card first (off by default)
- ✅ Item pages: Updated date and sales under Roblox's Created row; a File row with Download (.rbxm), Content (the images and meshes an item uses) and Explorer (what is inside the file, as a tree); downloads for a clothing template, image, sound, texture or mesh, also as two icons next to the cart and on Creator Store pages
- ✅ Creator Store and Creator Hub (create.roblox.com), on by default: Animated Images play where Roblox shows a blank picture; an asset the store "couldn't find" gets a card with its public details and Download; every row of a place's version history gets a Download button that saves that version for Studio.
- ✅ Favorite button in the Creator Store (off by default): next to Download, with the number of favorites. It asks before it adds or removes one.
- ✅ Version list with Save on items you created (needs a check on your own item)

## Trades
- ✅ Rolimons values, a fair-trade band (1 to 25%, you choose), a risk score and color pills on trade rows
- ✅ Search and filter trades; completed dates; recent items
- ✅ Trade rules start in simulation mode when enabled. Live mode allows confirmed batches of declines (received) or cancellations (sent). Both switches start off. Automatic declines are unavailable.
- ✅ Block button on received trades and trade notifications, also for a declined trade (both off by default)
- ✅ Values on Roblox's own trade page: Value, RAP, demand, trend and Projected/Rare/Hyped under each item, the result card with Value and RAP totals per side (Robux after Roblox's 30% fee; a missing price says "Unknown" or "at least"), the result in Robux and % (green gain, red loss), and a W/L chip on list rows. Uses the same cached Rolimons list. Built from the owner's screenshots of the new layout with no dependence on Roblox's class names; tested on a stand-in page, needs a check on the real /trades
- ✅ Trade card under both sides (Rolimons-style): Value and RAP per side, a give/get bar, the result in Robux and %, Projected warnings and Rolimons links per item. Detail level Beginner / Advanced / Expert (Expert adds an item table with demand, trend, flags and serials); serials and counting received Robux after the fee are switches. Every trade row on screen gets its W/L chip: details are read one at a time, a 429 is waited out, and each trade is read once per tab session.
- ✅ On that card (stand-in pages only): a second result "With demand and trend" with its reasons, where projected items never count as good; on received and sent trades also "Price risk of the items you get", the score of Trade insights ("Unknown" when nothing can be scored). Short name and trend per item
- ✅ Completed trades history in Trade insights: best and worst trade and a net-profit-over-time line; Item page and Rolimons links on every item
- ✅ Trade warning (on by default): Roblox's own box that asks to send or accept a trade shows both sides' Value and RAP and what you would lose. Anything it can't read means "can't judge", never "fair". It presses nothing and reads Roblox's English words. Tested with stand-in pages; needs a check on real Roblox
- ✅ Trade card on hover, on Roblox's rows and in Trade insights (on by default; the partner's name opens the player card): both sides' items, Value and RAP, and at its foot links to the partner's profile, a new trade and Rolimons, and a button that copies the trade ID
- ✅ Proof picture of a completed trade (on by default): a PNG made on your device from Roblox's record of the trade; its values are today's and it says so

## Money
- ✅ Exact Robux balance on hover and estimated balance after a purchase. Currency conversion starts off.
- ✅ Top-bar Robux balance with more digits when Roblox rounds it ("1.23M" instead of "1M+"; one, two or three decimals, the full number, or Roblox's default). Two decimals by default; tested with stand-in pages, needs a check on a real logged-in top bar
- ✅ On the Plus page (on by default): what Plus saved you, and how many Robux you can still send in 24 hours and in 30 days. A number Roblox doesn't give is "unknown"
- ✅ Send Robux from a profile (off by default): a whole amount you type, always a confirm, sent once. A transfer without a clear answer blocks the next one until Roblox's own history shows it, or until you looked and confirm that it was not sent. When Roblox wants a security check it stops and says so. Tested with stand-in answers; needs a check on real Roblox
- ✅ Community funds in the top bar (off by default): the Robux of the communities you own, or of the IDs you list; its panel has each community and what is pending
- ✅ Text style of the worth in Robux tips: bold, italic or plain
- ✅ Roblox Plus: a member's discount beside an item's price (Roblox's prices have it already) and, with "Show Plus prices" on Always, what things would cost with Plus for someone without. Offers over R$ 1,000,000 get no Plus line
- ✅ Spending panel on Transactions: chart, filters, CSV download, private-server subscriptions, and an estimate of your pending Robux
- ✅ Revenue analytics under Roblox's Summary table on Transactions (loads on Show): revenue per day or week, this period vs the previous one, pending Robux, balance, DevEx value, revenue by category, best sellers, CSV. Tested with stand-in pages; needs a check on a real logged-in Transactions page

## Creator
- ✅ Creator dashboard (gear menu → "Creator dashboard", Power Search, or `/my/account?roxtra=creator`): up to 200 games per owner (you and communities you own) with icon, playing now, visits, favorites, likes and like ratio, created and updated dates and a Creator Hub link; totals, sorting, filter and CSV download. Built and tested with stand-in data; needs a check on a real creator account
- ✅ Your Robux totals per day, week, month or year, creator income and what it is worth at the DevEx rate
- ✅ Community money where your role permits (checks 25 other communities per press): funds, pending Robux, revenue summary and recent transactions (hidden quietly when Roblox says no)

The read-only dashboard loads data on demand. Cache times range from 1 to 10 minutes by data type. The dashboard does not refresh automatically.

## Communities
- ✅ Hidden games button on a community
- ✅ Community creation date, visits and funds where permitted. Roblox supplies the role. Bulk leave starts off.
- ✅ Member check that flags suspicious members
- ✅ Community page layout (Edit layout, the small sliders button next to the community's ... menu): reorder and hide Announcements, Games, Top Community Posts, Events, Payouts and any section Roblox adds, plus the pills, description, owner cards and cover photo; drag, arrows (keyboard) and show/hide like the Home editor. One layout for every community or "Only for this community". Pure CSS on Roblox's own tags, applied before the page draws (2026-12-20, markup captured live)
- ✅ Folders and drag order for the Communities list, Alt+Up / Alt+Down to move a focused row; kept on this computer only (on by default since 2026-12-20; Roblox's one-row "Primary" list is left alone)
- ✅ Better Communities list: search as you type, sort by name, members or your role, owned first, pins, compact mode, your role / Owner badge and member count on each row, funds of the first 8 communities you own, and quick links (Configure, Revenue, Members, Audit log) on owned rows: they fade in over the lines under the name on hover or keyboard focus, and the row keeps its height. Row markup checked live 2026-12-20; the bar sits right above Roblox's scrolling list (it had been drawn below it, off screen) and hides its own search box next to Roblox's
- ✅ Pending join requests list at the end of the Communities list (off by default since 2026-12-17; a saved "on" from before is reset once)
- ✅ Community tools on the Configure page (closed until opened): Members (role filter, search, last online where Roblox shares it, CSV), Roles (member counts, role IDs, permission comparisons, CSV and [Agent JSON](README.md#compare-roles-with-a-local-agent)), Audit log (action and date filters, search, CSV), Revenue analytics (as on Transactions, plus funds available and the community revenue summary). Tabs follow Roblox's sections and show only what your role may see. Stand-in tested; the Configure page markup needs a logged-in check
- ✅ Bulk role change and bulk exile in the Configure Members tab: off by default, then a switch on the page, then a confirm with the exact count; one member about every 1.1 s, Stop button; never you, the owner or anyone at or above your rank. Stand-in tested only, never run against the real site

## Search and shortcuts
- ✅ Power Search (Ctrl+K; a button beside Roblox's search box is off by default): users, games, items, communities, Creator Docs, DevForum and your own games. Paste an id or a link and choose what it is; See all; copy id or link; Inventory and Trade actions on people; `> clear` empties the history
- ✅ Suggestions in Roblox's top-bar search box: friends first (with pictures), the exact username (banned accounts too, with a Banned tag), people, games, communities and items; arrow keys and Enter; Roblox's own "in Games / Marketplace" rows stay below. Loads on the first click into the box (checked live logged out; the friends part needs a logged-in check)
- ✅ "Open in Power Search" as the last suggestion row: opens Power Search with what you typed (arrow keys reach it too)
- ✅ Banned users in People search: an exact username or user ID of a banned account shows as the first result with its real name, rebuilt picture and a Banned tag (checked live logged out; the rebuilt picture needs a logged-in session)
- ✅ Right-click a supported link on Roblox (game, item, player, community, badge, pass): Copy ID or Copy clean link; on a game, Copy universe ID

## Accounts
- ✅ Local account switcher (on by default). Turn it off in Accounts settings to use Roblox's own switcher.
- ✅ Add an account by its cookie, with a check and a confirm
- ✅ When enabled, ROXTRA opens from the sidebar arrow beside your profile or "Switch Accounts" in the gear menu
- ✅ Saved logins need a passphrase and are encrypted with it; ROXTRA refuses to save one without it
- ✅ At the end of Account info: if this is your first account and if you are in the Trusted Creator Program; a Light / Dark switch for the theme saved on your account (off by default, asks first)
- ✅ Up to 12 accounts with labels, colours and your own order; unlock and search in the switcher window; export, import and erase; recovery after an interrupted account check. Not in incognito windows

## Chat
- ✅ "Mark all as read" in Roblox's chat header (on by default): one click marks every unread conversation read through Roblox's own chat service, 20 at a time. Nothing floats over the chat
- ✅ Hide chat unread badges (off by default)
- Both tested with stand-in chat markup and mocked requests only; needs a check on a logged-in page

## Privacy and streaming
- ✅ Streamer mode (off by default): presets Streaming, Recording and Custom, over ten parts you can switch: Robux, your name, friends, chat, communities, transactions, trades, servers, personal details (email, phone, birthday) and ROXTRA's own panels. A pill shows that it is on. It hides what ROXTRA knows about: look at your page before you go live
- ✅ Quick privacy buttons ask before changing account settings (off by default)
- ✅ The same quick privacy buttons from the top bar, on any page (off by default)
- ✅ Appear offline, or as In Studio (both off by default): asks once per account; the rule behind Appear offline goes when you switch it off, change account or update ROXTRA. In a game you still show as playing
- ✅ A reminder above the login form to look at the address first
- ✅ Bulk unblock asks for confirmation (off by default)

## Look and speed
- ✅ Follow Roblox’s theme and adjust corner roundness, font and page width. AMOLED black and custom accents start off.
- ✅ Theme packs (Look & layout > Theme packs): one JSON file re-colors the whole site (34 color tokens on Roblox's own variables and parts, corners, page width, fonts, 7 image slots, 25 icon slots, optional CSS the user must allow). Import a file or pasted JSON, preview with contrast notes, apply, remove, export your current look. Built in: Classic 2012, Midnight Red, Paper, Terminal. Every pack is sanitized (colors, rbxcdn/data images only, SVG allow-list, CSS without @import/foreign url()/ROXTRA targets) and injected at page start with no flash. Theme creator ("Create a theme" / "Edit in creator", loaded on click): click any part of a page preview to edit its colors and corners for light and dark, with contrast hints, Undo and Apply/Export; Appearance > Theme creator switches Visual / Classic (all fields in a list). Guide for people and AI chats: [docs/THEMING.md](docs/THEMING.md). Logged-in sidebar and top-bar icon slots are not yet checked on a real session.
- ✅ Shared section headers with shortcuts to feature settings. Shared type styles start at 12px. Native controls can inherit smaller text.
- ✅ Retro options: classic top bar, flat buttons, tighter spacing, gray 2016 page with white boxes in light mode (off by default)
- ✅ Your own pictures (off by default): page background with dimming and blur (text stays readable), top bar logo, browser tab icon. From a data:image value or a link on rbxcdn.com, never another server
- ✅ Any Google Font by name or link (off by default; your browser gets it from Google)
- ✅ Scrollbar: match the theme, your own width, corners and colors, or hidden (off by default)
- ✅ Looks (off by default): restyle all of Roblox as Stage, Ember, True black, Daylight or Block, with five highlight colors, the menu on the side or along the top, and an optional big banner with Play on Home. A theme pack or your own font, corners, colors, background and logo still win
- ✅ Avatar pictures without the backgrounds or frames players chose (off by default, from the next page on)
- ✅ Names on pasted Roblox links (on by default): a pasted link to a player, community, game or item in a description shows its picture and name
- ✅ Small layout fixes (on by default): Home headings clickable on their words only, full game names on profiles, a bigger remove button in the cart, the bell closer to its neighbors, no footer flashing up while a page loads, room kept for the Marketplace's search bar and filters
- ✅ Left menu modes (off by default, Layout group): tiny (icons only, names as tooltips), Roblox's menu button opens and closes the menu at every width (closed state kept), pinned open on narrow windows; hide the Roblox Plus link (Cleanup). Your age group (13+ / <13) beside your name on the top bar and a "Voice banned until ..." line under your name while voice chat is suspended (one request each, kept 10 minutes). Game card size (compact / large) and Lock sideways scrolling for the game rows on Home and Charts. Built against Roblox's Navigation bundle and stylesheet, tested on stand-in pages, need a check while logged in
- ✅ Buttons in the top bar (off by default): friend requests and messages with what is waiting, and the Roblox beta programs offered to you (joining and leaving ask first). The Layout editor can reorder and hide them
- ✅ Roblox's Kids or Select look on any account, and your own words (or nothing) in the label beside the logo (off by default); a Web Client link in the left menu (off by default); your verified mark beside your name there
- ✅ Use Layout in the gear menu (or Customize Home on the Home page) to edit sidebar and top-bar links, arrange or hide Home sections and import or export layouts. Hide chat starts off.
- ✅ Custom CSS and reduced animations (reduced animations start off)
- ✅ Smoother animations (off by default, Performance > "Smoother animations", may cost some performance): tiles lift 2 px on hover, menus/dropdowns/popovers slide in, dialogs fade and grow in, tab panes and page content fade in, buttons press, smooth page scrolling. Styling only; Roblox's own transitions win. Off under the system reduced-motion setting and while "Reduce animations" is on
- ✅ Draw Home's long last list of games only when you scroll near it, cache requests and share waits for page elements. Individual lists still watch for changes.
- ✅ Use fewer visual effects (off by default): no background blur, looping profile effects held still, ROXTRA 3D previews turn only while pointed at
- ✅ Cleanup switches (all off by default): hide Play in browser, Ignore All on friend requests, the friend request and message counts in the left menu, the Download app link, the Add friends tile on Home, and Roblox Plus ads on pages (stand-in tested)
- ✅ Nine small pictures of ROXTRA's own for games without an icon (off by default), Date format for ROXTRA's own panels (9 formats), Hide the Buy Robux bonus banner (off by default)

## Settings
- ✅ One settings page with every setting, on its own and inside Roblox's own settings (/my/account), with one search over both. Eleven sections with small groups, one line per setting, and beside the list a real clip of what the setting does.
- ✅ Presets, Your changes, Undo after a change or a reset, export and import (settings, friend pins, categories and titles; private notes are not in the file), and a live example for 72 settings
- ✅ Toolbar popup: switches for the page you are on, the Streamer mode switch and the remote control row
- ✅ Activity page: what alerts found, with a friend picker, an account picker and the item alerts list

## Remote control from a chat (MCP)
Off until you choose **Connect MCP** in the toolbar popup. It needs the [Windows helper](README.md#windows-setup-for-the-unpacked-vivaldi-extension) and works through your browser. Calls run without a question: only connect a chat you trust with your accounts.
- ✅ 84 tools: accounts, communities and roles, raw Roblox requests, batches, Open Cloud keys, experiences and their numbers, uploads and listings, data stores, servers, bans, ads, trades, buying, payouts, friends, messages, avatar and outfits. `roxtra_help` lists them
- ✅ Dry run on writes that have it: shows the exact change and sends nothing. Purchases need the exact price you agreed to, and one with an unknown outcome is not repeated by itself
- ✅ MCP activity in the popup: the last 100 calls with tool, target, result and an undo hint; Clear activity; Disconnect + revoke
- ✅ Share with MCP on the Configure page's Roles tab: one comparison of two roles; the [offline reader](README.md#compare-roles-with-a-local-agent) works without any connection

## Not done or not possible
- The 40% method: waiting for your go.
- Roblox refused the original region lookup on December 16. City results and the effect of lookup requests on running sessions remain unverified.
- Limited hold period: skipped.
- Community joined date is unavailable. API requirements are unverified.
- Firefox builds successfully. Browser behavior is unverified.
- Roblox Plus prices for someone without Plus reckon with 10%, or with 20% when set by hand.
- BTRoblox features still missing (small chat button, hide friend activity on tiles, bulk remove from inventory, and a few others): see docs/port/specs/btroblox-gap.md for why.

## Desktop item previews

- Hover over a Marketplace or Inventory card, or focus it with the keyboard, for 350 ms. Supported emotes play in the card. Items rotate in 3D. Classic clothing appears on a mannequin. Bundles need a renderable outfit.
- Roblox's own animations take priority. Unavailable previews keep the original image. Reduced motion disables ROXTRA playback. Turn off **Preview items on hover** under **Items** to keep only native previews. The item page's 3D button is separate.
