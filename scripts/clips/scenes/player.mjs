// Clips for profiles and tags. What a scene can do: ../studio.mjs.
import fs from "node:fs";
import path from "node:path";
import { GAMES, hours } from "../answers.mjs";
import { FRIENDS, HOME, ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";
import { COMMUNITIES, profilePage, roles as rolesIn } from "./profiles.mjs";

const byName = Object.fromEntries([ME, ...FRIENDS, ...OTHERS].map((p) => [p.display, p]));
const { Marlo, Tess, Bo, Wren, Rex, Otis, Nova } = byName;
/** Everything of ours on a profile, off: each scene switches on what it shows. Settings stay from scene to scene, so every scene says all of them. */
const QUIET = Object.fromEntries(`profileExtras.enabled profileExtras.friends profileExtras.notes profileExtras.creator profileExtras.extras profile.rolimons profile.status profile.statusHome profile.statusEdit profile.friendedFrom profile.followsYou
  profile.playtime completion.enabled profile.ageChecked profile.socialLinks profile.usernameColor profile.sectionTabs profile.links profile.sendTrade profile.friendsRow profile.groupFilters profile.hiddenGames tags.profile
  tags.staff tags.star tags.banned tags.custom profile.avatar3d profile.avatarDownload profile.passes profile.wearing profile.prices profile.copyOutfit profile.inventory profile.limiteds friends.categorize`.split(/\s+/).map((k) => [k, false]));

// ── friend requests: everybody has one thing that can be tagged ──
const ASKED = [
  { p: Tess, sent: 3, mutual: ["junobuilds", "pixelpea", "theorides"] },
  { p: Marlo, sent: 9, mutual: ["novaplays"] },
  { p: Bo, sent: 20, mutual: [] },
  { p: Wren, sent: 31, mutual: ["junobuilds", "ivyonline"] },
  { p: Rex, sent: 52, mutual: [] },
  { p: Otis, sent: 80, mutual: ["pixelpea"] },
];
/** What the extension remembers for a day about people: gone, or a scene shows the tags of the one before. */
const FRESH = { "roxtra.tags.cache": {} };
/** `first` stands on top: the newest. */
const requests = (first, verified = []) => ({ previousPageCursor: null, nextPageCursor: null, data: [...ASKED].sort((a, b) => first.includes(b.p) - first.includes(a.p)).map((x, i) => ({ ...x, sent: ASKED[i].sent })).map(({ p, sent, mutual }) => ({ id: p.id, name: p.name, displayName: p.display, mutualFriendsList: mutual, hasVerifiedBadge: verified.includes(p),
  friendRequest: { sentAt: hours(sent), senderId: p.id, sourceUniverseId: 0, originSourceType: 1, contactName: null, senderNickname: "" } })) });
const roles = (of) => ({ url }) => ({ data: (of.get(Number(/users\/(\d+)/.exec(url)[1])) ?? []).map(([id, name, role, rank = 1]) => ({ group: { id, name, memberCount: 1200, hasVerifiedBadge: false }, role: { id: id * 10, name: role, rank } })) });
const days = (n) => hours(24 * n);
/** `who`: person -> days since their account was made. */
const born = (who = new Map()) => ({ body }) => ({ userInsights: JSON.parse(body).userIds.map((id) => ({ targetUser: Number(id), profileInsights: [{ insightCase: 6, accountCreationDateInsight: { accountCreatedDateTime: { seconds: Math.floor(Date.parse(days([...who].find(([p]) => p.id === Number(id))?.[1] ?? 1500)) / 1000), nanos: 0 } } }] })) });
const TAGS = ["tags.mutual", "tags.staff", "tags.star", "tags.verified", "tags.banned", "tags.new", "tags.veteran", "tags.custom"], row = (p) => `.who:has(a[href*="/${p.id}/"])`;
/** The panel "All requests", with only this tag. `who` stands on top. */
const tag = (id, who, { verified, groups = new Map(), age, banned = [], store } = {}) => ({
  page: "/users/friends#!/friend-requests", store: { ...FRESH, ...store },
  settings: { "friends.tools": true, ...Object.fromEntries(TAGS.map((t) => [t, t === id])) },
  answers: {
    "https://friends.roblox.com/v1/my/friends/requests*": requests(who, verified), "https://friends.roblox.com/v1/my/new-friend-requests": {},
    "https://groups.roblox.com/v1/users/*/groups/roles*": roles(groups),
    "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": born(age),
    "https://users.roblox.com/v1/users/9*": ({ url }) => { const p = Object.values(byName).find((x) => url.endsWith(String(x.id))); return { id: p.id, name: p.name, displayName: p.display, description: "", created: p.created, isBanned: banned.includes(p), hasVerifiedBadge: false }; },
  },
  async before(s) {
    await s.page.locator("#rx-friends button").click();
    await s.page.locator(row(who[0])).waitFor();
    await s.wait(1500);
    await s.frame({ x: 0, y: 249, width: 520, height: 325 }, { wide: 520, pad: 0 });
  },
  async play(s) { await s.wait(1000); await s.on(); await s.wait(2000); },
});


/** Milo's own categories. */
const CATS = { [`roxtra.tags.cats@${ME.id}`]: { defs: [{ id: "trade", name: "Trading buddy", color: "#14908f" }, { id: "school", name: "School", color: "#6366f1" }], assign: { [Marlo.id]: ["trade"], [Wren.id]: ["school"], [Nova.id]: ["school"] } } };

// ── a profile ──
const ABOUT = "Builder, badge hunter, tower climber. Say hi if we end up on the same server!";
/** Universe ids of games in GAMES. */
const DOORS = 2440500124, ME_PAGE = { UserProfileHeader: { viewerRelationship: { friendshipStatus: "Self", trustedFriendStatus: "Self" } }, Actions: { buttons: [{ type: "EditProfile" }], contextual: [] } };
/** A profile with everything of ours off but `settings`. `more`: for `profilePage`. */
const on = (id, scene = {}, more = {}, who = Nova) => {
  const own = { "https://inventory.roblox.com/v1/users/*/is-owned": false, ...scene.answers }, about = more.About?.description ?? ABOUT;
  return { page: `/users/${who.id}/profile`, before: head, play: async (s) => { await s.wait(1000); await s.on(); await s.wait(2000); }, ...scene, store: { ...FRESH, ...scene.store }, settings: { ...QUIET, ...scene.settings },
    answers: { ...own, ...profilePage(who, { ...more, About: { name: who.display, description: about, socialLinks: null, joinDateTime: who.created, ...more.About } }),
      [`https://users.roblox.com/v1/users/${who.id}`]: { id: who.id, name: who.name, displayName: who.display, description: about, created: who.created, isBanned: false, externalAppDisplayName: null, hasVerifiedBadge: false }, ...own } };
};
/** Name, counts and bio, with the round picture. */
const HEADER = { x: 356, y: 362, width: 576, height: 360 };
/** Waits for the pictures at the top of a profile. */
const drawn = async (s) => { await s.page.waitForFunction(() => { const all = [...document.querySelectorAll(".user-profile-header img, .profile-currently-wearing img")]; return all.length > 3 && all.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 12_000 }); await s.wait(900); };
const head = async (s) => { await drawn(s); await s.frame(HEADER, { wide: 576, pad: 0 }); };
const insights = (list) => ({ "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": ({ body }) => ({ userInsights: JSON.parse(body).userIds.map((id) => ({ targetUser: Number(id), profileInsights: list })) }) });
const SINCE = { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor(Date.now() / 1000) - 86_400 * 1290, nanos: 0 } } };
const KNOWN = [SINCE, { insightCase: 1, mutualFriendInsight: { mutualFriends: Object.fromEntries(FRIENDS.filter((p) => p !== Nova).slice(0, 5).map((p) => [p.id, { username: p.name, displayName: p.display }])) } },
  { insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: "InGame" } }, { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: DOORS } }];
/** Roblox's About window, open. */
const about = (s) => s.page.locator(".profile-platform-container .more-btn").click();
const ABOUT_BOX = ".foundation-web-dialog-content";
/** ROXTRA fills About from the moment the pointer comes to "more", so one of its settings, with nothing to say here, is on from the start. */
const openAbout = (wide = 720) => async (s) => { await drawn(s); await about(s); await s.page.locator(ABOUT_BOX).waitFor(); await s.wait(1200); await s.frame({ x: 713 - wide / 2, y: 450 - wide / 3.2, width: wide, height: wide / 1.6 }, { wide, pad: 0 }); };
const rolimons = { "https://api.rolimons.com/players/v1/playerinfo/*": { success: true, name: Nova.name, value: 184500, rap: 152310, rank: 1, premium: false, privacy_enabled: false, terminated: false, stats_updated: Math.floor(Date.now() / 1000) - 600 } };
/** Milo's days in the store of the extension: more in the last weeks and at weekends. */
const played = () => {
  const out = {}, mix = [[0, 40], [1, 55], [2, 35], [4, 30], [14, 25]];
  for (let n = 0; n < 182; n++) {
    const d = new Date(Date.now() - n * 86_400_000), day = new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10), roll = (n * 7919 + 13) % 11;
    if (roll < 3) continue;
    const row = {};
    for (const [g, m] of mix) if ((n + g) % 3 !== 0) row[GAMES[g]] = Math.round(m * (0.4 + roll / 9) * (d.getDay() % 6 ? 0.7 : 1.5));
    (out[`rx.pt.m.${day.slice(0, 7)}@${ME.id}`] ??= {})[day] = row;
  }
  return out;
};
const file = async (url) => JSON.parse((await download(url)).body);
/** Nova's badges: some of each game's own, the newest first. */
const OWNED = [[2440500124, 24], [703124385, 9], [245662005, 6], [31970568, 7], [601130232, 12], [1537690962, 0]];
const badges = {
  [`https://badges.roblox.com/v1/users/${Nova.id}/badges?*`]: async () => ({ previousPageCursor: null, nextPageCursor: null, data: (await Promise.all(OWNED.filter(([, n]) => n).map(async ([u, n]) => (await file(`https://badges.roblox.com/v1/universes/${u}/badges?limit=100&sortOrder=Asc`)).data.slice(0, n)))).flat().map((b) => ({ ...b, awarder: { id: b.awardingUniverse.rootPlaceId, type: "Place" } })) }),
};
/** Games Nova made, with the pictures of Roblox's own classic places: [universe, place, name]. */
const SECRET = [[13058, 1818, "Sky Castle (work in progress)"], [295594, 14403, "Canyon Race test"], [246424, 25415, "Rocket Hangout"]];
/** For one small change in the line of the @username. */
const named = async (s) => { await s.wait(900); await s.on(); await s.wait(500); await s.spot(".user-profile-header :has(>.stylistic-alts-username)", 8); await s.wait(1800); };
const MANY = [...COMMUNITIES, [2613928, "Fan"], [17264167, "Top Model"], [4372130, "Pirate"], [12836673, "Member"]];
const SORT = ".profile-communities button[aria-haspopup=menu]";
/** Scrolls to a section and frames it from its heading on, `down` pixels from the top of the picture. */
const toSection = async (s, section, wide = 900, x = 356, down = 30) => {
  await s.page.locator(section).first().waitFor();
  for (let i = 0; i < 2; i++) { await s.page.locator(section).first().evaluate((e, y) => window.scrollBy(0, e.getBoundingClientRect().top - y), 120 + down); await s.wait(1500); }
  await s.frame({ x, y: 120, width: wide, height: wide / 1.6 }, { wide, pad: 0 });
};
/** Roblox's page for an address that does not exist, in Milo's window. */
const lost = (ctx) => ctx.route("https://www.roblox.com/banned-users/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(HOME, "pages", "home.html"), "utf8").replace('<div id="places-list-web-app"></div>', `<link rel="stylesheet" href="https://static.rbxcdn.com/css/page___b221c14a68353f7d2aa5773ad7dff104_m.css/fetch"><div class="request-error-page-content"><div class="default-error-page section-content"><img src="https://images.rbxcdn.com/d8ff6ab6cc7b632e0377bdb206f69490.png" class="error-image dark" alt="Error Image"><div class="message-container"><h3 class="error-title">Something went wrong</h3><h4 class="error-message">404<span>|</span>Page Not found</h4></div><div class="action-buttons"><a class="btn-primary-md btn-min-width" href="#">Back</a> <a class="btn-control-md btn-min-width" href="#">Home</a></div></div></div>`) }));

const member = (id, name, role) => ({ "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [{ group: { id, name, memberCount: 2000, hasVerifiedBadge: true }, role: { id: id * 10, name: role, rank: 10 } }] } });

export default {
  "profileExtras.enabled": on("profileExtras.enabled", { settings: { "profile.ageChecked": true, "profileExtras.friends": true, "profileExtras.extras": true, "profileExtras.notes": true }, answers: insights(KNOWN), before: openAbout(1010) }),
  "profileExtras.friends": on("profileExtras.friends", { settings: { "profileExtras.enabled": true }, answers: insights(KNOWN) }),
  "profileExtras.notes": on("profileExtras.notes", { settings: { "profileExtras.enabled": true, "profileExtras.notes": true }, off: false, before: openAbout(), async play(s) { await s.click("#rx-about [data-rx=note] .rx-note", 800); await s.wait(250); await s.type("Good at DOORS, plays on Fridays", 55); await s.wait(1000); } }),
  "profileExtras.creator": on("profileExtras.creator", { settings: { "profile.ageChecked": true, "profileExtras.enabled": true }, before: openAbout(), answers: { [`https://games.roblox.com/v2/users/${Nova.id}/games*`]: { previousPageCursor: null, nextPageCursor: null, data: [1, 2, 3, 4].map((n) => ({ id: 80_000_000_000 + n })) },
    "https://games.roblox.com/v1/games?universeIds=8000*": { data: [[1, 1840, 9_120_000], [2, 312, 1_870_000], [3, 24, 96_000], [4, 3, 4100]].map(([n, playing, visits]) => ({ id: 80_000_000_000 + n, playing, visits })) } } }),
  "profileExtras.extras": on("profileExtras.extras", { settings: { "profile.ageChecked": true, "profileExtras.enabled": true }, answers: insights(KNOWN.filter((k) => k.insightCase !== 1)), before: openAbout(800) }),
  "profile.rolimons": on("profile.rolimons", { settings: { "profileExtras.enabled": true }, answers: rolimons }),
  "profile.status": on("profile.status", {}, { About: { description: `${ABOUT}\ns:Building a sky castle, come and help!` } }),
  "profile.statusEdit": (() => { let text = `${ABOUT}\ns:Looking for a DOORS team`; return on("profile.statusEdit", { settings: { "profile.status": true, "profile.statusEdit": true }, off: false, answers: { "https://users.roblox.com/v1/description": ({ method, body }) => { if (method === "POST") text = JSON.parse(body).description; return { description: text }; } },
    async before(s) { await drawn(s); await s.page.locator(".rx-bubble").waitFor(); await s.frame({ x: 370, y: 270, width: 740, height: 462 }, { wide: 740, pad: 0 }); },
    async play(s) { await s.click(".rx-bubble", 600); await s.wait(600); await s.click("dialog input", 400); await s.page.keyboard.press("Control+A"); await s.type("Building a sky castle!", 40); await s.click('dialog button:has-text("Save")', 400); await s.wait(700); await s.click('dialog:has-text("Change your About") button:has-text("Save")', 350); await s.wait(1300); } }, { ...ME_PAGE, About: { description: text } }, ME); })(),
  "profile.statusHome": { page: "/home", see: ".friends-carousel-list-container", wide: 760, at: [0, 0.6], off: false, settings: { ...QUIET, "profile.status": true, "profile.statusHome": true, "peek.enabled": false }, answers: { [`https://users.roblox.com/v1/users/${byName.Pixel.id}`]: { id: byName.Pixel.id, name: "pixelpea", displayName: "Pixel", description: "s:Anyone up for Jailbreak tonight?", created: byName.Pixel.created, isBanned: false } },
    async play(s) { await s.move(`.friends-carousel-list-container a[href*="${byName.Pixel.id}"]`, 900); await s.wait(2300); } },
  "profile.friendedFrom": { page: "/users/friends", wide: 860, settings: { ...QUIET, "peek.enabled": false }, answers: { "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": ({ body }) => ({ userInsights: JSON.parse(body).userIds.map((id, i) => ({ targetUser: Number(id), profileInsights: [{ insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: ["InGame", "UserProfile", "QrCode", "InGame", "PlayerSearch", "FriendRecommendations", "InGame", "ProfileShare"][Number(id) % 8] } }] })) }) },
    async before(s) { await s.page.locator(".avatar-card").first().waitFor(); await s.wait(1500); await s.frame({ x: 366, y: 225, width: 660, height: 412 }, { wide: 660, pad: 0 }); }, async play(s) { await s.wait(1000); await s.on(); await s.wait(2300); } },
  "profile.followsYou": on("profile.followsYou", { answers: { "https://friends.roblox.com/v1/user/following-exists": { followings: [{ userId: Nova.id, isFollowing: false, isFollowed: true }] } }, play: named }),
  "profile.playtime": on("profile.playtime", { store: played(), css: "#content{padding-bottom:700px}", async before(s) { await s.set({ "profile.playtime": true }); await drawn(s); await toSection(s, "#rx-playtime", 860, 366, 230); } }, ME_PAGE, ME),
  "completion.enabled": on("completion.enabled", { settings: { "completion.enabled": true }, off: false, answers: badges, async before(s) { await drawn(s); await toSection(s, "#rx-done", 1010, 348, 260); }, async play(s) { await s.click("#rx-done button", 800); await s.wait(3200); } }),
  "profile.ageChecked": on("profile.ageChecked", { settings: { "profile.friendedFrom": true }, answers: { "https://inventory.roblox.com/v1/users/*/is-owned": true }, before: openAbout() }),
  "profile.socialLinks": on("profile.socialLinks", {}, { About: { socialLinks: { youtube: { url: "https://www.youtube.com/@Roblox", target: "Nova Plays" }, twitch: { url: "https://www.twitch.tv/roblox", target: "novaplays" }, discord: { url: "https://discord.gg/roblox", target: "Sky Builders" }, x: { url: "https://x.com/Roblox", target: "@novaplays" } } } }),
  "profile.usernameColor": on("profile.usernameColor", { play: named }),
  "profile.sectionTabs": on("profile.sectionTabs", { async before(s) { await drawn(s); await toSection(s, ".profile-favorite-experiences"); },
    async play(s) { await s.wait(1000); await s.on(); await s.wait(1300); await s.click('#rx-ptabs [role=tab]:has-text("Badges")', 700); await s.wait(1400); } }),
  "profile.links": on("profile.links", { settings: { "profile.links": true }, off: false, async before(s) { await head(s); await s.page.locator("[data-rx=explore]").waitFor(); }, async play(s) { await s.click("[data-rx=explore]", 700); await s.wait(600); for (const name of ["Inventory", "Favorites", "Rolimons", "Copy ID"]) { await s.move(`[role=menuitem]:has-text("${name}")`, 300); await s.wait(300); } await s.wait(400); } }),
  "profile.sendTrade": on("profile.sendTrade"),
  "profile.friendsRow": on("profile.friendsRow", { async before(s) { await drawn(s); await toSection(s, ".profile-favorite-experiences", 760, 356, 130); } }, { Friends: null }),
  "profile.groupFilters": on("profile.groupFilters", { answers: { [`https://groups.roblox.com/v1/users/${Nova.id}/groups/roles*`]: () => rolesIn(MANY) }, settings: { "profile.groupFilters": true }, off: false, store: { "rx.profile.groupSort": "", "rx.profile.groupGrid": false },
    async before(s) { await drawn(s); await toSection(s, ".profile-communities", 800, 552); }, async play(s) { await s.click(SORT, 700); await s.wait(500); await s.click('[role^=menuitem]:has-text("Name: A to Z")', 500); await s.wait(1100); await s.click(SORT, 500); await s.wait(300); await s.click('[role^=menuitem]:has-text("Show all in a grid")', 500); await s.wait(1100); }  }, { Communities: { communityIds: MANY.map(([id]) => id) } }),
  "profile.hiddenGames": on("profile.hiddenGames", { settings: { "profile.hiddenGames": true }, off: false, answers: { [`https://games.roblox.com/v2/users/${Nova.id}/games*`]: { previousPageCursor: null, nextPageCursor: null, data: [] },
      [`https://inventory.roblox.com/v1/users/${Nova.id}/places/inventory*`]: { previousPageCursor: null, nextPageCursor: null, data: SECRET.map(([universeId, placeId, name]) => ({ universeId, placeId, name, creator: { id: Nova.id, name: Nova.name, type: "User" } })) } },
    async before(s) { await drawn(s); await s.page.locator("[data-rx=explore]").waitFor(); await s.frame({ x: 340, y: 210, width: 760, height: 475 }, { wide: 760, pad: 0 }); }, async play(s) { await s.click("[data-rx=explore]", 700); await s.wait(2200); } }),
  "banned.profile": { page: "/home", wide: 900, settings: QUIET, answers: { [`https://users.roblox.com/v1/users/${Rex.id}`]: { id: Rex.id, name: Rex.name, displayName: Rex.display, description: "", created: Rex.created, isBanned: true, externalAppDisplayName: null, hasVerifiedBadge: false } }, async before(s) { await lost(s.ctx); await s.page.goto(`https://www.roblox.com/banned-users/${Rex.id}/profile`); await s.wait(3000); await s.frame({ x: 370, y: 60, width: 900, height: 562 }, { wide: 900, pad: 0 }); }, async play(s) { await s.wait(1000); await s.on(); await s.wait(3500); } },
  "tags.profile": on("tags.profile", { settings: { "tags.star": true, "tags.custom": true, "tags.staff": true }, store: CATS }),
  "tags.staff": on("tags.staff", { settings: { "tags.profile": true }, answers: member(1200769, "Official Group of Roblox", "Employee") }, { UserProfileHeader: { isVerified: true } }),
  "tags.star": on("tags.star", { settings: { "tags.profile": true, "tags.star": false }, answers: member(4199740, "Roblox Video Stars", "Video Star") }, { UserProfileHeader: { isVerified: true } }, byName.Ivy),
  "tags.verified": tag("tags.verified", [Marlo, Tess], { verified: [Marlo, Tess] }),
  "tags.mutual": tag("tags.mutual", [Tess, Wren]),
  "tags.new": tag("tags.new", [Bo, Wren], { age: new Map([[Bo, 4], [Wren, 11]]) }),
  "tags.veteran": tag("tags.veteran", [Tess, Otis], { age: new Map([[Tess, 5300], [Otis, 4100]]) }),
  "tags.banned": tag("tags.banned", [Bo, Rex], { banned: [Bo, Rex] }),
  "tags.custom": tag("tags.custom", [Marlo, Wren], { store: CATS }),
};
