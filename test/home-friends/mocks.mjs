// A stand-in for Roblox's Home and Friends pages and the answers behind them. Markup as in test/e2e-home.mjs and test/e2e-friendcat.mjs.
// Roblox's friends list has sent EMPTY names since December 2026: so does this one. Names come from the users service.
export const ME = 10;
const ago = (ms) => new Date(Date.now() - ms).toISOString(), HOUR = 3_600_000;
/** id, @name, display name, presence type, game, place, root place, universe, last online */
export const FRIENDS = [
  [101, "zed", "Zed Z", 2, "Adopt Me!", 11, 10, 99], [102, "amy", "Amy", 2, "Adopt Me!", 12, 10, 99], [103, "bo", "Bo", 2, "Blox <b>Fruits</b>", 21, 20, 55],
  [104, "cy", "Cy", 3, "My Obby"], [105, "dee", "Dee", 1, "Website"], [106, "eve", "Eve", 0, "", 0, 0, 0, ago(3 * HOUR)], [107, "fay", "Fay", 0, "", 0, 0, 0, "0001-01-01T00:00:00Z"],
  [108, "gus", "Gus", 2, "Blox <b>Fruits</b>", 22, 20, 55], [109, "hal", "Hal", 0, "", 0, 0, 0, ago(48 * HOUR)], [110, "ivy", "Ivy", 1, "Website"], [111, "jo", "Jo", 0, "", 0, 0, 0, ago(16 * 24 * HOUR)], [112, "kit", "Kit", null],
];
const BADGE = { 1: "online icon-online", 2: "game icon-game", 3: "studio icon-studio" }; // Roblox keeps it live
const tile = ([id, , shown, type, where]) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"></span></a><div class="avatar-status">${BADGE[type] ? `<span data-testid="presence-icon" class="${BADGE[type]}" title="${where}"></span>` : ""}</div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${shown}</span></div>${type === 2 ? `<div class="content-muted">${where}</div>` : ""}</a></div></button></div></div></div>`;
const ADD = `<div class="friends-carousel-tile"><button type="button" class="options-dropdown" id="friend-tile-button"><a class="flex flex-col gap-xsmall" href="/users/friends"><div class="add-friends-icon-container">+</div><div data-testid="friends-carousel-tile-labels"><div class="text-title-small"><span class="text-truncate-end">Add Friends</span></div></div></a></button></div>`; // no div around it, unlike a friend
const game = ([u, p, name, players]) => `<div id="collection-carousel-item" class="ci"><div class="height-full"><div class="sdui-game-tile"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/x?placeId=${p}&amp;universeId=${u}"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><div data-sdui-text="true" class="text-title-medium">${name}</div></a><div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer"><div data-testid="tile-footer-left"><span data-sdui-text="true">90%</span></div><div data-testid="tile-footer-right">${players ? `<span class="icon-filled-person-play"></span><span data-sdui-text="true">${players}</span>` : ""}</div></div></div></div></div></div>`;
const section = (sort, title, games) => `<div class="${sort.toLowerCase()}-section"><div data-testid="section-header-title-subtitle-container" href="/charts/v2/${sort}" aria-label="${title}"><h2>${title}</h2></div><div class="scroller" id="${sort}">${games.map(game).join("")}</div></div>`;
/** The other Home Roblox has: classic cards. With a friend in the game a card shows the friend and no count. */
const classicCard = ([u, p, name, players]) => `<li class="list-item game-card game-tile"><div class="game-card-container" data-testid="game-tile"><a href="https://www.roblox.com/games/${p}/x?placeId=${p}&amp;universeId=${u}" class="game-card-link" id="${u}"><div class="game-card-thumb-container"><span class="thumbnail-2d-container game-tile-thumb"><img alt="${name}" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></span></div><div class="game-card-name game-name-title" title="${name}">${name}</div>${players ? `<div class="game-card-info" data-testid="game-tile-stats-rating"><span class="info-label icon-votes-gray"></span><span class="info-label vote-percentage-label">90%</span><span class="info-label icon-playing-counts-gray"></span><span class="info-label playing-counts-label">${players}</span></div>` : '<div class="game-card-friend-info game-card-info" data-testid="game-tile-stats-friends"><div class="info-avatar">o</div></div>'}</a></div></li>`;
export const classic = (sort, title, games) => `<div class="game-sort-carousel-wrapper"><div class="home-sort-header-container"><a href="/charts/v2/${sort}" aria-label="${title}" data-testid="section-header-title-subtitle-container"><span data-testid="text-icon-row-text" data-sdui-text="true">${title}</span></a></div><div class="horizontally-scrollable"><ul class="hlist games game-cards game-tile-list" id="${sort}" style="display:flex;list-style:none;padding:0;margin:0">${games.map(classicCard).join("")}</ul></div></div>`;
const CSS = `li.game-card{flex:none;width:164px}.game-card-link{display:flex;flex-direction:column}.game-card-link img{width:150px;height:150px}body{margin:0;font:14px/20px Arial,sans-serif;background:#121215;color:#d5d7dd}#HomeContainer{max-width:980px;margin:0 auto;padding:12px}h2{font-size:20px;margin:16px 0 8px}
.friends-carousel-container,.friends-carousel-list-container-not-full,.scroller{display:flex;gap:12px}.friends-carousel-list-container-not-full,.scroller{overflow-x:auto;padding:4px;flex:1}.friends-carousel-tile{width:92px;text-align:center}
.avatar-card-image,.add-friends-icon-container{display:block;width:92px;height:92px;border-radius:50%;background:#33353d}.flex{display:flex}.flex-col,[data-testid=friends-carousel-tile-labels]{display:flex;flex-direction:column;gap:4px}[data-testid=friends-carousel-tile-labels]{gap:2px}.content-muted{font-size:10px;line-height:12px;height:12px;overflow:hidden}button.options-dropdown{all:unset;display:block}a{color:inherit;text-decoration:none}
.text-truncate-end{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.ci{flex:none;width:150px}.ci img{display:block;width:150px;height:150px;border-radius:8px;background:#33353d}.sdui-game-tile-footer{display:flex;gap:10px;font-size:12px}`;
export const CONTINUE = [[1, 100, "Alpha", "12K"], [2, 200, "Beta", ""], [3, 300, "Gamma", "1.2M"], [4, 400, "Delta", "45K"]];
/** Like Roblox since December 2026: it measures the row and draws one friend for every 110 px, never the others. */
const FITS = `for (const box of document.querySelectorAll(".friends-carousel-container")) { const list = box.firstElementChild, all = [...list.children], fit = () => all.forEach((el, i) => { if ((i < Math.floor(box.offsetWidth / 110)) !== el.isConnected) el.isConnected ? el.remove() : list.append(el); }); fit(); new ResizeObserver(fit).observe(box); }`;
/** `gap`: empty pixels above the friends row, to test that nothing is asked while it is far below. */
export const homePage = ({ gap = 0, friends = FRIENDS, row = section } = {}) => `<!doctype html><html><head><title>Home</title><meta name="user-data" data-userid="${ME}" data-name="me" data-displayname="Me"><style>${CSS}</style></head><body class="rbx-body dark-theme"><div class="content"><div id="HomeContainer"><div class="section"><div class="col-xs-12 container-header"><h1>Home</h1></div></div><div><div style="height:${gap}px"></div><div class="game-home-page-container"><div class="wrap">
<div class="sdui-feed-item-container"><div data-testid="hero-unit" style="height:120px">Event</div></div>${section("Recommended", "Recommended For You", [[9, 900, "Zeta", ""], [3, 300, "Gamma", "1.2M"]])}
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2>Friends (${friends.length})</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full">${ADD}${friends.map(tile).join("")}</div></div></div></div></div>
${row("Continue", "Continue", CONTINUE)}${row("Favorites", "Favorites", [[4, 400, "Delta", "45K"]])}</div></div></div></div></div><script>${FITS}</script></body></html>`;

const PIXEL = "https://tr.rbxcdn.com/x.webp";
/** Answers for everything Home may ask. `log` gets "path ids" for each request; `over` replaces or adds routes. */
export function homeRoutes(log = [], over = {}) {
  const ids = (q, key) => { const l = JSON.parse(q.postData() ?? "{}")[key] ?? []; return l; };
  const url = (q) => new URL(q.url());
  return {
    "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "me", displayName: "Me" },
    "https://users.roblox.com/v1/users": (q) => { const l = ids(q, "userIds"); log.push(`names ${l}`); return { json: { data: [...FRIENDS, ...REQUESTS.map((r) => [r.id, r.person, r.person])].filter((f) => l.includes(f[0])).map(([id, name, displayName]) => ({ id, name, displayName })) } }; },
    [`https://friends.roblox.com/v1/users/${ME}/friends`]: () => { log.push("friends"); return { json: { data: FRIENDS.map(([id]) => ({ id, name: "", displayName: "" })) } }; },
    "https://presence.roblox.com/v1/presence/users": (q) => { const l = ids(q, "userIds"); log.push(`status ${l}`); return { json: { userPresences: FRIENDS.filter((f) => f[3] !== null && l.includes(f[0])).map(([userId, , , userPresenceType, lastLocation, placeId, rootPlaceId, universeId, lastOnline]) => ({ userId, userPresenceType, lastLocation, placeId, rootPlaceId, universeId, gameId: null, lastOnline })) } }; },
    "https://games.roblox.com/v1/games/multiget-place-details*": (q) => { const l = url(q).searchParams.getAll("placeIds").map(Number); log.push(`places ${l}`); return { json: l.flatMap((placeId) => { const name = { 11: "Nursery", 12: "Adopt Me!", 21: "Sea <i>One</i>" }[placeId]; return name ? [{ placeId, name }] : []; }) }; },
    "https://apis.roblox.com/search-landing-page-api/v1*": () => { log.push("recent"); return { json: { sorts: [{ sortId: "RecentlyVisited", games: [{ universeId: 3, rootPlaceId: 300, name: "Gamma" }, { universeId: 1, rootPlaceId: 100, name: "Alpha" }, { universeId: 7, rootPlaceId: 700, name: "Sevens <b>x</b>" }] }] } }; },
    "https://develop.roblox.com/v1/universes/multiget*": (q) => { log.push("private"); return { json: { data: url(q).searchParams.getAll("ids").map(Number).filter((id) => id === 8800).map((id) => ({ id, name: "Test Place", rootPlaceId: 88000, privacyType: "Private" })) } }; },
    "https://games.roblox.com/v1/games?universeIds=*": (q) => { const l = url(q).searchParams.get("universeIds").split(",").map(Number); log.push(`games ${l}`); return { json: { data: l.map((id) => ({ id, name: { 99: "Adopt Me!", 55: "Blox Fruits" }[id] ?? `Game ${id}`, playing: id * 1000 })) } }; },
    "https://thumbnails.roblox.com/*": (q) => { const u = url(q); return { json: { data: (u.searchParams.get("userIds") ?? u.searchParams.get("universeIds") ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: PIXEL })) } }; },
    "https://tr.rbxcdn.com/*": {},
    ...over,
  };
}
export const put = (b, data) => b.worker.evaluate((d) => chrome.storage.local.set(d), data);
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
/** Local day n days back, and the storage key of its month for the mock account. */
export const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const month = (n = 0, who = ME) => `rx.pt.m.${day(n).slice(0, 7)}@${who}`;

// ── /users/friends ──
const BANNED = 666;
const card = ([id, , shown, type]) => `<li id="${id}" class="list-item avatar-card"><div class="avatar-card-container"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"></span></a></div><div class="avatar-card-caption"><span><div class="avatar-name-container"><a class="text-overflow avatar-name" href="/users/${id}/profile">${shown}</a></div><div class="avatar-card-label">@</div><div class="avatar-card-label">${type ? "Online" : "Offline"}</div></span></div></div></div></li>`;
const bannedCard = `<li id="${BANNED}" class="list-item avatar-card"><div class="avatar-card-container disabled"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody"><span class="thumbnail-2d-container icon-blocked avatar-card-image"></span></div><div class="avatar-card-caption has-menu"><span><div class="avatar-name-container"><div class="text-overflow avatar-name">Account Deleted</div></div><div class="avatar-card-label">@Account Deleted</div><div class="avatar-card-label">Inactive</div></span></div></div></div></li>`;
const FCSS = `body{margin:0;font:14px/20px Arial,sans-serif;background:#121215;color:#d5d7dd}#content{max-width:980px;margin:0 auto;padding:12px}ul{list-style:none;margin:0;padding:0}.avatar-cards .list-item{float:left;width:150px;margin:0 12px 20px 0}
.avatar-card-image{display:block;width:150px;height:150px;border-radius:8px;background:#33353d}.avatar-card-caption{padding-top:6px}a{color:inherit;text-decoration:none}.avatar-name{font-weight:600}.avatar-card-label{font-size:12px;color:#9aa}.disabled{opacity:.5}`;
export const cards = (friends = FRIENDS, banned = true) => friends.map(card).join("") + (banned ? bannedCard : "");
export const friendsPage = ({ friends = FRIENDS } = {}) => `<!doctype html><html><head><title>Friends</title><meta name="user-data" data-userid="${ME}" data-name="me" data-displayname="Me"><style>${FCSS}</style></head><body class="rbx-body dark-theme"><div class="content" id="content"><h1>My Friends</h1>
<div class="friends-content section"><div class="container-header"><h2>Friends (${friends.length})</h2><div class="chip-filters-container"></div></div><ul class="hlist avatar-cards">${cards(friends)}</ul></div></div></body></html>`;
/** What the parts on the Friends page may send. `status`: Roblox's answer per person, default 200. */
export const friendRoutes = (log = [], status = {}) => ({
  "https://friends.roblox.com/v1/my/friends/requests*": (q) => { const next = new URL(q.url()).searchParams.get("cursor"); log.push(`requests ${next ?? "first"}`); return { json: next ? { data: REQUESTS.slice(3), nextPageCursor: null } : { data: REQUESTS.slice(0, 3), nextPageCursor: "p2" } }; },
  "https://groups.roblox.com/v1/users/*/groups/roles*": (q) => { const id = q.url().match(/users\/(\d+)/)[1]; log.push(`roles ${id}`); return { json: { data: id === "202" ? [{ group: { id: 1200769 }, role: { name: "Admin", rank: 10 } }] : [] } }; },
  "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": (q) => { log.push("created"); return { json: { userInsights: JSON.parse(q.postData()).userIds.map((id) => ({ targetUser: id, profileInsights: [{ insightCase: 4, accountCreationDateInsight: { accountCreatedDateTime: { seconds: id === "201" ? Math.floor(Date.now() / 1000) - 5 * 86400 : 1200000000 } } }] })) } }; },
  "https://friends.roblox.com/v1/users/*/unfriend": (q) => { const id = q.url().match(/users\/(\d+)/)[1]; log.push(`${q.method()} unfriend ${id}`); return { status: status[id] ?? 200, json: {} }; },
  // Roblox's list does not say who is banned, the person's own row does
  ...Object.fromEntries(REQUESTS.map((r) => [`https://users.roblox.com/v1/users/${r.id}`, () => { log.push(`user ${r.id}`); return { json: { id: r.id, name: r.person, created: "2015-01-01T00:00:00Z", isBanned: r.person === "banhammer" } }; }])),
});
export const request = (id, name, daysAgo, mutual = []) => ({ id, name: "", displayName: "", friendRequest: { sentAt: ago(daysAgo * 24 * HOUR) }, mutualFriendsList: mutual, person: name });
export const REQUESTS = [request(201, "newbie", 1), request(202, "popular", 9, ["amy", "bo", "cy"]), request(203, "banhammer", 12, ["amy"]), request(204, "oldie", 40)];
export const requestCard = (r) => card([r.id, r.person, r.person, 1]);
/** The Friends page as one app: the hash decides which cards are there, as on Roblox. */
export const tabbedPage = () => friendsPage().replace("</body>", `<script>const F=document.querySelector("ul.avatar-cards").innerHTML,R=${JSON.stringify(REQUESTS.map(requestCard).join(""))};const draw=()=>{document.querySelector("ul.avatar-cards").innerHTML=location.hash.includes("friend-requests")?R:F};draw();addEventListener("hashchange",draw)</script></body>`);

// ── /users/42/profile ──
export const THEM = 42;
/** `state`: "friend" (a menu with Unfriend), "pending" (Roblox's grey button) or "none". Roblox's Unfriend is counted in window.unfriended. */
export const profilePage = ({ state = "friend", me = ME } = {}) => `<!doctype html><html><head><title>Profile</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="me" data-displayname="Me">` : ""}<style>${FCSS}.user-profile-header{max-width:900px;margin:24px auto;padding:16px;border-radius:12px;background:#1d1e22}h1{margin:0;font-size:28px}header button{height:40px}</style></head><body class="rbx-body dark-theme">
<div class="user-profile-header"><div class="user-profile-header-info"><h1>Someone else's name</h1><div><span class="stylistic-alts-username">@page</span></div></div><div id="acts" style="display:flex;margin-top:16px">${state === "pending" ? "<button disabled>Pending</button>" : `<button>${state === "friend" ? "Friends" : "Add Friend"}</button>`}<button id="more">...</button></div><div class="buttons-show-on-mobile" style="display:none">${state === "pending" ? "<button disabled>Pending</button>" : `<button>${state === "friend" ? "Friends" : "Add Friend"}</button>`}<button>...</button></div></div><div id="menu"></div><p>Below</p>
<script>window.unfriended=0;document.querySelector("#more").onclick=()=>{document.querySelector("#menu").innerHTML='<div role="menu"><button role="menuitem">Unfriend</button></div>';document.querySelector("#menu button").onclick=()=>{window.unfriended++}}</script></body></html>`;
/** `status`: Roblox's live word for a friend request, `trust`: for a trusted friend. Change them on `world` while a test runs. */
export const profileRoutes = (log = [], world = { friend: true, status: "RequestSent", trust: "Friends" }) => ({
  "https://apis.roblox.com/profile-platform-api/v1/profiles/get": () => { log.push("relation"); return { json: { components: { UserProfileHeader: { viewerRelationship: { friendshipStatus: world.friend ? "Friends" : "NotFriends" } } } } }; },
  "https://users.roblox.com/v1/users/42": { id: THEM, name: "them", created: "2015-01-01T00:00:00Z", isBanned: false },
  "https://users.roblox.com/v1/users": { data: [{ id: THEM, name: "them", displayName: "Them" }] },
  "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [{ group: { id: 4199740 }, role: { name: "Video Star", rank: 1 } }] },
  "https://friends.roblox.com/v1/users/10/friends/statuses*": () => { log.push("live status"); return { json: { data: [{ id: THEM, status: world.status }] } }; },
  "https://friends.roblox.com/v1/user/following-exists": { followings: [] }, // the profile area's "Follows you": a read, though Roblox wants a POST
  "https://friends.roblox.com/v1/my/trusted-friends/42/status": () => { log.push("live trust"); return { json: { status: world.trust } }; },
  "https://friends.roblox.com/v1/users/42/*trusted-friend*": (q) => { log.push(`POST ${q.url().split("/").at(-1)}`); return { json: {} }; },
});

// ── hover card ──
/** Links to players and communities in open space. `openRoblox(where)` in the page puts a card like Roblox's own beside the first one. */
export const linksPage = () => `<!doctype html><html><head><title>Links</title><meta name="user-data" data-userid="${ME}" data-name="me" data-displayname="Me"><style>${FCSS}#a{position:absolute;left:200px;top:120px;width:90px;height:90px;background:#33353d}#edge{position:absolute;left:1180px;top:120px;width:90px;height:90px;background:#33353d}#b{position:absolute;left:200px;top:600px}#c{position:absolute;left:400px;top:600px}#d{position:absolute;left:640px;top:600px}#out{position:absolute;left:20px;top:860px}</style></head><body class="rbx-body dark-theme" style="height:1600px">
<a id="a" href="/users/42/profile">Them</a><a id="edge" href="/users/42/profile">Them</a><a id="b" href="/users/101/profile">Zed</a><a id="c" href="/communities/9/Builders">Builders</a><a id="d" href="/communities/configure?id=9">Configure</a><p id="out">Nothing here</p>
<script>window.openRoblox=(at,cls)=>{const a=document.querySelector(at).getBoundingClientRect(),d=document.createElement("div");d.id="native";d.className=cls;d.style.cssText="position:absolute;width:240px;height:180px;background:#444;left:"+(a.right>1200?a.right-240:a.left-20)+"px;top:"+(a.bottom+4)+"px";d.innerHTML='<a id="inner" href="/users/42/profile">Them</a><button id="join">Join</button>';document.body.append(d)}</script></body></html>`;
export const hoverRoutes = (log = []) => ({
  "https://avatar.roblox.com/v2/avatar/users/*/avatar": (q) => { log.push(`look ${q.url().match(/users\/(\d+)/)[1]}`); return { json: { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [`${k}Color3`, "A3A2A5"])), assets: [{ id: 501, name: "Red <b>Cap</b>", assetType: { id: 8, name: "Hat" } }, { id: 502, name: "Walk", assetType: { id: 55, name: "WalkAnimation" } }] } }; },
  "https://users.roblox.com/v1/users": (q) => ({ json: { data: JSON.parse(q.postData()).userIds.flatMap((id) => id === THEM ? [{ id, name: "them", displayName: "Them" }] : FRIENDS.filter((f) => f[0] === id).map(([, name, displayName]) => ({ id, name, displayName }))) } }),
  "https://users.roblox.com/v1/users/101": { id: 101, name: "zed", created: "2015-01-01T00:00:00Z", isBanned: false },
  "https://groups.roblox.com/v1/groups/9": () => { log.push("community"); return { json: { id: 9, name: "Builders Guild", description: "We <i>build</i>.", memberCount: 12345, publicEntryAllowed: false, isLocked: false, hasVerifiedBadge: false, owner: { userId: 1, username: "owner1", displayName: "Owner" }, shout: { body: "Hello all", poster: { username: "owner1", displayName: "Owner" }, updated: "2026-01-02T00:00:00Z" } } }; },
  "https://games.roblox.com/v2/groups/9/games*": { data: [{ placeVisits: 1500000 }] },
  "https://groups.roblox.com/v2/groups?groupIds=9": { data: [{ id: 9, created: "2019-05-01T00:00:00Z" }] },
});
/** Other areas run on these pages too, and their requests are not answered here. What must stay empty: friend requests of ours, and errors in our files. */
export const wrong = (b) => [...b.leaks.filter((l) => !l.startsWith("GET") && l.includes("//friends.roblox.com/")), ...b.errors.filter((e) => /home-friends/.test(e))];

/** One run shows everything: a step that fails is said, and the next one still runs. `clean` puts the page back after a failure (close what is open, pointer away).
 *  A step that later ones can't do without is given `must`: then the script ends there. */
export function steps(name, b, clean = async () => {}) {
  b.ctx.setDefaultTimeout(10_000);
  let bad = 0;
  const step = async (what, run, { must = false } = {}) => {
    try { await run(); console.log(`PASS  ${name}: ${what}`); } catch (e) {
      bad++; process.exitCode = 1;
      console.log(`FAIL  ${name}: ${what}\n${String(e?.stack ?? e).split("\n").slice(0, 25).join("\n")}`);
      if (must) throw new Error(`${name}: stopped, the rest needs "${what}"`);
      await clean().catch(() => {});
    }
  };
  return { step, done: () => console.log(bad ? `${name}: ${bad} failed` : `${name}: all passed`) };
}
