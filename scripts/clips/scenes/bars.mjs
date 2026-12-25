// Clips for the top bar, the left menu, hidden things, search and links. What a scene can do: ../studio.mjs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { answer } from "../answers.mjs";
import { HOME, ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";

const ask = (url, method = "GET", body) => answer({ url, method, body, download });
/** One of Roblox's switches (which design a page gets) with other values: { "Layer.Name": { Key: value } }. */
const switched = (patch) => {
  const turn = (name, v) => patch[name] ? { ...v, experimentName: v?.experimentName ?? name, parameters: { ...v?.parameters, ...patch[name] } } : v;
  return {
    "https://apis.roblox.com/product-experimentation-platform/v1/projects/*/layers/*": async ({ url, method, body }) => turn(decodeURIComponent(/layers\/([^/]+)/.exec(url)[1]), await ask(url, method, body)),
    "https://apis.roblox.com/product-experimentation-platform/v1/projects/*/values": async ({ url, method, body }) => { const a = await ask(url, method, body); for (const k of Object.keys(JSON.parse(body).layers ?? {})) if (patch[k]) a.layers[k] = turn(k, a.layers[k]); return a; },
  };
};

// ── parts of the page ──
const MENU = ".left-nav", row = (path) => `${MENU} nav > ul > li:has(> a[href*="${path}"])`, bar = (id) => `#header li[data-rx-key="bar:${id}"]`;
const LOGO = "#header .navbar-brand", SEARCH = "#navbar-search-input";
/** A fixed part of the page, for spot() and move(). */
const area = (x, y, width, height) => ({ boundingBox: async () => ({ x, y, width, height }) });
/** The right end of the top bar. */
const RIGHT = { x: 865, y: 0, width: 560, height: 350 }, PANEL = { x: 725, y: 0, width: 700, height: 437 }, MENU_TOP = { x: 0, y: 0, width: 560, height: 350 };
const inView = (sel) => (s) => s.page.locator(sel).first().waitFor({ timeout: 40_000 });
const pictures = (s, sel, least = 1) => s.page.waitForFunction(([q, n]) => { const l = [...document.querySelectorAll(q)].filter((i) => { const r = i.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; }); return l.length >= n && l.every((i) => i.complete && i.naturalWidth); }, [sel, least], { timeout: 40_000 });
/** Home as it stays: friends with their pictures and what they do, games with theirs. */
const home = async (s) => { await pictures(s, ".friends-carousel-list-container img", 9); await s.page.waitForFunction(() => /Playing/.test(document.querySelector(".friends-carousel-list-container")?.textContent), null, { timeout: 40_000 }); await pictures(s, "#HomeContainer img", 15); };

const switchOn = (before = 1100, after = 1700) => async (s) => { await s.wait(before); await s.on(); await s.wait(after); };
/** A new button in the top bar: it comes, then the pointer goes there. */
const button = (id, more = {}) => ({ page: "/home", see: RIGHT, wide: 560, spot: area(1000, 0, 420, 40), async play(s) { await s.wait(900); await s.on(); await s.wait(700); await s.move(bar(id), 700); await s.wait(700); }, ...more });

// ── made-up answers ──
const OWNED = [[90_000_000_401, "Block Bakery", 48_200], [90_000_000_402, "Sky Racers", 21_650]];
const FUNDS = {
  "https://groups.roblox.com/v*/users/*/groups/roles*": { data: OWNED.map(([id, name], i) => ({ group: { id, name, memberCount: 1840 + i * 700, hasVerifiedBadge: false, owner: { userId: ME.id, username: ME.name } }, role: { id: 9000 + i, name: "Owner", rank: 255 } })) },
  "https://economy.roblox.com/v1/groups/*/currency": ({ url }) => ({ robux: OWNED.find(([id]) => url.includes(String(id)))?.[2] ?? 0 }),
};
const option = (v) => ({ option: { optionValue: v }, requiredActions: [] });
const PRIVACY = { "https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options": {
  whoCanJoinMeInExperiences: { currentValue: "Friends", options: ["All", "Followers", "Following", "Friends", "NoOne"].map(option) },
  whoCanSeeMyOnlineStatus: { currentValue: "AllUsers", options: ["AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "NoOne"].map(option) } } };
const BETA = {
  "https://apis.roblox.com/test-pilot-api/v1/beta-programs": { betaPrograms: [{ id: "studio-beta", displayName: "Roblox Studio Beta", description: "Try new Studio tools before everybody else." }, { id: "player-beta", displayName: "Roblox App Beta", description: "Get the next version of the app a week early." }] },
  "https://apis.roblox.com/test-pilot-api/v1/opt-in": { optIn: { programId: "player-beta" } },
};
const PLAYABLE = { "https://games.roblox.com/v1/games/multiget-playability-status*": [{ playabilityStatus: "Playable", isPlayable: true, universeId: 2440500124, unplayableDisplayText: null, playableUxTreatment: null, upsellUxTreatment: null, privatePlaytestInfo: null }] };
const TESS = OTHERS[1];
const found = (type, contents) => ({ searchResults: [{ contentGroupType: type, contents, topicId: "1" }], nextPageToken: "", filteredSearchQuery: null, vertical: type, sorts: null, paginationMethod: "", sdui: null });
const PEOPLE = [{ id: TESS.id, name: "beekeepertess", display: "Tess" }, { id: OTHERS[2].id, name: "beebuddybo77", display: "Bo" }];
const games = async (ids) => {
  if (!ids.length) return [];
  const [g, v] = await Promise.all([ask(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`), ask(`https://games.roblox.com/v1/games/votes?universeIds=${ids.join(",")}`)]);
  return g.data.map((x) => { const n = v.data.find((y) => y.id === x.id); return { contentType: "Game", contentId: x.id, universeId: x.id, rootPlaceId: x.rootPlaceId, name: x.name, playerCount: x.playing, totalUpVotes: n?.upVotes ?? 0, totalDownVotes: n?.downVotes ?? 0, creatorName: x.creator.name, isSponsored: false }; });
};
const KNOWN = { bee: [601130232], pizza: [47545], tower: [703124385], tycoon: [31970568, 1516533665] };
const FIND = {
  "https://apis.roblox.com/search-api/omni-search*": async ({ url }) => {
    const u = new URL(url).searchParams, q = (u.get("searchQuery") ?? "").trim().toLowerCase();
    return u.get("verticalType") === "user" ? found("User", PEOPLE.filter((p) => q.length > 1 && p.name.includes(q)).map((p) => ({ username: p.name, displayName: p.display, isPreviousUsernameMatch: false, hasVerifiedBadge: false, contentType: "User", contentId: p.id })))
      : found("Game", await games(Object.entries(KNOWN).filter(([k]) => q.length > 1 && k.startsWith(q)).flatMap(([, ids]) => ids).concat(q.length < 2 ? [47545] : [])));
  },
  "https://users.roblox.com/v1/usernames/users": { data: [] },
  // Roblox's own items only: a creator's name can be a player's
  "https://catalog.roblox.com/v1/search/items/details*": ({ url }) => ask(`https://catalog.roblox.com/v1/search/items/details?Keyword=${encodeURIComponent(new URL(url).searchParams.get("Keyword"))}&CreatorTargetId=1&CreatorType=User&Limit=10`),
  "https://apis.roblox.com/games-autocomplete/v1/get-suggestion/*": ({ url }) => { const q = decodeURIComponent(url.split("/").pop().split("?")[0]); return { prefix: q, algorithmName: "", entries: ["bee swarm simulator", "bee swarm simulator codes"].filter((x) => x.startsWith(q)).map((searchQuery) => ({ type: 0, score: 1, universeId: 0, canonicalTitle: null, thumbnailUrl: null, searchQuery, trendingSearchStartDateTime: null })) }; },
  "https://apis.roblox.com/universes/v1/search*": { data: [[47545, 192800, "Pizza Tower Tycoon", 3]].map(([id, rootPlaceId, name, h]) => ({ id, rootPlaceId, name, isArchived: false, privacyType: "Public", creatorType: "User", creatorTargetId: ME.id, creatorName: ME.name, updated: new Date(Date.now() - h * 3_600_000).toISOString() })) },
  "https://apis.roblox.com/creator-resources-search-api/v1/search/docsite": async ({ url, body }) => JSON.parse((await download(url, body)).body),
};

/** Roblox's settings page: nothing private in it. */
const ACCOUNT = {
  "https://www.roblox.com/my/settings/json":{ChangeUsernameEnabled:true,IsAdmin:false,UserId:ME.id,Name:ME.name,DisplayName:ME.display,IsEmailOnFile:true,IsEmailVerified:true,IsPhoneFeatureEnabled:true,RobuxRemainingForUsernameChange:0,PreviousUserNames:"",UseSuperSafePrivacyMode:false,IsAppChatSettingEnabled:true,IsGameChatSettingEnabled:true,IsSetPasswordNotificationEnabled:false,UserEmail:"m*******@example.com",UserEmailMasked:true,UserEmailVerified:true,CanHideInventory:true,CanTrade:true,MissingParentEmail:false,IsUpdateEmailSectionShown:true,IsUserConnectedToFacebook:false,IsTwoStepToggleEnabled:false,AgeBracket:0,UserAbove13:true,ClientIpAddress:"",AccountAgeInDays:3000,IsPremium:false,HasRobloxSubscription:false,IsBcRenewalMembership:false,HasCurrencyOperationError:false,Tab:null,ChangePassword:false,IsAccountPinEnabled:false,IsAccountRestrictionsFeatureEnabled:true,IsAccountSettingsSocialNetworksV2Enabled:false,IsUiBootstrapModalV2Enabled:true,IsDateTimeI18nPickerEnabled:true,InApp:false},
  "https://accountinformation.roblox.com/v1/phone":{countryCode:"",prefix:"",phone:"",isVerified:false,verificationCodeLength:6,canBypassPasswordForPhoneUpdate:true},
  "https://accountsettings.roblox.com/v1/emails":{verifiedEmail:"m*******@example.com",pendingEmail:null},
  "https://users.roblox.com/v1/birthdate":{birthMonth:4,birthDay:12,birthYear:2006},
  "https://users.roblox.com/v1/gender":{gender:1},
  "https://auth.roblox.com/v1/username/change/price":{price:1000},
  "https://accountsettings.roblox.com/v1/account/settings/account-country":{value:{countryName:"United States",localizedName:"United States",countryId:1}},
  "https://accountinformation.roblox.com/v1/promotion-channels":{promotionChannelsVisibilityPrivacy:"NoOne",facebook:null,twitter:null,youtube:null,twitch:null},
  "https://auth.roblox.com/v1/metadata":{},
  "https://apis.roblox.com/user-settings-api/v1/user-settings/metadata":{},
  "https://apis.roblox.com/user-settings-api/v1/user-settings":{},
  "https://apis.roblox.com/user-settings-api/v1/account-insights/age-group":{ageGroupTranslationKey:"Label.AgeGroupOver21",isChecked:true,ageVerificationDeadline:null,isPendingWithUnknownDeadline:false,estimatedAgeGroupTranslationKey:"",estimatedAge:0},
  "https://apis.roblox.com/age-verification-service/v1/age-verification/verified-age":{isVerified:false,verifiedAge:0,isSeventeenPlus:false},
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-linked-parents":{linkedParents:[]},
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/consents*":{consents:[]},
  "https://apis.roblox.com/account-management-api/*":{data:{userById:{settings:{notifications:{promotionalOffers:{channels:[]}}},id:String(ME.id)}}},
  "https://auth.roblox.com/v1/passkey/ListCredentials":{credentials:[]},
  "https://apis.roblox.com/age-verification-service/v1/age-verification/undo-age-verification-eligibility":{},
  "https://itemconfiguration.roblox.com/*":{},
  "https://apis.roblox.com/test-pilot-api/v1/beta-programs":{betaPrograms:[]},
  "https://apis.roblox.com/test-pilot-api/v1/opt-in":{optIn:null}};

const LINK = 'a[class="text-link"][href*="3982592"]';
/** The pointer passes the friends on its way: their cards would open. */
const noCards = (s) => s.page.addStyleTag({ content: "#HomeContainer { pointer-events: none }" });
/** Power Search open, with a text typed like a person does. */
const power = (text, more = {}) => ({ page: "/home", answers: FIND, off: false, see: { x: 250, y: 95, width: 928, height: 580 }, wide: 900, async before(s) { await s.page.keyboard.press("Control+k"); await s.wait(900); }, async play(s) { await s.wait(300); await s.type(text, 110); await s.wait(2200); }, ...more });

// ── parts Roblox shows only to some players, with its own names and classes: put in before the film ──
const put = (s, at, where, html) => s.page.evaluate(([a, w, h]) => document.querySelector(a).insertAdjacentHTML(w, h), [at, where, html]);
const covers = async (universe, n = 1) => (await ask(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universe}&countPerUniverse=${n}&defaults=true&size=768x432&format=Png&isCircular=false`)).data[0].thumbnails.map((x) => x.imageUrl);
/** A film of DOORS' own public pictures, moving slowly: Roblox gives its trailers only to players. */
async function trailer() {
  const file = path.join(HOME, "bars-trailer.webm");
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const pics = [];
  for (const [i, url] of (await covers(2440500124, 3)).entries()) { const f = path.join(HOME, `bars-trailer-${process.pid}-${i}.png`); fs.writeFileSync(f, (await download(url)).body); pics.push(f); }
  const film = `${file}.${process.pid}.webm`, cut = 1.3;
  execFileSync("ffmpeg", ["-v", "error", "-y", ...pics.flatMap((f) => ["-i", f]), "-filter_complex", `${pics.map((_, i) => `[${i}]scale=1536:864,zoompan=z='1+on/130':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${cut * 30}:s=768x432:fps=30[v${i}]`).join(";")};${pics.map((_, i) => `[v${i}]`).join("")}concat=n=${pics.length},loop=3:32767`, "-t", "12", "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "34", "-b:v", "0", "-g", "30", film]);
  for (const f of pics) fs.rmSync(f);
  fs.renameSync(film, file);
  return fs.readFileSync(file);
}
/** Chrome's own menu can't be filmed (it is no part of the page): drawn after it. */
const chromeMenu = (x, y) => { const line = (t, id = "", more = "") => `<div ${id && `id="${id}"`} style="padding:7px 28px 7px 34px;white-space:nowrap;position:relative">${t}${more}</div>`, box = "position:fixed;z-index:2147483000;padding:7px 0;border-radius:10px;background:#1f1f1f;color:#e3e3e3;font:13px/18px 'Segoe UI',Arial,sans-serif;box-shadow:0 6px 24px #000a;border:1px solid #3c3c3c";
  return `<style>.cm div:hover{background:#3a3a3a}</style><div class="cm" style="${box};left:${x}px;top:${y}px">${line("Open link in new tab")}${line("Open link in new window")}${line("Copy link address")}${line("ROXTRA", "cm-rx", `<span style="position:absolute;right:10px">›</span>`)}${line("Inspect")}</div><div class="cm" id="cm-sub" hidden style="${box};left:${x + 196}px;top:${y + 90}px">${line("Copy ID", "cm-id")}${line("Copy clean link")}${line("Copy universe ID")}</div>`; };

const scenes = {
  // ── top bar ──
  "bar.friendsButton": button("friends"),
  "bar.messagesButton": button("messages"),
  "bar.groupFunds": button("funds", { answers: FUNDS }),
  "bar.privacy": button("privacy", { answers: PRIVACY, see: PANEL, wide: 700, spot: undefined, async play(s) { await s.wait(700); await s.on(); await s.wait(600); await s.click(bar("privacy"), 600); await s.wait(1900); } }),
  "bar.betaPrograms": button("beta", { answers: BETA, see: PANEL, wide: 700, spot: undefined, async play(s) { await s.wait(700); await s.on(); await s.wait(600); await s.click(bar("beta"), 600); await s.wait(1900); } }),
  "bar.ageGroup": { page: "/home", see: RIGHT, wide: 560, spot: area(1088, 0, 142, 40), answers: { "https://users.roblox.com/v1/users/authenticated/age-bracket": { ageBracket: 0 } }, play: switchOn() },

  // ── left menu ──
  "bar.sidebarTiny": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, async play(s) { await s.wait(1000); await s.on(); await s.wait(700); await s.move({ x: 36, y: 300 }, 700); await s.wait(1100); } },
  "bar.sidebarToggle": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, async play(s) { await s.wait(800); await s.on(); await s.wait(600); await s.click("#header .menu-button", 800); await s.wait(1000); await s.press(); await s.wait(700); } },
  "bar.sidebarPinned": { page: "/home", see: { x: 0, y: 0, width: 960, height: 600 }, wide: 960, async before(s) { await (await s.ctx.newCDPSession(s.page)).send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1.5, mobile: false }); await s.wait(900); await pictures(s, "#HomeContainer img"); }, play: switchOn() },
  "bar.voiceBan": { page: "/home", see: MENU_TOP, wide: 560, spot: row("/users/profile"), answers: { "https://voice.roblox.com/v1/settings": { isVoiceEnabled: true, isBanned: true, bannedUntil: { Seconds: Math.floor(Date.now() / 1000) + 3 * 86_400 }, banReason: 7 } }, play: switchOn() },
  "bar.webClient": { page: "/home", see: { x: 0, y: 330, width: 560, height: 350 }, wide: 560, async play(s) { await s.wait(900); await s.on(); await s.spot("#rx-webclient", 4); await s.wait(500); await s.move("#rx-webclient", 700, 0.4); await s.wait(1000); } },
  "ui.verifiedBadge": { page: "/home", see: MENU_TOP, wide: 560, spot: row("/users/profile"), store: { "rx.verified": { uid: ME.id, v: true, at: Date.now() } }, play: switchOn() },
  "hide.friendCount": { page: "/home", see: { x: 0, y: 200, width: 560, height: 350 }, wide: 560, spot: row("/users/friends"), play: switchOn() },
  "hide.messageCount": { page: "/home", see: { x: 0, y: 130, width: 560, height: 350 }, wide: 560, spot: row("/my/messages"), play: switchOn() },
  "bar.hidePlus": { page: "/home", see: MENU_TOP, wide: 560, spot: row("/plus"), async play(s) { await s.wait(1100); await s.spot(null); await s.on(); await s.wait(1700); } },
  "ui.hideSidebarPromo": { page: "/home", see: { x: 0, y: 550, width: 560, height: 350 }, wide: 560, play: switchOn() },

  // ── the age looks ──
  "bar.ageTheme": { page: "/home", see: { x: 0, y: 0, width: 900, height: 562 }, wide: 900, off: false, settings: { "bar.ageTheme": "" }, async play(s) { await s.label("Normal", false); await s.wait(900); await s.set({ "bar.ageTheme": "kids" }); await s.label("Kids", true); await s.wait(1500); await s.set({ "bar.ageTheme": "select" }); await s.label("Select", true); await s.wait(1300); } },
  "bar.ageBadge": { page: "/home", see: MENU_TOP, wide: 560, spot: area(10, 0, 260, 40), off: false, settings: { "bar.ageTheme": "kids", "bar.ageBadge": "" }, async play(s) { await s.label("Roblox decides", false); await s.wait(1100); await s.set({ "bar.ageBadgeText": "Milo HQ", "bar.ageBadge": "text" }); await s.label("My own words", true); await s.wait(1400); await s.set({ "bar.ageBadge": "hide" }); await s.label("Hidden", true); await s.wait(1100); } },

  // ── hidden things ──
  "hide.appButton": { page: "/home", see: RIGHT, wide: 560, spot: ".download-app-nav-item", answers: switched({ "Website.DownloadFunnel": { IsTopNavDownloadEnabled: true } }), before: inView(".download-app-nav-item"), async play(s) { await s.wait(1100); await s.spot(null); await s.on(); await s.wait(1700); } },
  "hide.playInBrowser": { page: "/games/6516141723/DOORS", see: "#game-details-play-button-container", wide: 560, answers: { ...switched({ "Website.PlayInBrowser.Desktop": { PlayOnWebVariant: "TwoButton", ForcePlayOnWeb: true } }), ...PLAYABLE }, before: inView(".play-on-web-button-container"), play: switchOn() },

  "hide.ignoreAll": { page: "/users/friends#!/friend-requests", see: { x: 740, y: 110, width: 660, height: 412 }, wide: 660, spot: ".request-tab-header .ignore-button, .request-tab-header .foundation-web-button", answers: { "https://friends.roblox.com/v1/my/friends/requests*": { previousPageCursor: null, nextPageCursor: null, data: OTHERS.map((p, i) => ({ friendRequest: { sentAt: new Date(Date.now() - (i * 20 + 3) * 3_600_000).toISOString(), senderId: p.id, sourceUniverseId: null, originSourceType: "UserProfile", contactName: null, senderNickname: null }, mutualFriendsList: [], hasVerifiedBadge: false, description: null, created: null, isBanned: false, externalAppDisplayName: null, id: p.id, name: p.name, displayName: p.display })) } }, before: (s) => pictures(s, ".avatar-card img", 3), async play(s) { await s.wait(1100); await s.spot(null); await s.on(); await s.wait(1700); } },

  "ui.hideAds": { page: "/home", see: { x: 300, y: 40, width: 860, height: 537 }, wide: 860, settings: { "ui.hideAds": false }, async before(s) {
    const [pic] = await covers(31970568);
    await put(s, "#HomeContainer", "afterbegin", `<div class="ads-container" style="width:728px;margin:0 0 20px"><div style="display:flex;align-items:center;gap:20px;height:104px;border-radius:8px;overflow:hidden;background:linear-gradient(90deg,#0b5fc4,#19a7e8);color:#fff;font-weight:700"><img src="${pic}" style="width:185px;height:104px;object-fit:cover"><span style="font-size:24px;line-height:28px">Theme Park Tycoon 2<br><small style="font-size:15px;font-weight:500">Build the park of your dreams!</small></span><span style="margin-left:auto;margin-right:24px;padding:10px 22px;border-radius:8px;background:#fff;color:#0b5fc4">Play</span></div><div style="font-size:12px;line-height:20px;opacity:.7">Advertisement</div></div>`);
    await s.wait(500);
  }, play: switchOn() },
  // the cart of somebody without Plus: Roblox's own line under the total
  "hide.plusAds": { page: "/catalog/253159002/Pizza-Worker-Hat", see: ".subscribe-upsell-banner", wide: 640, at: [0.5, 0.7], answers: { "https://apis.roblox.com/subscriptions/v2/products*": { productKeys: ["plus"], products: [{ eligibleOffers: [], localizedPriceDisplayString: "$4.99", productTypeDetails: { robloxSubscriptionProductDetails: { featureConfig: { virtualTransactionDiscounts: [{ periodIndex: 0, discountPercent: 10 }] } } } }] } }, async before(s) {
    const add = s.page.getByRole("button", { name: "Add to cart" }).first(); await add.waitFor({ timeout: 40_000 }); await s.wait(1000); await add.click(); await s.wait(1200);
    await s.page.locator(".shopping-cart-btn").first().click(); await inView(".subscribe-upsell-banner")(s); await s.wait(1500);
  }, play: switchOn() },
  // Roblox's own prompt for a phone number, opened the way Roblox opens it
  "ui.hideUpsells": { page: "/home", see: { x: 290, y: 180, width: 860, height: 537 }, wide: 860, answers: { "https://apis.roblox.com/phone-number-api/v1/phone-prefix-list": [{ name: "United States", code: "US", prefix: "1", localizedName: "United States" }] }, async before(s) { await s.page.evaluate(() => window.Roblox.UpsellService.renderPhoneUpsell({ origin: "homepage" })); await s.page.locator(".phone-upsell-dialog").waitFor({ timeout: 40_000 }); await s.wait(800); }, play: switchOn() },
  "ui.hideRobuxBonus": { page: "/home", see: { x: 385, y: 40, width: 900, height: 562 }, wide: 900, async before(s) {
    await s.page.route("https://www.roblox.com/upgrades/robux", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fs.readFileSync(path.join(HOME, "pages", "charts.html"), "utf8") }));
    await s.page.goto("https://www.roblox.com/upgrades/robux"); await s.wait(1500);
    const [pic] = await covers(245662005), pack = ([n, usd], i) => `<div data-product-id="${i + 1}" style="display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:8px;background:var(--color-surface-200,#202227);font-size:18px;font-weight:700"><span class="icon-robux-28x28"></span>${n}<span style="margin-left:auto;padding:8px 18px;border-radius:8px;background:#335fff;color:#fff;font-size:15px">${usd}</span></div>`;
    await s.page.evaluate(([pic, packs]) => { document.querySelector("#content").innerHTML = `<div id="robux-redesign-page" style="width:800px;margin:0 auto;color:var(--color-content-emphasis,#fff)"><h1 style="margin:8px 0 14px">Buy Robux</h1><div data-section-type="PAYMENTS_PRODUCT_SECTION_TYPE_PERSONALIZED_BONUS"><div class="dark-theme" style="position:relative;height:210px;margin-bottom:14px;border-radius:12px;overflow:hidden;background:url('${pic}') center 40%/cover"><div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:20px;background:linear-gradient(0deg,#000c,#0000);color:#fff;font-size:24px;line-height:30px;font-weight:700">Get bonus items in Jailbreak<span style="font-size:15px;line-height:22px;font-weight:500">With every package below</span></div></div><div style="display:grid;gap:10px">${packs}</div></div></div>`; }, [pic, [["500", "$4.99"], ["1,000", "$9.99"], ["2,000", "$19.99"], ["5,250", "$49.99"]].map(pack).join("")]);
    await s.wait(800);
  }, play: switchOn() },
  "ui.noVideoAutoplay": { page: "/games/6516141723/DOORS", see: { x: 350, y: 45, width: 680, height: 425 }, wide: 680, crf: 46, fps: 20, answers: PLAYABLE, async before(s) {
    const body = await trailer();
    await s.page.route("https://www.roblox.com/clip-trailer.webm", (r) => r.fulfill({ contentType: "video/webm", body }));
    await pictures(s, "#game-details-carousel-container .carousel-item-active img");
    await put(s, "#game-details-carousel-container", "beforeend", `<div class="carousel-item carousel-item-active carousel-video game-preview-video-container" style="opacity:1;visibility:visible;z-index:5;padding:0;height:100%"><video src="/clip-trailer.webm" muted loop autoplay controls playsinline style="width:100%;height:100%;object-fit:cover"></video></div>`);
    await s.page.waitForFunction(() => document.querySelector("#game-details-carousel-container video").currentTime > 0.3);
  }, async play(s) { await s.wait(1300); await s.on(); await s.wait(1300); const v = await s.page.locator("#game-details-carousel-container video").boundingBox(); await s.click({ x: v.x + 24, y: v.y + v.height - 40 }, 700); await s.wait(700); } },

  // ── search ──
  "search.enabled": power("bee"),
  "search.games": power("#pizza"),
  "search.items": power("$pizza"),
  "search.groups": power("&pizza"),
  "search.users": power("@bee"),
  "search.mygames": power("~pizza"),
  "search.docs": power("/tween"),
  "search.devforum": power("?tween", { async before(s) {
    await s.worker.evaluate((now) => { const was = globalThis.fetch, day = 86_400_000, topics = [["Tween a model smoothly", 14, 2, true], ["Tween plays only once, how do I repeat it?", 6, 5, true], ["TweenService or lerp for a door?", 23, 9, false], ["Tween the size of a UI button", 9, 16, true]].map(([title, reply_count, d, has_accepted_answer], i) => ({ id: 9_900_001 + i, title, slug: "topic", reply_count, has_accepted_answer, category_id: 55, last_posted_at: new Date(now - d * day).toISOString() }));
      globalThis.fetch = (u, o) => !String(u).startsWith("https://devforum.roblox.com/") ? was(u, o) : Promise.resolve(Response.json(/search/.test(u) ? { topics, posts: [] } : { categories: [{ id: 55, name: "Scripting Support" }], category_list: { categories: [{ id: 55, name: "Scripting Support" }] } })); }, Date.now());
    await s.page.keyboard.press("Control+k"); await s.wait(900); } }),
  "search.local": power("tra"),
  "search.history": power("", { async play(s) { await s.wait(1200); await s.click(s.page.getByText("pizza worker hat").first(), 700); await s.wait(2400); }, store: { [`roxtra.searchHistory@${ME.id}`]: ["tower of hell", "pizza worker hat", "beekeepertess", "bee swarm simulator"].map((q, i) => ({ q, at: Date.now() - (i + 1) * 5_400_000 })) } }),
  "search.navPower": { page: "/home", answers: FIND, off: false, see: { x: 270, y: 0, width: 900, height: 562 }, wide: 900, crf: 45, before: noCards, async play(s) { await s.click(SEARCH, 500); await s.type("bee", 110); await s.wait(1500); const b = await s.page.locator(".navbar-search > div").last().boundingBox(); await s.click({ x: b.x + 90, y: b.y + b.height - 24 }, 700); await s.wait(2200); } },
  "search.bannedUsers": { page: "/search/users?keyword=robbyfalcon_x81", see: "#react-player-search-web-app", wide: 760, at: [0, 0], answers: {
    "https://apis.roblox.com/search-api/omni-search*": found("User", [{ username: TESS.name, displayName: TESS.display, isPreviousUsernameMatch: false, hasVerifiedBadge: false, contentType: "User", contentId: TESS.id }]),
    "https://users.roblox.com/v1/usernames/users": { data: [{ requestedUsername: "robbyfalcon_x81", hasVerifiedBadge: false, id: 90_000_000_777, name: "robbyfalcon_x81", displayName: "Robby" }] },
    "https://users.roblox.com/v1/users/90000000777": { id: 90_000_000_777, name: "robbyfalcon_x81", displayName: "Robby", description: "", created: "2016-05-04T10:00:00Z", isBanned: true, externalAppDisplayName: null, hasVerifiedBadge: false }, "https://avatar.roblox.com/v*/avatar/users/90000000777/avatar": () => ask(`https://avatar.roblox.com/v2/avatar/users/${OTHERS[0].id}/avatar`) }, play: switchOn(1100, 2200) },
  "search.button": { page: "/home", see: { x: 640, y: 0, width: 560, height: 350 }, wide: 560, spot: area(872, 0, 40, 40), async play(s) { await s.wait(900); await s.on(); await s.wait(1700); } },
  "ui.contextMenu": { page: "/home", off: false, see: { x: 430, y: 450, width: 720, height: 450 }, wide: 720, crf: 43, async play(s) {
    await s.move({ x: 560, y: 475 }, 700); await s.press("right"); await put(s, "body", "beforeend", chromeMenu(564, 479)); await s.wait(350);
    await s.move("#cm-rx", 500); await s.page.evaluate(() => { document.querySelector("#cm-sub").hidden = false; }); await s.wait(300); await s.click("#cm-id", 600);
    await s.page.evaluate(() => document.querySelectorAll(".cm").forEach((x) => x.remove()));
    await s.worker.evaluate(async (linkUrl) => { const [tab] = await chrome.tabs.query({ url: "https://www.roblox.com/home*" }); chrome.contextMenus.onClicked.dispatch({ menuItemId: "rx-copy-id", linkUrl, pageUrl: tab.url }, tab); }, "https://www.roblox.com/games/6516141723/x"); await s.wait(1700);
  } },
  // the kept game page is DOORS; the same page for a game that has such a link in its description
  "ui.richLinks": { page: "/games/6516141723/DOORS", see: LINK, wide: 640, at: [0.1, 0.5], async before(s) {
    const html = fs.readFileSync(path.join(HOME, "pages", "game.html"), "utf8").replaceAll("6516141723", "1537690962").replaceAll("2440500124", "601130232");
    await s.page.route("https://www.roblox.com/games/1537690962/Bee-Swarm-Simulator", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
    await s.page.goto("https://www.roblox.com/games/1537690962/Bee-Swarm-Simulator"); await inView(LINK)(s); await s.wait(1500);
  }, play: switchOn() },
  "settings.inRoblox": { page: "/my/account", answers: ACCOUNT, see: { x: 330, y: 40, width: 860, height: 537 }, wide: 860, before: inView(".menu-option"), async play(s) { await s.wait(1000); await s.on(); await s.wait(900); await s.click("#roxtra-panel #roxtra", 800); await s.wait(2000); } },
  "settings.gearItem": { page: "/home", off: false, see: RIGHT, wide: 560, async play(s) { await s.click("#navbar-settings button", 700); await s.wait(700); await s.move("[data-rx-gear]", 700); await s.wait(1300); } },
  "search.navSuggest": { page: "/home", answers: FIND, off: false, see: { x: 270, y: 0, width: 900, height: 562 }, wide: 900, before: noCards, async play(s) { await s.click(SEARCH, 600); await s.wait(200); await s.type("bee", 130); await s.wait(2600); } },
};

/** What a scene before this one left on: off again. */
const CLEAN = { ...Object.fromEntries(Object.keys(scenes).filter((k) => /^(bar|hide)\.|^ui\.(hide(?!Ads)|no)/.test(k)).map((k) => [k, false])), "bar.sidebarHidden": false, "bar.sidebarPinned": false, "bar.ageTheme": "", "bar.ageBadge": "", "bar.ageBadgeText": "", "search.button": false, "ui.verifiedBadge": true, "ui.hideAds": true, "ui.richLinks": true, "search.bannedUsers": true, "settings.inRoblox": true };
export default Object.fromEntries(Object.entries(scenes).map(([k, s]) => [k, { pointer: false, ...s, store: { "rx.verified": { uid: ME.id, v: false, at: Date.now() }, ...s.store }, settings: { ...CLEAN, ...s.settings }, before: async (x) => { if (s.page === "/home") await home(x); await s.before?.(x); } }]));
