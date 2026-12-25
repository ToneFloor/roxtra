// Clips for Home. What a scene can do: ../studio.mjs.
import { answer } from "../answers.mjs";
import { FRIENDS, ME } from "../people.mjs";
import { download } from "../studio.mjs";

const list = ".friends-carousel-list-container", row = ".react-friends-carousel-container", friend = (n) => `${list} > div:nth-child(${n}) .avatar-card-link`;
const named = (name) => `${list} > div:has-text("${name}")`, tile = (name) => `.sdui-game-tile:has-text("${name}")`;
/** A piece of the page, as wide as `width`. */
const part = (x, y, width) => ({ see: { x, y, width, height: width / 1.6 }, wide: width });
const top = part(296, 60, 760);
/** Off for a moment, then on. */
const switched = (off = 1100, on = 1900) => async (s) => { await s.wait(off); await s.on(); await s.wait(on); };
/** The studio's own answer, changed. */
const but = (change) => async (q) => change(structuredClone(await answer({ ...q, download })), q);
/** The pictures you can see are there (Roblox loads the others later), and the friends have their lines. */
const loaded = async (s) => { await s.page.waitForFunction(() => {
  const seen = [...document.querySelectorAll(".game-tile-thumb img, .brief-game-icon img, .friends-carousel-tile img")].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.left < innerWidth - 60; });
  return seen.length > 12 && seen.every((i) => i.complete && i.naturalWidth);
}, null, { timeout: 25_000 }); await s.wait(800); };

const OMNI = "https://apis.roblox.com/discovery-api/omni-recommendation", RECENT = "https://apis.roblox.com/search-landing-page-api/v1*", PRESENCE = "https://presence.roblox.com/v1/presence/users";
const day = (ago) => { const d = new Date(Date.now() - ago * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const JAIL = 245662005, DOORS = 2440500124, TOWER = 703124385, PARK = 31970568, BEES = 601130232, PIZZA = 47545, BOAT = 210851291, SECRET = 9_900_000_001;
/** The playtime log as the extension keeps it: { "2026-01-31": { universe: minutes } }, one key per month. */
const log = (days) => { const out = {}; for (const [ago, games] of Object.entries(days)) (out[`rx.pt.m.${day(ago).slice(0, 7)}@${ME.id}`] ??= {})[day(ago)] = games; return out; };
/** What Milo played last, latest first. */
const played = (...ids) => ({ [RECENT]: async () => {
  const { contentMetadata: { Game } } = await answer({ url: OMNI, method: "POST", body: "{}", download });
  return { sorts: [{ contentType: "Game", sortId: "RecentlyVisited", sortDisplayName: "Recently Visited", treatmentType: "Carousel", games: ids.map((id) => ({ universeId: id, rootPlaceId: Game[id].rootPlaceId, name: Game[id].name })) }], nextSortsPageToken: "", globalLayoutData: {} };
} });
const pins = (...names) => ({ [`roxtra.friends.pins@${ME.id}`]: names.map((n) => FRIENDS.find((p) => p.display === n).id) });
const hello = { page: "/home", ...top, before: loaded };
const big = (s, text, on) => s.page.evaluate(([t, o]) => window.__clip.label(t, o, 14, 560), [text, on]);
/** What a scene before this one in the same browser may have left: back to how ROXTRA comes. */
const CLEAN = { "home.usernames": true, "home.status": true, "home.presenceLinks": true, "home.pins": true, "home.pinnedRow": false, "home.friendsOrder": "", "home.rows": "1", "home.friendsArrows": false, "hide.addFriends": false,
  "home.order": true, "home.continueAccurate": true, "home.subplace": true, "home.continuePrivate": true, "home.playerCounts": true, "home.playtime": true, "home.greeting": false, "home.greetingAvatar": true, "home.greetingUsername": false, "home.greetingSource": "builtin", "home.greetingMine": "",
  "home.privacy": false, "home.customizeButton": true, "home.width": "", "home.hideTitle": false, "home.hideEvent": true };
const fresh = (scenes) => Object.fromEntries(Object.entries(scenes).map(([id, s]) => [id, { ...s, settings: { ...CLEAN, ...s.settings }, store: { ...pins(), ...log({ 0: {}, 31: {} }), ...s.store } }]));
const options = (...words) => words.map((w) => ({ option: { optionValue: w } }));

export default fresh({
  "home.usernames": { page: "/home", see: list, wide: 760, at: [0, 0.5], spot: list, async play(s) { await s.wait(1100); await s.on(); await s.wait(1700); } },
  "peek.enabled": { page: "/home", see: list, wide: 860, at: [0, 0.25], settings: { "peek.enabled": true }, off: false, async play(s) { await s.move(friend(3), 800); await s.wait(2400); } },

  // ── the friends row ──
  "home.status": { page: "/home", ...top, spot: row, before: loaded, play: switched() },
  "home.presenceLinks": { page: "/home", ...top, off: false, before: loaded, async play(s) { await s.click(`${named("Pixel")} .rx-hm-glink`, 900); await s.wait(2500); } },
  "home.pins": { page: "/home", ...top, off: false, store: { [`roxtra.friends.pins@${ME.id}`]: [] }, before: loaded, async play(s) { await s.move(friend(5), 800); await s.wait(250); await s.click(`${named("Ivy")} .rx-pin`, 350); await s.wait(1900); } },
  "home.pinnedRow": { page: "/home", ...top, store: pins("Ivy", "Theo", "Remy"), before: loaded, play: switched() },
  "home.friendsOrder": { page: "/home", ...top, store: pins(), spot: row, before: loaded, offPatch: { "home.friendsOrder": "" }, async play(s) {
    await s.label("Roblox order", false); await s.wait(1000);
    for (const [v, text] of [["studio,game,online,offline", "Studio first"], ["online,game,studio,offline", "Online first"]]) { await s.set({ "home.friendsOrder": v }); await s.label(text, true); await s.wait(1700); }
  } },
  "home.rows": { page: "/home", ...part(296, 60, 900), before: loaded, offPatch: { "home.rows": "1" }, async play(s) {
    await s.label("One row", false); await s.wait(1000);
    for (const [v, text] of [["2", "Two rows"], ["wrap", "All rows"]]) { await s.set({ "home.rows": v }); await s.label(text, true); await s.wait(1700); }
  } },
  "home.friendsArrows": { page: "/home", ...part(520, 20, 900), settings: { "home.friendsArrows": true }, off: false, before: loaded, async play(s) { await s.click('.rx-arrow[aria-label="More friends"]', 900); await s.wait(1200); await s.click('.rx-arrow[aria-label="Back"]', 900); await s.wait(900); } },
  "hide.addFriends": { page: "/home", ...top, spot: row, before: loaded, answers: { "https://apis.roblox.com/product-experimentation-platform/v1/projects/*": but((a) => {
    if (a.layers?.["Social.Friends"]) a.layers["Social.Friends"] = { parameters: { ...a.layers["Social.Friends"], enableAddFriendsTileOnWeb: true } };
    return a;
  }) }, play: switched() },

  // ── the game rows ──
  "home.order": { page: "/home", ...part(296, 60, 900), answers: played(JAIL, DOORS, TOWER), before: loaded, play: switched(1200, 2200) },
  "home.continueAccurate": { page: "/home", ...part(296, 340, 760), answers: played(BEES, PIZZA, JAIL, BOAT, DOORS, TOWER, PARK), before: loaded, play: switched(1200, 2200) },
  "home.subplace": { page: "/home", ...part(296, 100, 600), spot: named("Pixel"), before: loaded, answers: {
    [PRESENCE]: but((a) => { for (const p of a.userPresences) if (p.universeId === DOORS) p.placeId = 9_900_000_777; return a; }),
    "https://games.roblox.com/v1/games/multiget-place-details?*9900000777*": [{ placeId: 9_900_000_777, name: "The Hotel" }],
  }, play: switched() },
  "home.continuePrivate": { page: "/home", ...part(296, 340, 760), before: loaded, store: log({ 0: { [SECRET]: 48 }, 1: { [JAIL]: 65 }, 2: { [DOORS]: 40 }, 3: { [TOWER]: 25 } }), answers: {
    ...played(JAIL, DOORS, TOWER, PARK, BEES, PIZZA, BOAT),
    "https://develop.roblox.com/v1/universes/multiget?*": { data: [{ id: SECRET, name: "Milo's Test Place", rootPlaceId: 9_900_000_002, privacyType: "Private" }] },
    // the picture of Roblox's own Baseplate template
    [`https://thumbnails.roblox.com/v1/games/icons?*${SECRET}*`]: async () => { const a = JSON.parse((await download("https://thumbnails.roblox.com/v1/games/icons?universeIds=28220420&size=256x256&format=Png")).body); a.data[0].targetId = SECRET; return a; },
  }, play: switched(1200, 2200) },
  // Roblox's wide tiles: with a friend in the game they show the friend and no count
  "home.playerCounts": { page: "/home", ...part(296, 340, 760), before: loaded, answers: { [OMNI]: but((a) => {
    const sort = a.sorts.find((x) => x.topic.startsWith("Recommended")), tile = (id) => ({ ...sort.recommendationList[0], contentId: id });
    sort.recommendationList = [JAIL, DOORS, TOWER, PARK, BEES, PIZZA, BOAT].map(tile); sort.topicLayoutData = { componentType: "GridTile", playerSurfaceId: "", playButtonStyle: "Disabled", infoRowStyle: "" };
    a.sorts = [a.sorts[0], sort, ...a.sorts.slice(1).filter((x) => x !== sort)];
    return a;
  }) }, settings: { "home.order": false }, play: switched() },

  // ── the top of the page ──
  "home.playtime": { page: "/home", ...part(296, 60, 900), before: loaded, store: log({ 0: { [JAIL]: 52, [DOORS]: 33 }, 1: { [JAIL]: 74 }, 2: { [BEES]: 95 }, 4: { [DOORS]: 61, [JAIL]: 40 }, 9: { [BEES]: 120 }, 14: { [JAIL]: 88 }, 20: { [TOWER]: 45 } }), play: switched() },
  "home.greeting": { ...hello, play: switched() },
  "home.greetingAvatar": { ...hello, settings: { "home.greeting": true }, play: switched() },
  "home.greetingUsername": { ...hello, settings: { "home.greeting": true }, play: switched() },
  "home.greetingSource": { ...hello, settings: { "home.greeting": true, "home.greetingMine": "{time}, {name}! Time to finish that obby." }, offPatch: { "home.greetingSource": "none" }, async play(s) {
    await s.label("None", false); await s.wait(900);
    for (const [v, text] of [["builtin", "Built-in list"], ["mine", "My own list"]]) { await s.set({ "home.greetingSource": v }); await s.label(text, true); await s.wait(1700); }
  } },
  "home.greetingMine": { ...hello, settings: { "home.greeting": true, "home.greetingSource": "mine" }, offPatch: { "home.greetingMine": "" }, async play(s) { await s.wait(1000); for (const m of ["{time}, {name}! Time to finish that obby.", "One more round of Jailbreak?"]) { await s.on({ "home.greetingMine": m }); await s.wait(1700); } } },
  "home.privacy": { page: "/home", ...part(296, 100, 760), settings: { "home.privacy": true }, off: false, before: loaded, answers: {
    "https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options": { whoCanJoinMeInExperiences: { currentValue: "All", options: options("All", "Followers", "Following", "Friends", "NoOne") }, whoCanSeeMyOnlineStatus: { currentValue: "AllUsers", options: options("AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "NoOne") } },
    "https://apis.roblox.com/user-settings-api/v1/user-settings": {},
  }, async play(s) { await s.click(s.page.getByRole("button", { name: "Who can join me" }), 800); await s.wait(900); await s.click(s.page.getByRole("menuitemcheckbox", { name: "Friends", exact: true }), 600); await s.wait(1900); } },
  "home.customizeButton": { page: "/home", ...part(0, 0, 1080), off: false, before: loaded, async play(s) { await s.click("#rx-hl-btn", 900); await s.wait(2400); } },
  // a very wide screen (3440 x 2150), so the whole page is the clip and the label is drawn for it
  "home.width": { page: "/home", see: { x: 0, y: 0, width: 1440, height: 900 }, wide: 1440, off: false, pointer: false, async before(s) {
    await (await s.ctx.newCDPSession(s.page)).send("Emulation.setDeviceMetricsOverride", { width: 3440, height: 2150, deviceScaleFactor: 1, mobile: false });
    await loaded(s); await s.page.evaluate(() => { document.querySelector('[popover="manual"] #l').style.zoom = 3.4; });
    await big(s, "Roblox's own", false);
  }, async play(s) {
    await s.wait(1000);
    for (const [v, text] of [["wide", "1600 px"], ["fill", "The whole window"]]) { await s.set({ "home.width": v }); await big(s, text, true); await s.wait(1800); }
  } },
  "home.hideTitle": { page: "/home", ...part(296, 40, 760), before: loaded, play: switched() },
  "home.hideEvent": { page: "/home", ...part(296, 60, 900), settings: { "home.order": false }, before: loaded, answers: { [OMNI]: but((a) => {
    a.sorts.splice(1, 0, { topic: "", topicId: 600000001, treatmentType: "sdui", feedItemKey: "banner", topicLayoutData: {}, analyticsData: {} });
    const picture = (id, w, h) => `rbxthumb://type=GameThumbnail&id=${id}&w=${w}&h=${h}`;
    a.sdui = { feed: { componentType: "VerticalFeed", props: { feedItems: [{ componentType: "HeroUnit", feedItemKey: "banner", props: {
      title: "Theme Park Tycoon 2", subtitle: "Winter event: new rides and snow parks", badgeText: "Event", backgroundImage: picture(69184822, 768, 432),
      gradient: { startColor: "#000000", endColor: "#000000", startTransparency: 0.2, endTransparency: 1, degree: 0 },
      onActivated: { actionType: "OpenGameDetails", actionParams: { placeId: 69184822, universeId: PARK } },
    } }] } }, templates: {} };
    return a;
  }) }, play: switched(1400, 1900) },
});
