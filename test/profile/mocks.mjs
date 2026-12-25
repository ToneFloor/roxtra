// A stand-in profile page and an answer for everything a profile asks. Class names from a real page, captured 2026-12-16. Nothing reaches Roblox.
// Build first with open roots: node build.mjs --test && RX_OUT=dist-test node test/profile/<name>.browser.mjs
import { parts, welcomed } from "../fixtures/profile.mjs";
import { openBrowser } from "../browser.mjs";
export { press } from "../fixtures/profile.mjs";

export const ME = 10, THEM = 42, DAY = 86_400_000;
export const PIXEL = "https://tr.rbxcdn.com/x.webp";
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const H2 = "content-emphasis text-heading-small padding-none inline-block";
const section = (cls, title) => `<div class="${cls}"><h2 class="${H2}">${title}</h2><div class="profile-carousel" style="height:150px;background:#223">${title} (Roblox)</div></div>`;
/** Roblox's own markup of a carousel section (2026-12-22): the heading is inside, a link when there is a page with all of it. The carousel measures itself once, a moment after it is drawn. */
const LISTS = { Collections: ["profile-collections", `/users/${THEM}/inventory/`], Favorites: ["profile-favorite-experiences", `/users/${THEM}/favorites#!/places`], Store: ["profile-store", "/catalog?CreatorName=target&CreatorType=User"], Games: ["profile-experiences"], Badges: ["profile-carousel", `/users/${THEM}/inventory/#!/badges`] };
export const carousel = (title) => {
  const [cls, href] = LISTS[title], head = `<h2 class="${H2}" style="display:inline-block;margin:0;font:700 20px/24px Arial">${title}</h2>`, inner = `<div style="display:flex;flex-direction:column;gap:14px;padding-bottom:24px">${href ? `<div style="height:28px"><a href="${href}" class="items-center inline-flex">${head}<span class="icon-chevron-heavy-right">&gt;</span></a></div>` : head}<div class="row" style="height:150px;background:#223">${title} (Roblox)</div></div>`;
  return `<div class="${cls}">${cls === "profile-carousel" ? inner : `<div class="profile-carousel">${inner}</div>`}</div>`;
};
const MEASURE = `<script>new MutationObserver(() => setTimeout(() => { for (const r of document.querySelectorAll(".row:not([data-fit])")) r.dataset.fit = Math.floor(r.clientWidth / 164); }, 700)).observe(document, { childList: true, subtree: true });</script>`;
// 24 px of air under the tiles, as on the site (measured 2026-12-22): the tabs below stand in it
const communities = `<div class="profile-communities" style="padding-bottom:24px"><h2 class="${H2}">Communities</h2><div style="display:flex;gap:12px">${[[700, "Builders"], [701, "Traders"], [702, "Said already", "<div>Guard</div>"]].map(([id, name, own = ""]) =>
  `<div id="collection-carousel-item" style="width:152px"><div class="base-tile"><a href="https://www.roblox.com/communities/${id}/x"><div class="base-tile-metadata"><div><span>${name}</span>${own}</div></div></a></div></div>`).join("")}</div></div>`;
const friends = `<div class="react-friends-carousel-container"><h2 class="${H2}">Friends (Roblox)</h2><div style="height:120px"></div></div>`;

/** `name`: the display name. `friends`: Roblox shows its own Friends section. `made`: which of Collections, Favorites, Store, Games and Badges it shows, in this order. The About dialog is built anew on every click, like Roblox does. */
export const profilePage = ({ me = ME, friends: own = false, made = ["Favorites", "Badges"], name = "Target" } = {}) => `<!doctype html><html><head><title>Target</title>${me ? `<meta name="user-data" data-userid="${me}" data-name="me" data-displayname="Me">` : ""}<meta name="csrf-token" data-token="t">
${MEASURE}<style>body{margin:0;font:14px/20px Arial,sans-serif;background:#121215;color:#d5d7dd}a{color:inherit}.radius-circle{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:99px;background:#333}
@media(max-width:767px){.buttons-show-on-desktop{display:none!important}.user-profile-header-details-avatar-container{width:88px!important;height:88px!important}}</style></head>
<body class="rbx-body dark-theme"><div class="profile-platform-container" style="max-width:970px;margin:auto">
<div class="user-profile-header" style="display:flex;flex-direction:column;gap:16px"><div class="user-profile-header-info" style="display:flex;justify-content:space-between;align-items:center"><div style="display:flex;gap:12px;align-items:center;min-width:0"><div class="user-profile-header-details-avatar-container" style="flex:none;width:128px;height:128px"><div class="avatar avatar-card-fullbody" style="width:100%;height:100%;border-radius:50%;background:#7a869a"></div></div>
<div style="display:flex;flex-direction:column;min-width:0"><h1 style="margin:0;font:700 28px/34px Arial;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${name}</h1><div><span class="stylistic-alts-username">@target</span></div></div></div>
<div class="buttons-show-on-desktop" style="display:flex;flex:none;width:331px;gap:8px"><button type="button" style="flex:1;height:40px">Add Friend</button><button id="user-profile-header-contextual-menu-button" type="button">...</button></div></div>
<div class="flex flex-nowrap" style="display:flex;gap:8px"><a class="radius-circle" href="#">28 Friends</a><a class="radius-circle" href="#">0 Followers</a></div>
<div><p>No bio yet</p><button class="more-btn" type="button">more</button></div></div>
<div class="profile-content">${section("profile-currently-wearing", "Currently Wearing")}${made.map(carousel).join("")}${communities}${own ? friends : ""}</div></div>
<script>
document.querySelector(".more-btn").onclick = () => {
  const d = document.createElement("div"); d.className = "foundation-web-dialog-content"; d.style.cssText = "position:fixed;top:20px;left:200px;width:480px;max-height:860px;overflow:auto;background:#222;padding:24px;z-index:9";
  d.innerHTML = '<button id="close">Close</button><div class="body"><div><span class="group-description-dialog-body-header">Bio</span><p>No bio yet</p></div></div>';
  document.body.append(d); d.querySelector("#close").onclick = () => d.remove();
};
document.querySelector("#user-profile-header-contextual-menu-button").onclick = () => {
  const m = document.createElement("div"); m.id = "menu"; m.setAttribute("role", "menu"); m.innerHTML = '<div role="group"><a role="menuitem" class="foundation-web-menu-item" href="#">Block</a></div>'; document.body.prepend(m);
};
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById("menu")?.remove(); });
</script></body></html>`;

export const asset = (id, name, type, typeName) => ({ id, name, assetType: { id: type, name: typeName }, currentVersionId: id * 10 });
const colors = (c) => Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [`${p}Color3`, c]));
/** What user 42 wears: owned, two in the shop, a Limited, off sale, and a body part from a bundle. */
export const LOOK = {
  playerAvatarType: "R15", scales: { height: 1.05, width: 0.9, head: 1, depth: 1, proportion: 0.2, bodyType: 0.3 }, bodyColor3s: colors("F8D95C"), emotes: [],
  assets: [asset(1001, "Owned Cap", 8, "Hat"), asset(1002, "Plaid Shirt", 11, "Shirt"), asset(1003, "Cargo Pants", 12, "Pants"), asset(1004, "Valkyrie Helm", 8, "Hat"), asset(1005, "Retired Scarf", 43, "NeckAccessory"), asset(1006, "Korblox Torso", 27, "Torso")],
};
/** What the viewer wears. */
export const MINE = { playerAvatarType: "R6", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: colors("FFFFFF"), emotes: [], assets: [asset(2001, "My Hat", 8, "Hat"), asset(2027, "My Torso", 27, "Torso")] };
const PRICES = { 1001: { price: 100 }, 1002: { price: 5 }, 1003: { price: 8 }, 1004: { price: 0, priceStatus: "Off Sale", itemRestrictions: ["Limited"], lowestResalePrice: 25000, collectibleItemId: "00000000-0000-4000-8000-000000001004" }, 1005: { priceStatus: "Off Sale", isOffSale: true }, 1006: { priceStatus: "Off Sale", isOffSale: true } };
export const nameOf = (id) => LOOK.assets.find((a) => a.id === id)?.name ?? `Item ${id}`;
const url = (q) => new URL(q.url()), body = (q) => JSON.parse(q.postData() ?? "{}");

/** `log` gets one word per request that a check counts. `over` wins, over the same address here and over a wildcard. */
export function profileRoutes(log = [], over = {}) {
  const say = (word, json) => (q) => { log.push(word); return { json: typeof json === "function" ? json(q) : json }; };
  const usual = {
    "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "me", displayName: "Me" },
    [`https://users.roblox.com/v1/users/${THEM}`]: say("joined", { id: THEM, name: "target", displayName: "Target", created: "2020-03-01T00:00:00Z" }),
    "https://users.roblox.com/v1/users": (q) => ({ json: { data: (body(q).userIds ?? []).map((id) => ({ id, name: `user${id}`, displayName: id === THEM ? "Target" : `Friend ${id}` })) } }),
    [`https://avatar.roblox.com/v1/users/${THEM}/avatar`]: say("worn", { ...LOOK, bodyColors: {} }),
    [`https://avatar.roblox.com/v2/avatar/users/${THEM}/avatar`]: say("look", LOOK),
    "https://avatar.roblox.com/v2/avatar/avatar": MINE,
    [`https://avatar.roblox.com/v2/avatar/users/${THEM}/outfits*`]: say("outfits", { data: [{ id: 5, name: "Beach Fit", isEditable: true, outfitType: "Avatar" }], paginationToken: "" }),
    "https://avatar.roblox.com/v3/outfits/5/details": { id: 5, name: "Beach Fit", assets: LOOK.assets.slice(0, 2), bodyColor3s: LOOK.bodyColor3s, scale: LOOK.scales, playerAvatarType: "R15" },
    "https://catalog.roblox.com/v1/catalog/items/details": (q) => ({ json: { data: (body(q).items ?? []).map((i) => ({ id: i.id, itemType: i.itemType, name: i.itemType === "Bundle" ? "Korblox Deathspeaker" : nameOf(i.id), ...(i.itemType === "Bundle" ? { price: 170 } : PRICES[i.id] ?? { price: 10 }) })) } }),
    [`https://friends.roblox.com/v1/users/${THEM}/friends*`]: say("friends", { data: Array.from({ length: 30 }, (_, i) => ({ id: 500 + i, name: "", displayName: "" })) }),
    "https://friends.roblox.com/v1/user/following-exists": say("follows", { followings: [{ userId: THEM, isFollowing: false, isFollowed: true }] }),
    [`https://inventory.roblox.com/v1/users/${THEM}/can-view-inventory`]: say("may-see", { canView: true }),
    [`https://inventory.roblox.com/v2/users/${THEM}/inventory*`]: say("inventory", (q) => { const two = url(q).searchParams.get("cursor") === "P2"; return { nextPageCursor: two ? null : "P2", data: Array.from({ length: two ? 3 : 25 }, (_, i) => ({ assetId: (two ? 900 : 100) + i, name: `Owned <b>${i}</b>`, assetType: "Hat" })) }; }),
    "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": say("insights", { userInsights: [{ targetUser: String(THEM), profileInsights: [
      { insightCase: 1, mutualFriendInsight: { mutualFriends: { 7: { username: "amy", displayName: "Amy <i>A</i>" }, 8: { username: "bo" } } } },
      { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor((Date.now() - 400 * DAY) / 1000) } } },
      { insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } },
      { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: 9001 } }] }] }),
    "https://apis.roblox.com/profile-platform-api/v1/profiles/get": say("social", { profileType: "User", profileId: String(THEM), components: { About: { socialLinks: { twitch: { url: "https://www.twitch.tv/target", target: "target" }, youtube: { url: "https://www.youtube.com/@target", target: "Target TV" }, x: { url: "javascript:alert(1)", target: "bad" } } } } }),
    "https://presence.roblox.com/v1/presence/users": (q) => ({ json: { userPresences: (body(q).userIds ?? []).map((userId) => ({ userId, userPresenceType: 0, lastLocation: "", lastOnline: ago(3) })) } }),
    [`https://groups.roblox.com/v1/users/${THEM}/groups/roles*`]: say("roles", { data: [{ group: { id: 700, name: "Builders", memberCount: 1200, owner: { userId: THEM } }, role: { name: "Boss <b>x</b>", rank: 255 } }, { group: { id: 701, name: "Traders", memberCount: 9 }, role: { name: "Member", rank: 1 } }, { group: { id: 702, name: "Said already", memberCount: 9 }, role: { name: "Guard", rank: 9 } }] }),
    [`https://games.roblox.com/v2/users/${THEM}/games*`]: say("made", { data: [{ id: 61 }, { id: 62 }], nextPageCursor: null }),
    "https://games.roblox.com/v1/games?universeIds=*": (q) => ({ json: { data: url(q).searchParams.get("universeIds").split(",").map((id) => ({ id: Number(id), name: id === "9001" ? "Tower Climb" : `Game ${id}`, rootPlaceId: Number(id) * 10, playing: 100, visits: 600_000 })) } }),
    "https://thumbnails.roblox.com/*": (q) => ({ json: { data: ([...url(q).searchParams].find(([k]) => /Ids$/.test(k))?.[1] ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: PIXEL })) } }),
    "https://tr.rbxcdn.com/*": {},
  };
  return { ...over, ...Object.fromEntries(Object.entries(usual).filter(([address]) => !(address in over))) }; // the first match answers
}

/** Opens the built extension, runs the checks, and fails when anything the page asked could have changed the account without a mock for it. A check that fails
 *  is said and counted, and the rest still runs. `part(name, run)`: when it stops, that is one FAIL, and the next part starts with a new page. */
export async function run(name, settings, checks) {
  const b = await openBrowser({ settings }), results = [];
  b.ctx.setDefaultTimeout(15_000); b.ctx.setDefaultNavigationTimeout(15_000); // the PC is busy: one step may need 5 s
  const check = (what, ok, more = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${ok ? "" : ` ${typeof more === "string" ? more : JSON.stringify(more)}`}`); };
  const guard = parts(results), part = async (what, go) => {
    const ok = await guard(what, go);
    for (const p of b.ctx.pages()) if (p.url().startsWith("https://www.roblox.com")) await p.close().catch(() => {});
    return ok;
  };
  try {
    await welcomed(b.ctx);
    await guard(name, () => checks(b, check, part));
    const writes = b.leaks.filter((l) => !/^(GET|OPTIONS) /.test(l) && /purchase|wear|set-|unblock|create|delete/i.test(l));
    check("nothing on the account was changed behind the mocks", !writes.length, writes);
    const bad = results.filter((ok) => !ok).length;
    console.log(`${bad ? "FAIL" : "PASS"} ${name}: ${results.length - bad} of ${results.length}. Not mocked, so refused: ${b.leaks.length}`);
    for (const l of new Set(b.leaks)) console.log(`  ${l}`);
    if (bad) process.exitCode = 1;
  } finally { await b.close(); }
}
export const put = (b, data) => b.worker.evaluate((d) => chrome.storage.local.set(d), data);
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
/** Waits for `test` to give something true, and fails when it never does. */
export const until = async (page, what, test, ms = 15_000) => { for (const end = Date.now() + ms; ;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error(`Never happened: ${what}`); await page.waitForTimeout(100); } };
