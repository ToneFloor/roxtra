// What Roblox answers while a clip is filmed. About people, money and chats: made up here. About games and items: what anybody sees without an
// account, downloaded once. `undefined`: nobody answers, the request fails and is listed as missing.
import fs from "node:fs";
import path from "node:path";
import { EVERYBODY, FRIENDS, HOME, ME, person } from "./people.mjs";

/** Universe ids of well-known public games. The first ones are what Milo plays. */
export const GAMES = [245662005, 2440500124, 703124385, 31970568, 601130232, 47545, 210851291, 2092410051, 65241, 66654135, 1686885941, 383310974, 994732206, 7436755782, 5203828273, 3647333358, 4777817887, 2619619496, 3317771874, 88070565, 2471084, 4839802560, 1668992109, 6035872082, 111958650, 1516533665, 3085257211, 321778215, 83858907, 1202096104, 3183403065, 2380077519, 498490399, 1119466531, 1335695570, 140239261];
/** What friends are playing: [place, name]. */
const PLACE = { 245662005: [606849621, "Jailbreak"], 2440500124: [6516141723, "DOORS"], 703124385: [1962086868, "Tower of Hell"] };

const switches = JSON.parse(fs.readFileSync(path.join(HOME, "switches.json"), "utf8"));
const at = (h) => `https://tr.rbxcdn.com/clips/${h}.png`, combined = (p) => p.display;
export const hours = (n) => new Date(Date.now() - n * 3_600_000).toISOString();

const presence = (p) => {
  const place = p.playing === undefined ? null : GAMES[p.playing];
  return { userPresenceType: place ? 2 : p.studio ? 3 : p.online ? 1 : 0, lastLocation: place ? PLACE[place][1] : p.studio ? "Studio" : "Website", placeId: place ? PLACE[place][0] : null, rootPlaceId: place ? PLACE[place][0] : null, gameId: place ? "11111111-2222-4333-8444-555555555555" : null, universeId: place, userId: p.id };
};
const TYPES = { 2: "TShirt", 8: "Hat", 11: "Shirt", 12: "Pants", 17: "Head", 18: "Face", 19: "Gear", 27: "Torso", 28: "RightArm", 29: "LeftArm", 30: "LeftLeg", 31: "RightLeg", 41: "HairAccessory", 42: "FaceAccessory", 43: "NeckAccessory", 44: "ShoulderAccessory", 45: "FrontAccessory", 46: "BackAccessory", 47: "WaistAccessory", 78: "MoodAnimation", 79: "DynamicHead" };
/** What somebody wears: everything in their official character. `outfit`: its id, for the 3D model. */
export async function wearing(p, download) {
  const r = JSON.parse((await download(`https://catalog.roblox.com/v1/bundles/${p.look}/details`)).body), head = r.items.some((x) => x.type === "Asset" && x.assetType === 17);
  const assets = r.items.filter((x) => x.type === "Asset" && TYPES[x.assetType] && !(head && [78, 79].includes(x.assetType))).map((x) => ({ id: x.id, name: x.name, assetType: { id: x.assetType, name: TYPES[x.assetType] }, currentVersionId: x.id * 10 }));
  return { assets, outfit: r.items.find((x) => x.type === "UserOutfit")?.id, scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15", bodyColors: { headColorId: 125, torsoColorId: 125, rightArmColorId: 125, leftArmColorId: 125, rightLegColorId: 125, leftLegColorId: 125 }, bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((k) => [`${k}Color3`, "EAB892"])), defaultShirtApplied: false, defaultPantsApplied: false, emotes: [] };
}
const worn = async (p, d) => { const { outfit: _, ...x } = await wearing(p, d); return x; };
/** Their 3D model: Roblox's own file for that character. */
const model = async (p, d) => ({ targetId: p.id, ...JSON.parse((await d(`https://thumbnails.roblox.com/v1/users/outfit-3d?outfitId=${(await wearing(p, d)).outfit}`)).body) });
const KIND = { AvatarHeadShot: "head", AvatarBust: "head", AvatarHeadshot: "head", Avatar: "body", AvatarFullBody: "body" };

/** thumbnails/v1/batch: pictures of our people from here, the rest from Roblox. */
async function pictures(body, download) {
  const list = JSON.parse(body), mine = [], rest = [];
  for (const q of list) (KIND[q.type] && person(q.targetId) ? mine : rest).push(q);
  const out = mine.map((q) => ({ requestId: q.requestId, errorCode: 0, errorMessage: "", targetId: q.targetId, state: "Completed", imageUrl: at(`${person(q.targetId).look}-${KIND[q.type]}`), version: "TN3" }));
  if (rest.length) out.push(...JSON.parse((await download("https://thumbnails.roblox.com/v1/batch", JSON.stringify(rest))).body).data);
  return { data: out };
}

const card = (id, i) => ({ contentType: "Game", contentId: id, contentStringId: "", contentMetadata: {}, analyticsData: { sourceSortId: "100000000", newGameEnum: "0" }, _i: i });
const games = async (download) => JSON.parse((await download(`https://games.roblox.com/v1/games?universeIds=${GAMES.join(",")}`)).body).data;
/** Home's rows. */
async function omni(download) {
  const votes = new Map(JSON.parse((await download(`https://games.roblox.com/v1/games/votes?universeIds=${GAMES.join(",")}`)).body).data.map((v) => [v.id, v]));
  const Game = Object.fromEntries((await games(download)).map((g) => [g.id, { totalUpVotes: votes.get(g.id)?.upVotes ?? 0, totalDownVotes: votes.get(g.id)?.downVotes ?? 0, universeId: g.id, name: g.name, rootPlaceId: g.rootPlaceId, description: null, playerCount: g.playing, primaryMediaAsset: {}, under9: false, under13: false, minimumAge: 0, contentMaturity: "mild", ageRecommendationDisplayName: "Mild", friendVisits: null, layoutDataBySort: {} }]));
  const sort = (topic, topicId, treatmentType, ids, more = {}) => ({ topic, topicId, treatmentType, recommendationList: ids.map(card).map(({ _i, ...x }) => x), nextPageTokenForTopic: null, numberOfRows: 1, topicLayoutData: {}, analyticsData: {}, subId: "", ...more });
  return { pageType: "Home", requestId: "clips", sortsRefreshInterval: 3600, contentMetadata: { Game }, sorts: [
    { ...sort("Friends", 600000000, "FriendCarousel", []), recommendationList: null },
    sort("Recommended For You", 100000000, "Carousel", GAMES.slice(10, 34)),
    sort("Continue", 100000003, "Carousel", GAMES.slice(0, 12)),
    sort("Favorites", 100000001, "Carousel", [...GAMES.slice(3, 9), ...GAMES.slice(0, 3)]),
  ] };
}
const details = (ids) => ids.map(person).filter(Boolean);
const profile = (p) => ({ userId: p.id, names: { username: p.name, displayName: p.display, combinedName: combined(p) }, isVerified: false });
const chats = () => FRIENDS.slice(0, 4).map((p, i) => ({ source: "channels", id: `chat-${i}`, type: "one_to_one", name: p.display, is_default_name: true, created_by: ME.id, participant_user_ids: [ME.id, p.id], user_data: Object.fromEntries([ME, p].map((x) => [x.id, { id: x.id, name: x.name, display_name: x.display, combined_name: combined(x), is_verified: false }])),
  messages: [], unread_message_count: i < 2 ? 1 : 0, updated_at: hours(i * 3 + 1), created_at: hours(900), moderation_type: "none", sort_index: 100 - i, call_button_eligibility: "none", participant_pending_status: "none", osa_acknowledgement_status: "none", user_opted_into_chat_messages: "true" }));

/** Tried in order. `m`: the match, `q`: { url, method, body }, `d`: download. */
const ANSWERS = [
  // which design a page gets, and other things that are the same for everybody
  [/product-experimentation-platform\/v1\/projects\/\d+\/layers\/([^/]+)\/values/, ({ m }) => switches.layers[decodeURIComponent(m[1])] ?? {}],
  [/product-experimentation-platform\/v1\/projects\/\d+\/values/, ({ q }) => ({ layers: Object.fromEntries(Object.keys(JSON.parse(q.body).layers ?? {}).filter((k) => switches.layers[k]).map((k) => [k, switches.layers[k]])), projectId: 1, version: 1 })],
  [/\/guac-v2\/v1\/bundles\/([\w-]+)/, ({ m }) => switches.bundles[m[1]] ?? {}],
  [/^(https:\/\/[^?]+)/, ({ m }) => switches.plain[m[1]]],
  // the account page
  [/www\.roblox\.com\/my\/settings\/json/, () => ({ ChangeUsernameEnabled: true, IsAdmin: false, UserId: ME.id, Name: ME.name, DisplayName: ME.display, IsEmailOnFile: true, IsEmailVerified: true, IsPhoneFeatureEnabled: true, RobuxRemainingForUsernameChange: 0, PreviousUserNames: "", UseSuperSafePrivacyMode: false, IsAppChatSettingEnabled: true, IsGameChatSettingEnabled: true, IsParentalSpendControlsEnabled: true, IsSetPasswordNotificationEnabled: false, UserEmail: "m****@example.com", UserEmailMasked: true, UserEmailVerified: true, CanHideInventory: true, CanTrade: true, IsUpdateEmailSectionShown: true, AgeBracket: 0, UserAbove13: true, AccountAgeInDays: 3200, IsPremium: false, IsAccountRestrictionsFeatureEnabled: true, IsUiBootstrapModalV2Enabled: true, IsDateTimeI18nPickerEnabled: true, MyAccountSecurityModel: { IsEmailSet: true, IsEmailVerified: true, IsTwoStepEnabled: true, ShowSignOutFromAllSessions: true, TwoStepVerificationViewModel: { UserId: ME.id, IsEnabled: true, CodeLength: 6 } } })],
  [/user-settings-api\/v1\/user-settings$/, () => Object.fromEntries(Object.entries(switches.plain["https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options"] ?? {}).map(([k, v]) => [k, v.currentValue]))],
  [/user-settings-api\/v1\/user-settings\/metadata/, () => ({ isContactImportFeatureEnabled: false, isDiscoverabilitySettingsEnabled: true, displayUpdateFriendsAboutMyActivitySetting: true, displayAdsSettings: true, displaySpendLimitSettings: false, isShowRobloxTranslationsEnabled: true })],
  [/user-settings-api\/v1\/account-insights\/age-group/, () => ({ ageGroupTranslationKey: "Label.AgeGroup18To20", isChecked: true, ageVerificationDeadline: null, isPendingWithUnknownDeadline: false })],
  [/auth\.roblox\.com\/v1\/metadata/, () => ({ isUpdateUsernameEnabled: true, ftuxAvatarAssetMap: null, IsPasswordRequiredForUsernameChange: false, IsPasskeyFeatureEnabled: true })],
  [/auth\.roblox\.com\/v1\/username\/change\/price/, () => ({ priceInRobux: 1000, basePriceInRobux: 1000, isFreeUsernameChange: false })],
  [/test-pilot-api\/v1\/beta-programs/, () => ({ betaPrograms: [] })],
  [/test-pilot-api\/v1\/opt-in/, () => ({ optIn: null })],
  [/get-linked-parents/, () => ({ parents: [], canAddParent: false, eligibleAddParentUpsellVariant: null, eligibleParentTypesToAdd: [] })],
  [/parental-controls\/consents/, () => ({ consents: [], nextCursor: null })],
  [/undo-age-verification-eligibility/, () => false],
  [/age-verification\/verified-age/, () => ({ isVerified: false, verifiedAge: 0, isSeventeenPlus: false })],
  [/graphql\/AccountSettingsQuery/, () => ({ data: { userById: { settings: { notifications: { promotionalOffers: { channels: [] } } }, id: String(ME.id) } } })],
  [/users\.roblox\.com\/v1\/gender/, () => ({ gender: 1 })],
  [/users\.roblox\.com\/v1\/birthdate/, () => ({ birthMonth: 4, birthDay: 2, birthYear: 2004 })],
  [/accountinformation\.roblox\.com\/v1\/phone/, () => ({ countryCode: null, prefix: null, phone: null, isVerified: false, verificationCodeLength: 6, canBypassPasswordForPhoneUpdate: true })],
  [/accountinformation\.roblox\.com\/v1\/promotion-channels/, () => ({ promotionChannelsVisibilityPrivacy: "NoOne", facebook: null, twitter: null, youtube: null, twitch: null })],
  [/accountsettings\.roblox\.com\/v1\/emails/, () => ({ verifiedEmail: "m****@example.com", pendingEmail: null })],
  [/account\/settings\/account-country/, () => ({ value: { countryName: "Canada", subdivisionIso: null, localizedSubdivision: null, localizedName: "Canada", countryId: 38 } })],
  [/metrics|beacon-api|experience-signals|report-event|perf|px-cdn|px-cloud|pxchk|sentry|ecsv2|worker-resources|rotating-client-service|user-heartbeats|lms\.roblox|assetgame.*diagnostic/, () => ({})],
  // people
  [/users\.roblox\.com\/v1\/users\/authenticated/, () => ({ id: ME.id, name: ME.name, displayName: ME.display })],
  [/users\.roblox\.com\/v1\/users\/(\d+)$/, ({ m }) => { const p = person(m[1]); return p && { id: p.id, name: p.name, displayName: p.display, description: p.about ?? "", created: p.created, isBanned: false, externalAppDisplayName: null, hasVerifiedBadge: false }; }],
  [/users\.roblox\.com\/v1\/users$/, ({ q }) => { const got = details(JSON.parse(q.body).userIds); return got.length ? { data: got.map((p) => ({ hasVerifiedBadge: false, id: p.id, name: p.name, displayName: p.display })) } : undefined; }],
  [/user-profile-api\/v1\/user\/profiles\/get-profiles/, ({ q }) => { const got = details(JSON.parse(q.body).userIds); return got.length ? { profileDetails: got.map(profile), errors: [] } : undefined; }],
  [/presence\.roblox\.com\/v1\/presence\/users/, ({ q }) => ({ userPresences: details(JSON.parse(q.body).userIds).map(presence) })],
  [/avatar\.roblox\.com\/v\d\/(?:avatar\/)?users\/(\d+)\/avatar$/, ({ m, d }) => person(m[1]) && worn(person(m[1]), d)],
  [/avatar\.roblox\.com\/v\d\/(?:avatar\/)?avatar$/, ({ d }) => worn(ME, d)],
  [/thumbnails\.roblox\.com\/v1\/users\/avatar-3d\?userId=(\d+)/, ({ m, d }) => person(m[1]) && model(person(m[1]), d)],
  // builds a picture or model of any avatar: the person whose clothes are in it, Milo for the rest
  [/avatar\.roblox\.com\/v1\/avatar\/render/, async ({ q, d }) => {
    const b = JSON.parse(q.body), ids = new Set((b.avatarDefinition?.assets ?? []).map((a) => a.id)), who = (await Promise.all(EVERYBODY.map(async (p) => (await wearing(p, d)).assets.some((a) => ids.has(a.id)) && p))).find(Boolean) || ME;
    return b.thumbnailConfig?.thumbnailType === "3d" ? model(who, d) : { targetId: 0, state: "Completed", imageUrl: at(`${who.look}-body`), version: "TN3" };
  }],
  [/friends\.roblox\.com\/v1\/users\/(\d+)\/friends\/count/, () => ({ count: FRIENDS.length })],
  [/friends\.roblox\.com\/v1\/users\/\d+\/friends\/online/, () => ({ data: FRIENDS.filter((p) => presence(p).userPresenceType).map((p) => { const x = presence(p); return { userPresence: { UserPresenceType: ["Offline", "Online", "InGame", "InStudio"][x.userPresenceType], UserLocationType: "Page", lastLocation: x.lastLocation, placeId: x.placeId, rootPlaceId: x.rootPlaceId, gameInstanceId: x.gameId, universeId: x.universeId, lastOnline: hours(0) }, sortScore: 0.5, id: p.id }; }) })],
  [/friends\.roblox\.com\/v1\/users\/\d+\/friends\/find/, () => ({ PreviousCursor: null, PageItems: FRIENDS.map((p) => ({ id: p.id })), NextCursor: null, HasMore: null })],
  [/friends\.roblox\.com\/v1\/users\/\d+\/friends(\?|$)/, () => ({ data: FRIENDS.map((p) => ({ id: p.id, name: p.name, displayName: p.display })) })],
  [/friends\.roblox\.com\/v1\/users\/\d+\/(followers|followings)\/count/, ({ m }) => ({ count: m[1] === "followers" ? 128 : 41 })],
  [/friends\.roblox\.com\/v1\/(user\/friend-requests|my\/new-friend-requests)\/count/, () => ({ count: 3 })],
  [/privatemessages\.roblox\.com\/v1\/messages\/unread\/count/, () => ({ count: 2 })],
  [/trades\.roblox\.com\/v1\/trades\/inbound\/count/, () => ({ count: 1 })],
  [/notifications\.roblox\.com\/v2\/stream-notifications\/unread-count/, () => ({ unreadNotifications: 4, statusMessage: null })],
  // money
  [/economy\.roblox\.com\/v1\/users\/\d+\/currency/, () => ({ robux: 12_480 })],
  [/credit-balance\/v1\/get-credit-balance-for-navigation/, () => ({ creditDisplayConfig: "NoDisplay", creditBalance: null, currencyCode: "USD" })],
  [/robuxbadge\/v1\/robuxbadge/, () => ({ is_virtual_item_available: false, active_virtual_item_start_time_seconds_utc: 0 })],
  // chat
  [/platform-chat-api\/v1\/get-user-conversations/, () => ({ conversations: chats(), next_cursor: "" })],
  [/platform-chat-api\/v1\/get-conversation-metadata/, () => ({ global_unread_message_count: 2 })],
  [/platform-chat-api\/v1\/get-chat-moderation-statuses/, () => ({ user_moderation_statuses: {} })],
  // small things that must not get in the way
  [/upsellCard\/type/, () => ({ upsellCardVersion: "V1", upsellCardType: null, localizedTitleTextOverride: null, localizedBodyTextOverride: null, upsellCardV2Config: null })],
  [/account-security-service\/v1\/prompt-assignments/, () => []],
  [/usermoderation\.roblox\.com\/v1\/reminder/, () => ({ shouldSurfaceReminder: false })],
  [/modals-api\/v1\/prompts/, () => ({ prompts: [] })],
  // pictures and games
  [/thumbnails\.roblox\.com\/v1\/batch/, ({ q, d }) => pictures(q.body, d)],
  [/thumbnails\.roblox\.com\/v1\/users\/(avatar-headshot|avatar|avatar-bust)\?/, ({ m, q }) => { const got = details((new URL(q.url).searchParams.get("userIds") ?? "").split(",")); return got.length ? { data: got.map((p) => ({ targetId: p.id, state: "Completed", imageUrl: at(`${p.look}-${m[1] === "avatar" ? "body" : "head"}`), version: "TN3" })) } : undefined; }],
  [/games\.roblox\.com\/v1\/games\/multiget-place-details\?/, async ({ q, d }) => {
    const ids = new URL(q.url).searchParams.getAll("placeIds").map(Number), all = await games(d);
    return ids.map((id) => all.find((g) => g.rootPlaceId === id)).filter(Boolean).map((g) => ({ placeId: g.rootPlaceId, name: g.name, description: g.description, sourceName: g.name, sourceDescription: g.description, url: `https://www.roblox.com/games/${g.rootPlaceId}/x`, builder: g.creator.name, builderId: g.creator.id, hasVerifiedBadge: g.creator.hasVerifiedBadge, isPlayable: true, reasonProhibited: "None", universeId: g.id, universeRootPlaceId: g.rootPlaceId, price: 0, imageToken: `T_${g.rootPlaceId}_clip` }));
  }],
  [/realtime-replay-api\/v1\/config/, () => ({})],
  [/user-agreements\/v1\/agreements-resolution/, () => []],
  [/search-landing-page-api/, () => ({ sorts: [], nextSortsPageToken: "", globalLayoutData: {} })],
  [/discovery-api\/omni-recommendation$/, ({ d }) => omni(d)],
];
/** Open to everybody: asked from Roblox without an account, once. */
const PUBLIC = /^https:\/\/(games\.roblox\.com\/v1\/games(\?|\/votes|\/icons|\/multiget-place|\/\d+\/(servers\/Public|social-links|media))|games\.roblox\.com\/v2\/|thumbnails\.roblox\.com\/v1\/|badges\.roblox\.com\/v1\/(badges|universes)|catalog\.roblox\.com\/v[12]\/|economy\.roblox\.com\/v[12]\/assets\/|groups\.roblox\.com\/v[12]\/groups|develop\.roblox\.com\/v1\/universes|apis\.roblox\.com\/(universes|explore-api|game-passes|virtual-events)\/|users\.roblox\.com\/v1\/users|avatar\.roblox\.com\/v1\/avatar-rules|economy\.roblox\.com\/v1\/resale|itemconfiguration\.roblox\.com\/v1\/metadata)/;

export async function answer({ url, method, body, download }) {
  for (const [re, give] of ANSWERS) {
    const m = re.exec(url), a = m && await give({ m, q: { url, method, body }, d: download });
    if (a !== undefined && a !== null) return a;
  }
  if (PUBLIC.test(url) && !EVERYBODY.some((p) => url.includes(String(p.id)))) { const r = await download(url, method === "POST" ? body ?? "" : undefined); if (r.status === 200) return JSON.parse(r.body); }
  return undefined;
}

/** The kept page for an address. */
export function pageOf({ hostname, pathname: p }) {
  if (hostname !== "www.roblox.com") return null;
  return /^\/home/.test(p) ? "home" : /^\/users\/friends/.test(p) ? "friends" : /^\/users\/\d+\/profile/.test(p) ? "profile" : /^\/games\/\d+/.test(p) ? "game" : /^\/charts/.test(p) ? "charts" : /^\/my\/avatar/.test(p) ? "avatar"
    : /^\/(catalog|bundles)\/1365767/.test(p) ? "limited" : /^\/(catalog|bundles)\/\d+/.test(p) ? "item" : /^\/catalog/.test(p) ? "catalog" : /^\/trades/.test(p) ? "trades" : /^\/transactions/.test(p) ? "transactions" : /^\/communities\/\d+/.test(p) ? "community"
      : /^\/my\/account/.test(p) ? "account" : /^\/users\/\d+\/inventory/.test(p) ? "inventory" : /^\/users\/\d+\/favorites/.test(p) ? "favorites" : /^\/my\/messages/.test(p) ? "messages" : /^\/search\/users/.test(p) ? "search" : /^\/users\/\d+\/friends/.test(p) ? "theirfriends" : /^\/notifications/.test(p) ? "notifs" : null;
}
