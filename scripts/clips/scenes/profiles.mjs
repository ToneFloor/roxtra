// Clips for the avatar, the Limiteds and the inventory on a profile, and `profilePage`: every answer a made-up player's profile needs. What a scene can do: ../studio.mjs.
import { answer, GAMES, wearing } from "../answers.mjs";
import { FRIENDS, ME, OTHERS, person } from "../people.mjs";
import { download } from "../studio.mjs";
import { lookup as look3d } from "./avatar.mjs";

export const NOVA = person(90_000_000_004), PIXEL = person(90_000_000_003), PAGE = `/users/${NOVA.id}/profile`;
const public_ = async (url, body) => JSON.parse((await download(url, body)).body);

/** What Nova wears besides her hair and wings: real items from the shop, [id, name, type id, type name]. */
const EXTRAS = [[2620472820, "Fire Dragon Tail", 47, "WaistAccessory"], [1149617482, "Orange Winter Scarf", 43, "NeckAccessory"], [1016167673, "Orange Peel Fedora", 8, "Hat"], [376527500, "Orange Shades", 42, "FaceAccessory"], [243773509, "Gentleman's Lapel Flower", 45, "FrontAccessory"],
  [398634295, "Pastel Starburst Top with Gray Jacket", 11, "Shirt"], [398635338, "Ripped Skater Pants", 12, "Pants"]];
export const wornBy = async (p) => { const { outfit: _, ...look } = await wearing(p, download); return p === NOVA ? { ...look, assets: [...EXTRAS.map(([id, name, type, kind]) => ({ id, name, assetType: { id: type, name: kind }, currentVersionId: id * 10 })), ...look.assets] } : look; };

/** Real communities, [id, role of the player there]. */
export const COMMUNITIES = [[3059674, "Fan"], [3049798, "Guest"], [295182, "Star Pet"], [4217910, "Member"], [2782840, "Builder"], [3959677, "Member"]];
export const BADGES = [2127715318, 2124505884, 851853565, 1749604083, 2127965744, 958187470, 1523822849, 176685798];
export const roles = async (list = COMMUNITIES) => { const { data } = await public_(`https://groups.roblox.com/v2/groups?groupIds=${list.map(([id]) => id).join(",")}`), more = await Promise.all(list.map(([id]) => public_(`https://groups.roblox.com/v1/groups/${id}`)));
  return { data: list.filter(([id]) => data.some((g) => g.id === id)).map(([id, name], i) => ({ group: more[i], role: { id: 1000 + i, name, rank: 1, color: 0 } })) }; };

/** Everybody but the player: Milo is their friend too. */
const friendsOf = (p) => [...FRIENDS, OTHERS[1], ME, OTHERS[0], OTHERS[2]].filter((x) => x !== p);
/** The kept page belongs to builderman, Roblox's official account, and its html says so: what Roblox asks about him is answered with our player. */
const KEPT = "156";
/** A made-up player's whole profile: spread it into a scene's `answers`. `more`: parts instead of the usual ones, { About: {...}, PlayerBadges: null } (null: that part is not there); header parts go into `UserProfileHeader`. */
export function profilePage(p, more = {}) {
  const id = p.id;
  const components = async () => {
    const { UserProfileHeader: head = {}, ...rest } = more, all = {
      UserProfileHeader: { userId: id, isPremium: false, isRobloxPlus: false, isVerified: false, isRobloxAdmin: false, counts: { friendsCount: friendsOf(p).length, followersCount: 1284, followingsCount: 96, mutualFriendsCount: 7, isFriendsCountEnabled: true, isFollowersCountEnabled: true, isFollowingsCountEnabled: true, isMutualFriendsCountEnabled: true },
        names: { primaryName: p.display, username: p.name, displayName: p.display }, school: null, contextualInformation: { context: "" }, editName: null, viewerRelationship: { friendshipStatus: "Friends", trustedFriendStatus: "NotEligible" }, ...head },
      About: { name: p.display, description: "Builder, badge hunter, tower climber. Say hi if we end up on the same server!", socialLinks: null, joinDateTime: p.created },
      CurrentlyWearing: { assets: (await wornBy(p)).assets.map((a) => ({ assetId: a.id, itemType: "Asset" })) },
      Actions: { buttons: [{ type: "Chat" }, { type: "Unfriend" }], contextual: [["Follow", "TradeItems", "ViewInventory", "CopyLink", "Block", "Report"]] },
      FavoriteExperiences: { experiences: GAMES.slice(0, 6).map((universeId) => ({ universeId })) },
      Friends: { friends: friendsOf(p).map((x) => ({ userId: x.id })) },
      Collections: { assets: [[1016167673], [136758532], [2620472820], [74891102], [150337770], [19399000]].map(([assetId]) => ({ assetId, itemType: "Asset" })) },
      Communities: { communityIds: COMMUNITIES.map(([x]) => x) },
      PlayerBadges: { badges: BADGES.slice(0, 6) },
      ProfileBackground: { assetId: null },
      CurrentlyPlaying: { isInExperience: false, universeId: null, ageRecommendation: null }, ...rest };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
  };
  return {
    "https://apis.roblox.com/profile-platform-api/v1/profiles/get": async ({ body }) => {
      const asked = JSON.parse(body), all = await components(), got = Object.fromEntries(Object.entries(all).filter(([k]) => asked.components.some((c) => c.component === k)));
      return [String(id), KEPT].includes(asked.profileId) ? { profileType: "User", profileId: String(id), ...(asked.includeComponentOrdering ? { componentOrdering: Object.keys(all) } : {}), components: got, metadata: { presence: { userId: String(id), userPresenceType: "Online", lastLocation: "Website", locationType: "Invalid" } }, onlyEssentialComponents: null, gracefulDegradationEnabled: false } : undefined;
    },
    "https://thumbnails.roblox.com/v1/batch": ({ url, method, body }) => /"targetId":"?156\b/.test(body) ? answer({ url, method, body: body.replace(/("targetId":)"?156\b"?/g, `$1${id}`), download }) : undefined,
    [`https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${KEPT}*`]: ({ method }) => answer({ url: `https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${id}`, method, download }),
    [`https://avatar.roblox.com/v*users/${KEPT}/avatar`]: () => wornBy(p),
    [`https://avatar.roblox.com/v*users/${id}/avatar`]: () => wornBy(p),
    ...Object.fromEntries([KEPT, id].flatMap((x) => [[`https://friends.roblox.com/v1/users/${x}/friends/count`, { count: friendsOf(p).length }], [`https://friends.roblox.com/v1/users/${x}/friends/find*`, { PreviousCursor: null, PageItems: friendsOf(p).map((f) => ({ id: f.id })), NextCursor: null, HasMore: null }],
      [`https://friends.roblox.com/v1/users/${x}/friends`, { data: friendsOf(p).map((f) => ({ id: f.id, name: f.name, displayName: f.display })) }]])),
    [`https://groups.roblox.com/v1/users/${id}/groups/roles*`]: () => roles(),
    [`https://inventory.roblox.com/v1/users/${id}/can-view-inventory`]: { canView: true },
    [`https://trades.roblox.com/v1/users/${id}/can-trade-with`]: { canTrade: true, status: "CanTrade" },
    "https://friends.roblox.com/v1/user/following-exists": ({ body }) => ({ followings: JSON.parse(body).targetUserIds.map((userId) => ({ userId, isFollowing: false, isFollowed: false })) }),
    "https://apis.roblox.com/user-blocking-api/v1/users/batch-check-reciprocal-block": ({ body }) => ({ users: JSON.parse(body).userIds.map((userId) => ({ userId, isBlocked: false, isBlockingViewer: false })) }),
    "https://apis.roblox.com/access-management/v1/upsell-feature-access*": { featureName: "MustHideConnections", access: "Denied", recourse: null, recourses: null, v2Recourses: null, shouldPrompt: false },
    "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": { userInsights: [] },
  };
}

// ── what Nova has: Limiteds, an inventory, outfits, passes ──
/** Real Limiteds, [id, Rolimons' value (made up near the real price), demand 0 to 4, trend 0 to 4, serial]. The RAP is Roblox's own public one. */
const LIMITEDS = [[1285307, 1_500_000, 4, 2], [1235488, 725_000, 4, 3], [1365767, 280_000, 4, 2], [1029025, 400_000, 3, 2], [19399000, 17_000, 1, 2, 214], [20573078, null, 1, 2], [1016167673, null, 1, 2]];
const itemsOf = async (ids) => { const { data } = await public_("https://catalog.roblox.com/v1/catalog/items/details", JSON.stringify({ items: ids.map((id) => ({ itemType: "Asset", id })) })); return ids.map((id) => data.find((x) => x.id === id)).filter(Boolean); };
const limiteds = async () => { const items = await itemsOf(LIMITEDS.map(([id]) => id)), sales = await Promise.all(LIMITEDS.map(([id]) => public_(`https://economy.roblox.com/v1/assets/${id}/resale-data`)));
  return LIMITEDS.map(([assetId, value, demand, trend, serialNumber = null], i) => ({ assetId, name: items.find((x) => x.id === assetId).name, unique: items.find((x) => x.id === assetId).itemRestrictions.includes("LimitedUnique"), rap: sales[i].recentAveragePrice, original: sales[i].originalPrice, stock: sales[i].assetStock, value, demand, trend, serialNumber })); };
/** Real shop items in Nova's inventory. */
const HATS = [1149617482, 2620472820, 136758532, 100932329, 1016167673, 150337770, 74891102, 376527500, 27296185, 125378212, 152208064, 51243504, 450557713, 170893315, 209983589, 323419570, 243773509, 32872307, 493488077, 187846604];
const CLOTHES = [398634295, 398635338, 398633584, 4047884046, 607785314, 144076436, 6984767443, 6984740059, 8516609675, 7192547628, 8721985925, 8516620262];
const PASSES = [["VIP Lounge", 249, 136758532], ["Double Coins", 149, 1016167673], ["Phoenix Wings", 399, 136758532], ["Flower Garden Plot", 99, 150337770], ["Dragon Companion", 599, 28171725], ["Supporter", 25, 100932329]];
const OUTFITS = [[4, "Autumn fairy"], [9, "Lab day"], [6, "Rock concert"], [3, "Robot mode"], [11, "Paladin run"], [2, "Skate park"], [12, "Beach dino"], [10, "Bionic"]];
const outfits = () => Promise.all(OUTFITS.map(async ([n, name]) => { const { outfit, scales, ...look } = await wearing(person(90_000_000_000 + n), download); return { ...look, id: outfit, name, scale: scales, outfitType: "Avatar", isEditable: true }; }));
const OWNED = [2517245802, 376527500, 398634295, 398635338];

const answers = {
  ...profilePage(NOVA),
  [`https://inventory.roblox.com/v1/users/${NOVA.id}/assets/collectibles*`]: async () => ({ previousPageCursor: null, nextPageCursor: null, data: (await limiteds()).map((x, i) => ({ userAssetId: 7000 + i, serialNumber: x.serialNumber, assetId: x.assetId, name: x.name, recentAveragePrice: x.rap, originalPrice: x.original, assetStock: x.stock, buildersClubMembershipType: "None", isOnHold: false })) }),
  "https://api.rolimons.com/items/v2/itemdetails*": async () => { const list = await limiteds(); return { success: true, item_count: list.length, items: Object.fromEntries(list.map((x) => [x.assetId, [x.name, "", x.rap, x.value ?? -1, x.value ?? x.rap, x.demand, x.trend, -1, -1, -1, x.unique ? 2 : 1]])) }; },
  "https://api.rolimons.com/players/v1/playerinfo/*": async () => { const list = await limiteds(), sum = (f) => list.reduce((s, x) => s + f(x), 0); return { success: true, name: NOVA.name, value: sum((x) => x.value ?? x.rap), rap: sum((x) => x.rap), rank: null, premium: false, privacy_enabled: false, terminated: false, stats_updated: Math.floor(Date.now() / 1000) - 600 }; },
  // the row on the profile asks by names (?assetTypes=Hat,...), the window behind "See all" by one number (/inventory/8)
  [`https://inventory.roblox.com/v2/users/${NOVA.id}/inventory*`]: async ({ url }) => { const { pathname, searchParams } = new URL(url), type = searchParams.get("assetTypes") ?? { 8: "Hat", 11: "Shirt", 12: "Pants" }[pathname.split("/").pop()] ?? "";
    return { previousPageCursor: null, nextPageCursor: null, data: (await itemsOf(/Hat/.test(type) ? HATS : /Shirt|Pants/.test(type) ? CLOTHES : [])).map((x, i) => ({ userAssetId: 8000 + i, assetId: x.id, name: x.name, assetName: x.name, assetType: type.split(",")[0], owner: { userId: NOVA.id, username: NOVA.name }, created: new Date(Date.UTC(2026, 10, 28 - 3 * i)).toISOString(), updated: NOVA.created })) }; },
  [`https://avatar.roblox.com/v2/avatar/users/${NOVA.id}/outfits*`]: async () => ({ data: (await outfits()).map(({ id, name }) => ({ id, name, isEditable: true, outfitType: "Avatar" })), paginationToken: "" }),
  "https://avatar.roblox.com/v3/outfits/*/details": async ({ url }) => (await outfits()).find((x) => url.includes(`/${x.id}/`)),
  "https://inventory.roblox.com/v1/users/*/items/*/is-owned": ({ url }) => OWNED.includes(Number(/items\/\w+\/(\d+)/.exec(url)?.[1])),
  [`https://games.roblox.com/v2/users/${NOVA.id}/games*`]: { previousPageCursor: null, nextPageCursor: null, data: [{ id: 80_000_000_001, name: "Phoenix Peak Obby" }, { id: 80_000_000_002, name: "Nova's Flower Garden" }] },
  "https://apis.roblox.com/game-passes/v1/universes/*": ({ url }) => ({ gamePasses: PASSES.filter((_, i) => i % 2 === Number(url.includes("80000000002"))).map(([name, price, icon]) => ({ id: 60_000_000 + price, name, displayName: name, price, isForSale: true, displayIconImageAssetId: icon })), nextPageToken: "" }),
};

// ── scenes ──
// the chat bar and the footer lie over the end of the page; with room under it the last section can stand at the top
const css = "#chat-container,#footer-container{display:none!important}.profile-content{padding-bottom:900px!important}*{overflow-anchor:none!important}";
const base = { page: PAGE, answers, css, screen: { width: 1320, height: 680 } }, EXPLORE = "[data-rx=explore]", WEAR = "#rx-wear";
const named = (s, role, name) => s.page.getByRole(role, { name, exact: true }).first(), windowOf = (s) => s.page.getByRole("dialog").last();
const explore = async (s, name, quick) => { await s.click(EXPLORE, quick ? 1 : 600); await s.wait(quick ? 600 : 400); await s.click(named(s, "menuitem", name), quick ? 1 : 450); };
/** No focus ring where the window was opened from. */
const unfocus = (s) => s.page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; a?.blur(); });
/** Opens a window once before the filming: its pictures are loaded then, and the clip gets the button and the window in one picture. */
async function rehearse(s, from, open, wide) {
  await s.page.locator(WEAR).waitFor(); await s.wait(500);
  const a = await (typeof from === "string" ? s.page.locator(from).first() : from).boundingBox();
  await open(); await windowOf(s).waitFor(); await s.wait(5000);
  const b = await windowOf(s).boundingBox(), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), box = { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  await s.page.keyboard.press("Escape"); await windowOf(s).waitFor({ state: "hidden" });
  await unfocus(s);
  await s.frame(box, { pad: 16, wide, at: [1, 0.5] });
}
/** Every picture on screen in there has come. */
const loaded = async (s, sel) => { await s.page.waitForFunction((q) => { const all = [...document.querySelectorAll(q)].flatMap((e) => [...e.querySelectorAll("img")]).filter((i) => { const b = i.getBoundingClientRect(); return b.width && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight; }); return all.length && all.every((i) => i.complete && i.naturalWidth); }, sel, { timeout: 15_000 }); };
/** A section at the top of the window, everything in it loaded. */
const top = (s, to, y = 90) => s.page.locator(to).first().evaluate((e, dy) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - dy, behavior: "instant" }), y);
const fromExplore = (id, name, then = (s) => s.wait(2400)) => ({ ...base, off: false, settings: { [id]: true }, before: (s) => rehearse(s, EXPLORE, () => explore(s, name, true)), async play(s) { await explore(s, name); await then(s); } });
const fromButton = (id, name) => ({ ...base, off: false, settings: { "profile.wearing": true, [id]: true }, before: (s) => rehearse(s, named(s, "button", name), () => s.click(named(s, "button", name), 1)), async play(s) { await s.click(named(s, "button", name), 700); await s.wait(2600); } });
const wear = (patch) => ({ ...base, settings: { "profile.wearing": true, "profile.prices": true, "outfits.cost": true, ...patch } });
/** On, and the page drawn once more: with nothing else moving, the last picture filmed would show the label half faded. */
const on = async (s) => { await s.on(); await s.wait(400); await s.page.evaluate(() => window.__clip.raise()); };
const seeWorn = async (s, wide, what = WEAR) => { await s.set({ "profile.wearing": true, [s.id]: true }); await s.page.locator(WEAR).waitFor(); await top(s, what); await loaded(s, WEAR); await s.frame(what, { wide, at: [0, 0] }); };
/** Reads its choice only when the section is drawn, so the section is drawn again. */
const dollars = async (s, v, label) => { await s.set({ "profile.limiteds": false, "limiteds.usd": v }); await s.wait(60); await s.set({ "profile.limiteds": true }); await s.label(label, v !== "off"); };
const ARROW = "#rx-pinv .rx-next", COMMUNITY = ".profile-communities a[href*='/communities/']", FRIEND = ".friends-carousel-list-container > div:nth-child(3) .avatar-card-link";
const seeLimiteds = async (s, wide) => { await s.set({ "profile.limiteds": true }); await s.page.mouse.wheel(0, 3000); await s.page.getByText("Valkyrie Helm").first().waitFor(); await top(s, "#rx-limiteds"); await s.wait(2500); await s.frame("#rx-limiteds", { wide, at: [0, 0] }); };

const scenes = {
  // Roblox's own section alone when it is off: the two buttons are other settings
  "profile.wearing": { ...wear({ "profile.copyOutfit": false, "profile.viewOutfits": false }), before: (s) => seeWorn(s, 860, ".profile-currently-wearing"), async play(s) { await s.wait(1200); await s.on(); await s.wait(300); await loaded(s, WEAR); await s.wait(700); await s.click(named(s, "button", "Clothing").or(named(s, "tab", "Clothing")), 600); await s.wait(1000); } },
  "profile.prices": { ...wear(), before: (s) => seeWorn(s, 590), pointer: false, async play(s) { await s.wait(1100); await on(s); await s.wait(1300); } },
  "outfits.cost": { ...wear(), before: (s) => seeWorn(s, 460), pointer: false, spot: `${WEAR} .rx-wr-head`, async play(s) { await s.wait(1100); await on(s); await s.wait(1300); } },
  "profile.copyOutfit": fromButton("profile.copyOutfit", "Copy outfit"),
  // two questions, and the clip ends before the second is answered: nothing is bought
  "profile.copyOutfitCap": { ...base, off: false, settings: { "profile.wearing": true, "profile.copyOutfit": true, "profile.copyOutfitCap": 1000 }, async before(s) { await s.click(named(s, "button", "Copy outfit"), 1); await s.page.getByRole("button", { name: /^Buy missing: / }).waitFor(); await s.wait(3000); await s.frame(windowOf(s), { pad: 12 }); },
    async play(s) { await s.click(s.page.getByRole("button", { name: /^Buy missing: / }), 600); await s.wait(1000); await s.click(s.page.getByRole("button", { name: /^Buy \d+ items for / }).last(), 600); await s.wait(1700); } },
  "profile.viewOutfits": fromButton("profile.viewOutfits", "View outfits"),
  // Pixel: all files of that character are public, so avatar.mjs can build the model and it looks like the picture. Roblox gives models only to who is signed in
  "profile.avatar3d": { ...fromExplore("profile.avatar3d", "3D avatar", async (s) => { const c = windowOf(s).locator("canvas"); await c.waitFor(); await s.wait(400); await s.move(c, 400, 0.65, 0.5); await s.page.mouse.down(); await s.move(c, 900, 0.3, 0.5); await s.move(c, 700, 0.5, 0.5); await s.page.mouse.up(); }), page: `/users/${PIXEL.id}/profile`,
    answers: { ...profilePage(PIXEL), [`https://thumbnails.roblox.com/v1/users/avatar-3d?*${PIXEL.id}*`]: async () => ({ targetId: PIXEL.id, state: "Completed", imageUrl: await look3d.model(await wornBy(PIXEL)), version: "TN3" }) }, async before(s) { look3d.hand(s.ctx); await rehearse(s, EXPLORE, () => explore(s, "3D avatar", true)); } },
  "profile.avatarDownload": fromExplore("profile.avatarDownload", "Save avatar picture", async (s) => { await s.wait(500); await s.click(s.page.getByText("Head", { exact: true }).last(), 500); await s.wait(500); await s.click(named(s, "button", "Save picture"), 450); await s.page.getByText("Saved to your downloads.").waitFor(); }),
  "profile.passes": fromExplore("profile.passes", "Passes for sale"),
  "profile.avatarCard": { ...base, css: `${css}#left-navigation-container{visibility:hidden}`, pointer: false, see: ".user-profile-header-details-avatar-container", wide: 420, at: [0.15, 0.5], async play(s) { await s.wait(1100); await on(s); await s.wait(1600); } },
  "profile.limiteds": { ...base, pointer: false, settings: { "limiteds.usd": "off" }, before: (s) => seeLimiteds(s, 800), async play(s) { await s.wait(1100); await on(s); await s.wait(2200); } },
  "limiteds.usd": { ...base, off: false, pointer: false, settings: { "limiteds.usd": "off" }, before: (s) => seeLimiteds(s, 660), async play(s) { await s.label("Off", false); await s.wait(900); await dollars(s, "buy", "Cost to buy"); await s.wait(1900); await dollars(s, "devex", "DevEx cash-out"); await s.wait(1300); } },
  "profile.inventory": { ...base, off: false, settings: { "profile.limiteds": false, "profile.inventory": true, "profile.prices": true }, store: { profileInventoryOpen: true }, async before(s) {
    const row = "#rx-pinv-body .rx-wr-row", all = named(s, "button", "See all");
    await top(s, "#rx-pinv"); await s.page.locator(`${row} .rx-pi-card`).first().waitFor(); await loaded(s, row);
    // once ahead of the filming: the second page of the row and the window have their pictures then
    await s.click(ARROW, 1); await s.wait(900); await loaded(s, row); await s.click("#rx-pinv .rx-prev", 1); await s.wait(900);
    await all.click(); await windowOf(s).waitFor(); await s.wait(4000); await s.page.keyboard.press("Escape"); await windowOf(s).waitFor({ state: "hidden" }); await unfocus(s);
    await top(s, "#rx-pinv", 150); await s.frame("#rx-pinv", { pad: 24, at: [0.5, 0.4] }); },
    async play(s) { await s.click(ARROW, 700); await s.wait(1100); await s.click(named(s, "button", "See all"), 600); await s.wait(2000); } },
  "peek.groups": { ...base, off: false, settings: { "peek.enabled": true, "peek.groups": true, "peek.delay": 350 }, async before(s) { await top(s, ".profile-communities", 200); await s.move(COMMUNITY, 1); await s.wait(3500); await s.page.mouse.move(5, 400); await s.wait(600); await s.frame(".profile-communities", { wide: 800, at: [0, 1] }); }, async play(s) { await s.move(COMMUNITY, 800); await s.wait(2600); } },
  // the first "View outfits" stands above, on the profile
  "peek.outfits": { ...base, answers: { ...answers, "https://avatar.roblox.com/v2/avatar/users/*/outfits*": answers[`https://avatar.roblox.com/v2/avatar/users/${NOVA.id}/outfits*`] }, off: false, settings: { "peek.enabled": true, "peek.outfits": true, "peek.delay": 350 }, async before(s) { await top(s, FRIEND, 200); await s.wait(1500); await s.frame({ x: 120, y: 0, width: 1080, height: 675 }, { wide: 1080, pad: 0 }); }, async play(s) { await s.move(FRIEND, 700); const b = s.page.getByRole("button", { name: "View outfits" }).last(); await s.wait(1200); for (let was = "", now; (now = JSON.stringify(await b.boundingBox())) !== was;) { was = now; await s.wait(600); } await s.click(b, 600); await s.wait(2600); } },
  "peek.delay": { ...base, off: false, settings: { "peek.enabled": true, "peek.delay": 1000 }, async before(s) { await top(s, FRIEND, 200); await s.wait(1500); await s.move(FRIEND, 1); await s.wait(4000); await s.page.mouse.move(5, 400); await s.wait(600); await s.frame(FRIEND, { wide: 800, at: [0.3, 0.2] }); },
    async play(s) { const away = { x: 1100, y: 160 }; await s.label("1000 ms", true); await s.move(FRIEND, 500); await s.wait(1500); await s.set({ "peek.delay": 100 }); await s.move(away, 400); await s.wait(400); await s.label("100 ms", true); await s.move(FRIEND, 500); await s.wait(1000); } },
};
// one browser films them all and settings stay: each starts from the same ones. The resting pointer must not open a hover card in the others
export default Object.fromEntries(Object.entries(scenes).map(([id, x]) => [id, { ...x, settings: { "peek.enabled": false, "profile.wearing": true, "profile.copyOutfit": true, "profile.viewOutfits": true, "profile.limiteds": true, "profile.inventory": true, ...x.settings } }]));
