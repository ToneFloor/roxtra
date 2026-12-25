// Clips for communities, the chat, accounts, status and Streamer mode. What a scene can do: ../studio.mjs.
import fs from "node:fs";
import path from "node:path";
import { answer } from "../answers.mjs";
import { FRIENDS, HOME, ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";

// ── communities: real public ones by name and picture, and two made-up ones that belong to Milo ──
const PETS = 3959677, SKYLINE = 900000301, PAPER = 900000302;
const MINE = [ // id, name, members, Milo's role, rank
  [3049798, "LSPLASH", 24_295_871, "Fan", 1], [295182, "Uplift Games", 15_046_339, "Member", 1], [SKYLINE, "Skyline Studio", 48_210, "Owner", 255], [3059674, "Badimo", 3_533_053, "Member", 1],
  [4372130, "Gamer Robot Inc", 19_944_964, "Member", 1], [PAPER, "Paper Boat Games", 1_204, "Owner", 255], [3959677, "BIG Games Pets", 29_156_896, "Pet Collector", 5], [7, "Roblox", 13_582_875, "Member", 1],
];
const PICTURE = { [SKYLINE]: 1285307, [PAPER]: 1028606 }; // an item of the catalog stands in for the made-up ones
const FACE = "https://tr.rbxcdn.com/clips/327-head.png";
const user = (p) => ({ hasVerifiedBadge: false, userId: p.id, username: p.name, displayName: p.display });
const group = ([id, name, memberCount, , rank]) => ({ id, name, description: "", owner: user(rank === 255 ? ME : OTHERS[0]), shout: null, memberCount, isBuildersClubOnly: false, publicEntryAllowed: true, hasVerifiedBadge: rank !== 255, hasSocialModules: true });
/** Pictures of the made-up communities and accounts; everything else as in answers.mjs. */
const ours = (id) => PICTURE[id] || bot(Number(id));
const thumbs = async (q) => {
  const list = q.url.includes("/v1/batch") ? JSON.parse(q.body) : null, key = /(groupIds|userIds)=([^&]*)/.exec(q.url), ids = list ? list.map((x) => x.targetId) : (key?.[2] ?? "").split(",");
  if (!ids.some(ours)) return undefined;
  const items = JSON.parse((await download(`https://thumbnails.roblox.com/v1/assets?assetIds=${Object.values(PICTURE)}&size=150x150&format=Png`)).body).data;
  const pic = (id) => ({ targetId: Number(id), state: "Completed", imageUrl: PICTURE[id] ? items.find((x) => x.targetId === PICTURE[id]).imageUrl : FACE, version: "TN3" });
  const rest = ids.filter((x) => !ours(x)), others = !rest.length ? [] : (await answer({ ...q, download, ...(list ? { body: JSON.stringify(list.filter((x) => !ours(x.targetId))) } : { url: q.url.replace(key[0], `${key[1]}=${rest}`) }) }))?.data ?? [];
  return { data: [...others, ...(list ? list.filter((x) => ours(x.targetId)).map((x) => ({ requestId: x.requestId, errorCode: 0, errorMessage: "", ...pic(x.targetId) })) : ids.filter(ours).map(pic))] };
};
const G = "https://groups.roblox.com/v1", no = (names) => Object.fromEntries(names.split(" ").map((k) => [k, false]));
const membership = (id, owner) => {
  const all = (names) => Object.fromEntries(names.split(" ").map((k) => [k, owner]));
  return { groupId: id, isPrimary: false, isPendingJoin: false, userRole: { user: user(ME), role: owner ? { id: 94, name: "Owner", rank: 255, color: 0 } : { id: 91, name: "Member", rank: 1, color: 0 } }, permissions: {
    groupPostsPermissions: { viewStatus: true, postToStatus: owner }, groupForumsPermissions: no("manageCategories createPosts removePosts lockPosts pinPosts createComments removeComments createBugReports"), groupContentModerationPermissions: no("manageKeywordBlockList viewKeywordBlockList"),
    groupMembershipPermissions: all("changeRank inviteMembers removeMembers banMembers"), groupManagementPermissions: all("manageRelationships manageClan viewAuditLogs bypassSlowmode viewCommunityAnalytics"),
    groupEconomyPermissions: all("spendGroupFunds advertiseGroup createItems manageItems addGroupPlaces manageGroupGames viewGroupPayouts viewAnalytics"), groupOpenCloudPermissions: no("useCloudAuthentication administerCloudAuthentication") },
  channelPermissions: [], areGroupGamesVisible: true, areGroupFundsVisible: owner, areEnemiesAllowed: false, canConfigure: owner, canViewMemberList: true, isOwner: owner };
};
/** What the page of a community shows: the real one's public answer with a made-up owner, or Skyline's. */
const profile = async ({ url, body }) => {
  const id = JSON.parse(body).profileId, own = id === SKYLINE, r = JSON.parse((await download(url, own ? body.replace(SKYLINE, PETS) : body)).body), c = r.components, head = c.CommunityProfileHeader;
  if (c.Actions) c.Actions.buttons = own ? null : [{ type: "JoinCommunity" }];
  if (head) Object.assign(head, { ownerUserId: OTHERS[0].id, ownerName: OTHERS[0].name, ownerIsVerified: false }, own && { name: "Skyline Studio", isVerified: false, ownerUserId: ME.id, ownerName: ME.name, counts: { membersCount: 48_210 } });
  if (own && c.About) Object.assign(c.About, { name: "Skyline Studio", description: "We build cities in the sky. New update every month!" });
  return r;
};
// Milo's own community: its roles, members and Robux
const ROLES = [[91, "Member", 1, 48_179], [92, "Builder", 50, 24], [93, "Moderator", 200, 6], [94, "Owner", 255, 1]].map(([id, name, rank, memberCount]) => ({ id, name, rank, memberCount, color: 0 }));
const member = (p, role) => ({ user: user(p), role: ROLES[role] });
const MEMBERS = [member(OTHERS[1], 0), member(FRIENDS[4], 0), member(FRIENDS[8], 0), member(OTHERS[2], 0), member(FRIENDS[0], 2), member(FRIENDS[1], 1), member(FRIENDS[5], 0), member(FRIENDS[7], 1), member(ME, 3)];
// "Check members": six made-up accounts that share a name and a look, between the normal ones
const bot = (id) => id > 90_000_000_500 && id < 90_000_000_530;
const BOTS = Array.from({ length: 6 }, (_, i) => member({ id: 90_000_000_501 + i, name: `freeloot_${4107 + i * 37}`, display: "FreeLoot" }, 0));
const SALES = Array.from({ length: 90 }, (_, i) => ({ id: i + 1, transactionType: "Sale", created: new Date(Date.now() - i * 7.6 * 3_600_000).toISOString(), isPending: i < 4, agent: { ...OTHERS[i % 3], type: "User" }, details: [{ id: 501, name: "Sky Pass", type: "GamePass" }, { id: 502, name: "1,000 Coins", type: "DeveloperProduct" }, { id: 503, name: "Cloud Cape", type: "Asset" }][i % 3], currency: { amount: [280, 70, 105][i % 3] + ((i * 37) % 90), type: "Robux" } }));
const COMMUNITY = {
  "https://thumbnails.roblox.com/v1/batch*": thumbs, "https://thumbnails.roblox.com/v1/groups/icons*": thumbs, "https://thumbnails.roblox.com/v1/users/avatar-headshot*": thumbs,
  [`${G}/users/*/groups/roles*`]: { data: MINE.map((m) => ({ group: group(m), role: { id: m[0] * 10, name: m[3], rank: m[4], color: 0 } })) },
  [`${G}/groups/policies`]: ({ body }) => ({ groups: JSON.parse(body).groupIds.map((groupId) => ({ canViewGroup: true, groupId })) }),
  [`${G}/groups/*/payouts`]: { data: [] }, [`${G}/groups/*/forums`]: { previousPageCursor: null, nextPageCursor: null, data: [] }, [`${G}/groups/*/emotes`]: { emoteSets: [] },
  [`${G}/groups/${PETS}/membership*`]: membership(PETS, false), [`${G}/groups/${SKYLINE}/membership*`]: membership(SKYLINE, true),
  [`${G}/groups/${SKYLINE}`]: { ...group(MINE[2]), description: "We build cities in the sky. New update every month!" }, [`${G}/groups/${SKYLINE}/roles`]: { groupId: SKYLINE, roles: ROLES }, [`${G}/groups/*/settings`]: { areGroupFundsVisible: false },
  [`${G}/groups/*/roles/*/permissions`]: { permissions: membership(SKYLINE, true).permissions }, [`${G}/groups/*/users?*`]: { previousPageCursor: null, nextPageCursor: null, data: [...MEMBERS, ...BOTS] },
  [`${G}/user/groups/pending`]: { data: [] }, "https://economy.roblox.com/v1/groups/*/currency": ({ url }) => ({ robux: url.includes(`/${SKYLINE}/`) ? 86_250 : 3_140 }),
  [`${G}/groups/*/realtime/token`]: {}, [`${G}/featured-content/event*`]: {}, [`${G}/groups/${SKYLINE}/product-features`]: async ({ url }) => JSON.parse((await download(url.replace(SKYLINE, PETS))).body),
  "https://groups.roblox.com/v2/groups?*": async ({ url }) => (url.includes(SKYLINE) ? { data: [{ id: SKYLINE, name: "Skyline Studio", description: "", owner: { id: ME.id, type: "User" }, created: "2021-05-08T12:00:00Z", hasVerifiedBadge: false }] } : undefined),
  "https://games.roblox.com/v2/groups/900000301/gamesV2*": { previousPageCursor: null, nextPageCursor: null, data: [] },
  // the real announcement, written by a made-up person
  "https://groups.roblox.com/*announcements*": async ({ url }) => { const r = JSON.parse((await download(url)).body); for (const a of r.data ?? []) Object.assign(a, { createdBy: OTHERS[0].id, creatorInfo: { displayName: OTHERS[0].display, groupRoleName: "Developer", hasVerifiedBadge: false } }); return r; },
  "https://economy.roblox.com/v1/groups/*/revenue/summary/*": { itemSaleRobux: 41_300, pendingRobux: 6_420, groupPayoutRobux: -5_000 }, "https://economy.roblox.com/v1/developer-exchange/info": { conversionPercent: 0.0038 },
  "https://apis.roblox.com/transaction-records/v1/groups/*": ({ url }) => ({ previousPageCursor: null, nextPageCursor: null, data: url.includes("transactionType=Sale&") || url.endsWith("transactionType=Sale") ? SALES : [] }),
  "https://apis.roblox.com/community-links/v1/groups/*": {},
  "https://apis.roblox.com/profile-platform-api/v1/profiles/get": profile,
};
const COMMUNITY_PAGE = `/communities/${PETS}/BIG-Games-Pets`, side = ".groups-list-sidebar";

// ── Settings, "Account info": made up. The fields a page asks and we do not show get the shape Roblox sends ──
const none = { consents: [], nextCursor: null };
const ACCOUNT = {
  "https://www.roblox.com/my/settings/json": { ChangeUsernameEnabled: true, IsAdmin: false, UserId: ME.id, Name: ME.name, DisplayName: ME.display, IsEmailOnFile: true, IsEmailVerified: true, IsPhoneFeatureEnabled: true, RobuxRemainingForUsernameChange: 0, PreviousUserNames: "", UseSuperSafePrivacyMode: false, IsAppChatSettingEnabled: true, IsGameChatSettingEnabled: true, IsParentalSpendControlsEnabled: true, IsSetPasswordNotificationEnabled: false, ChangePasswordRequiresTwoStepVerification: false, ChangeEmailRequiresTwoStepVerification: false, UserEmail: "m*********@example.com", UserEmailMasked: true, UserEmailVerified: true, CanHideInventory: true, CanTrade: true, MissingParentEmail: false, IsUpdateEmailSectionShown: true, IsUnder13UpdateEmailMessageSectionShown: false, IsUserConnectedToFacebook: false, IsTwoStepToggleEnabled: false, AgeBracket: 0, UserAbove13: true, ClientIpAddress: "", AccountAgeInDays: 3400, IsPremium: true, HasRobloxSubscription: true, IsBcRenewalMembership: false, PremiumFeatureId: null, HasCurrencyOperationError: false, CurrencyOperationErrorMessage: null, Tab: null, ChangePassword: false, IsAccountPinEnabled: false, IsAccountRestrictionsFeatureEnabled: true, IsAccountSettingsSocialNetworksV2Enabled: false, IsUiBootstrapModalV2Enabled: true, IsDateTimeI18nPickerEnabled: true, InApp: false },
  "https://apis.roblox.com/player-hydration-service/v1/players/signed": { playerInfo: { isOriginalUser: true, originalAccountCreationTimestampMs: String(Date.parse(ME.created)) } },
  "https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type*": { isActionAllowed: true, metadataPermissions: { EmissiveResult: false } },
  "https://accountsettings.roblox.com/v1/themes/User/*": ({ method }) => (method === "PATCH" ? {} : { themeType: "Dark" }),
  "https://apis.roblox.com/user-settings-api/v2/user-settings/settings-and-options-subset": { accountTheme: { currentValue: "Dark", options: ["Dark", "Light"].map((optionValue) => ({ option: { optionValue }, requiredActions: [] })) } },
  "https://apis.roblox.com/user-settings-api/v1/user-settings/metadata": { isContactImportFeatureEnabled: false, isDiscoverabilitySettingsEnabled: true, showDiscoverabilityUpsells: false, displayUpdateFriendsAboutMyActivitySetting: true, displayAdsSettings: true, displaySpendLimitSettings: false, isShowRobloxTranslationsEnabled: true },
  "https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options": {},
  "https://apis.roblox.com/user-settings-api/v1/user-settings": { themeType: "Dark", phoneNumberDiscoverability: "NoOne", whoCanSeeMyInventory: "AllUsers", whoCanTradeWithMe: "All", whoCanJoinMeInExperiences: "Friends", accountTheme: "Dark" },
  "https://apis.roblox.com/user-settings-api/v1/account-insights/age-group": { ageGroupTranslationKey: "Label.AgeGroup18To20", isChecked: true, ageVerificationDeadline: null, isPendingWithUnknownDeadline: false, estimatedAgeGroupTranslationKey: "Label.AgeGroup18To20", estimatedAge: 19 },
  "https://apis.roblox.com/age-verification-service/v1/age-verification/undo-age-verification-eligibility": false,
  "https://apis.roblox.com/age-verification-service/v1/age-verification/verified-age": { isVerified: false, verifiedAge: 0, isSeventeenPlus: false },
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-linked-parents": { parents: [], canAddParent: false, eligibleAddParentUpsellVariant: null, eligibleParentTypesToAdd: [] },
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/consents*": none,
  "https://auth.roblox.com/v1/metadata": { isUpdateUsernameEnabled: true, ftuxAvatarAssetMap: null, IsEmailUpsellAtLogoutEnabled: false, IsPasskeyFeatureEnabled: true, IsPasswordRequiredForUsernameChange: false },
  "https://auth.roblox.com/v1/username/change/price": { priceInRobux: 1000, basePriceInRobux: 1000, isFreeUsernameChange: false },
  "https://auth.roblox.com/v1/passkey/ListCredentials": { credentials: [] },
  "https://apis.roblox.com/test-pilot-api/v1/*": { betaPrograms: [] },
  "https://apis.roblox.com/access-management/v1/upsell-feature-access*": { featureName: "IsAboveAgeOfMajority", access: "Granted", recourse: null, recourses: null, v2Recourses: null, shouldPrompt: false },
  "https://apis.roblox.com/account-management-api/graphql/*": { data: { userById: { settings: { notifications: { promotionalOffers: { channels: [{ channel: { value: "EMAIL" }, preference: { selectedOption: { __typename: "BooleanSelection", value: "false", enabled: false } } }] } } }, id: String(ME.id) } } },
  "https://users.roblox.com/v1/gender": { gender: 1 }, "https://users.roblox.com/v1/birthdate": { birthMonth: 4, birthDay: 17, birthYear: 2007 },
  "https://accountinformation.roblox.com/v1/phone": { countryCode: "US", prefix: "1", phone: "*******0142", isVerified: true, verificationCodeLength: 6, canBypassPasswordForPhoneUpdate: true },
  "https://accountsettings.roblox.com/v1/emails": { verifiedEmail: "m*********@example.com", pendingEmail: null },
  "https://accountsettings.roblox.com/v1/account/settings/account-country": { value: { countryName: "United States", subdivisionIso: null, localizedSubdivision: null, localizedName: "United States", countryId: 1 } },
  "https://accountinformation.roblox.com/v1/promotion-channels": { promotionChannelsVisibilityPrivacy: "NoOne", facebook: null, twitter: null, youtube: null, twitch: null },
};

const OURS = `/communities/${SKYLINE}/Skyline-Studio`, onlyCommunity = { "groups.createdDate": false, "groups.placeVisits": false, "groups.fundsPill": false, "groups.hiddenGames": false, "groups.memberCheck": false, "groups.layout": false, "groups.listTools": false, "groups.folders": false };
/** The community page is there with its pictures, and Roblox's "Members list moved" is closed. */
const ready = async (s) => {
  await s.page.locator(".group-profile-header-info").waitFor({ timeout: 15_000 });
  await s.page.getByText("Members list moved").locator("xpath=following::button[1]").click({ timeout: 6000 }).catch(() => {});
  await s.page.mouse.move(1000, 700);
  for (const w of [".group-profile-header-info", ".groups-list-sidebar", ".group-cover-photo-fullwidth"]) await pictures(s, w);
  await s.wait(1500);
};
const list = (n) => ({ ...COMMUNITY, [`${G}/users/*/groups/roles*`]: { data: COMMUNITY[`${G}/users/*/groups/roles*`].data.slice(0, n) } });
const offOn = async (s) => { await s.wait(1100); await s.on(); await s.wait(1700); };
const pictures = (s, where) => s.page.waitForFunction((w) => { const l = [...document.querySelectorAll(`${w} img`)]; return l.length > 0 && l.every((i) => i.complete && i.naturalWidth); }, where).catch(() => {});
/** A page nobody kept, drawn in the open tab. */
const other = async (s, address, html, css = "") => {
  await s.page.route((u) => u.href === address, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await s.page.goto(address, { waitUntil: "load" });
  if (css) await s.page.addStyleTag({ content: css });
};
/** Milo's Configure page: Roblox's own was never kept, so the frame of the kept page stands empty and only ROXTRA's part of it is filmed. */
const configure = async (s) => {
  const html = fs.readFileSync(path.join(HOME, "pages", "community.html"), "utf8");
  await other(s, `https://www.roblox.com/communities/configure?id=${SKYLINE}`, html, "#content>:not(#rx-gc){display:none!important}#rx-gc{margin-top:0!important}");
};
/** A made-up login, so that ROXTRA sees somebody signed in. It is none: Roblox knows nobody by it. */
const FAKE = "made-up-for-a-film-".repeat(5), signedIn = (s) => s.ctx.addCookies([{ name: ".ROBLOSECURITY", value: FAKE, domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]);
/** Milo, Juno and Kai in ROXTRA's vault, unlocked. The format is src/features/accounts/vault. */
const vault = (s) => s.worker.evaluate(async ([people, login]) => {
  const b64 = (b) => btoa(String.fromCharCode(...b)), text = (t) => new TextEncoder().encode(t), raw = crypto.getRandomValues(new Uint8Array(32)), key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const seal = async (t, about) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: text(about) }, key, text(t)))) }; };
  const accounts = await Promise.all(people.map(async (p, i) => ({ id: `madeup${i}`, userId: p.id, name: p.name, displayName: p.display, avatar: `https://tr.rbxcdn.com/clips/${p.look}-head.png`, label: p.label, color: p.color, added: Date.now(), enc: await seal(i ? `${login}${i}` : login, `madeup${i}`) })));
  await chrome.storage.local.set({ "rx.accounts": { v: 1, accounts, lock: { salt: b64(crypto.getRandomValues(new Uint8Array(16))), iter: 600000, check: await seal("roxtra-accounts-lock-v1", "lock") } } });
  await chrome.storage.session.set({ "rx.accounts.key": b64(raw) });
}, [[{ ...ME, label: "Main", color: "#6f9fd8" }, { ...FRIENDS[0], label: "Building", color: "#5aa75a" }, { ...FRIENDS[8], label: "Trading", color: "#e2a13c" }], FAKE]);
const event = (i, ago, g) => ({ t: Date.now() - ago * 60_000, id: FRIENDS[i].id, n: FRIENDS[i].display, u: FRIENDS[i].name, k: g ? "game" : "online", g: g ?? "", rp: { Jailbreak: 606849621, DOORS: 6516141723, "Tower of Hell": 1962086868 }[g] ?? 0 });
const chat = async (s) => { await s.page.locator("#chat-container,.react-chat-root").getByText("Chat", { exact: true }).first().click(); await s.wait(1500); };
let read = false; // "Mark all as read" was pressed
const CHAT = {
  "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations*": async (q) => { const r = await answer({ ...q, download }); return { ...r, conversations: r.conversations.map((c, i) => ({ ...c, unread_message_count: read ? 0 : [3, 1, 2, 0][i] })) }; },
  "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata": () => ({ global_unread_message_count: read ? 0 : 3 }),
  "https://apis.roblox.com/platform-chat-api/v1/mark-conversations": () => { read = true; return { results: [] }; },
};
const custom = { "streamer.preset": "custom", ...Object.fromEntries("robux ownName friends chat groups amounts trades servers personal roxtra".split(" ").map((k) => [`streamer.p.${k}`, false])) };
const mine = (key) => `${key}@${ME.id}`, extension = (s, file) => s.page.goto(`${s.worker.url().split("/").slice(0, 3).join("/")}/options/${file}`);
const corner = { x: 1040, y: 440, width: 400, height: 460 }, inbox = { x: 664, y: 330, width: 560, height: 350 }; // where the chat lies, and its list of people

export default {
  "groups.createdDate": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 616, y: 130, width: 560, height: 350 }, wide: 560, settings: { ...onlyCommunity }, play: offOn },
  "groups.placeVisits": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 616, y: 130, width: 560, height: 350 }, wide: 560, settings: { ...onlyCommunity }, play: offOn },
  "groups.fundsPill": { page: OURS, answers: COMMUNITY, before: ready, see: { x: 616, y: 130, width: 560, height: 350 }, wide: 560, settings: { ...onlyCommunity }, play: offOn },
  "groups.hiddenGames": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, crf: 42, see: { x: 290, y: 60, width: 860, height: 560 }, wide: 900, settings: { ...onlyCommunity, "groups.hiddenGames": true }, off: false,
    async play(s) { await s.wait(500); await s.click(".rx-gx-hidden", 700); await s.wait(3000); } },
  "groups.memberCheck": { page: OURS, answers: COMMUNITY, before: ready, css: ".group-details .tab-content{visibility:hidden}", crf: 42, see: { x: 290, y: 130, width: 860, height: 640 }, wide: 1000, settings: { ...onlyCommunity, "groups.memberCheck": true }, off: false,
    async play(s) { await s.wait(400); await s.click(s.page.getByText("Check members").first(), 600); await s.wait(700); await s.click(s.page.getByRole("button", { name: "Scan" }), 600); await s.wait(2500); } },
  "groups.layout": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 600, y: 90, width: 824, height: 515 }, wide: 824, settings: { ...onlyCommunity, "groups.layout": true }, off: false,
    async play(s) { await s.wait(300); await s.click(s.page.locator("#rx-cl-btn").getByRole("button"), 600); await s.wait(600); const pop = s.page.locator("#rx-cl-lay");
      for (const name of ["Show Cover photo", "Show Stats and tools"]) { await s.click(pop.getByRole("switch", { name }), 500); await s.wait(600); } } },
  "groups.listTools": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 290, y: 40, width: 326, height: 400 }, wide: 640, at: [0, 0], settings: { ...onlyCommunity }, off: true,
    async play(s) { await s.wait(1000); await s.on(); await s.wait(1000); await s.click(s.page.getByRole("button", { name: "Compact" }), 500); await s.wait(1000); await s.move(s.page.locator(".groups-list-item", { hasText: "Skyline Studio" }).first(), 500); await s.wait(800); } },
  "groups.folders": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 300, y: 90, width: 600, height: 375 }, wide: 640, settings: { ...onlyCommunity },
    store: { [mine("rx.groups.org")]: { v: 1, top: ["games", "mine", 7], folders: [{ id: "mine", name: "My studios", ids: [SKYLINE, PAPER], open: true }, { id: "games", name: "Games I play", ids: [3049798, 295182, 3059674], open: false }] } },
    async play(s) { await s.wait(1000); await s.on(); await s.wait(1100); await s.click(s.page.locator(".rx-gx-folder", { hasText: "Games I play" }).locator("button").first(), 600); await s.wait(1100); } },
  "groups.pendingRequests": { page: COMMUNITY_PAGE, answers: { ...list(4), [`${G}/user/groups/pending`]: { data: [{ id: 3959677, name: "BIG Games Pets" }, { id: 7, name: "Roblox" }] } }, before: ready, see: { x: 290, y: 300, width: 326, height: 400 }, wide: 640, at: [0, 0], settings: { ...onlyCommunity }, play: offOn },
  "groups.bulkLeave": { page: COMMUNITY_PAGE, answers: COMMUNITY, see: { x: 290, y: 60, width: 900, height: 560 }, wide: 900, async before(s) { await ready(s); await s.page.locator("#rx-gx-leave").waitFor({ timeout: 12_000 }); await pictures(s, ".groups-list-sidebar"); await s.wait(1200); }, settings: { ...onlyCommunity, "groups.bulkLeave": true }, off: false,
    async play(s) { await s.wait(300); await s.click("#rx-gx-leave", 600); await s.wait(900); for (const y of [0, 1, 2]) { await s.click({ x: 560, y: 390 + y * 44 }, 350); } await s.wait(600); } },
  "groups.configTools": { page: OURS, answers: COMMUNITY, see: { x: 550, y: 60, width: 870, height: 540 }, wide: 870, off: false, settings: { "groups.configTools": true }, store: { [mine("rx.groups.cfgOpen")]: true },
    async before(s) { await configure(s); await s.page.locator("#rx-gc").getByText("Tess", { exact: true }).waitFor({ timeout: 12_000 }); await pictures(s, "#rx-gc"); await s.wait(1000); },
    async play(s) { const tab = (name) => s.page.locator("#rx-gc").getByRole("tab", { name }); await s.wait(900); await s.click(tab("Roles"), 600); await s.wait(1200); await s.click(tab("Revenue analytics"), 500); await s.wait(2200); } },
  "groups.configBulk": { page: OURS, answers: COMMUNITY, see: { x: 550, y: 60, width: 870, height: 540 }, wide: 870, settings: { "groups.configTools": true, "groups.configBulk": false }, store: { [mine("rx.groups.cfgOpen")]: true },
    async before(s) { await configure(s); await s.page.locator("#rx-gc").waitFor({ timeout: 9000 }); await s.wait(1500); },
    async play(s) { const box = s.page.locator("#rx-gc"); await s.wait(700); await s.on(); await s.wait(900); await s.click(box.getByRole("switch", { name: "Enable bulk actions" }), 500); await s.click(box.getByRole("checkbox", { name: "Select shown" }), 500); await s.wait(900); } },

  "chat.readAll": { page: "/home", answers: CHAT, see: inbox, wide: 560, settings: { "chat.readAll": true }, off: false, async before(s) { read = false; await chat(s); },
    async play(s) { await s.wait(500); await s.click(s.page.getByRole("button", { name: "Mark all as read" }), 700); await s.wait(2300); } },
  "chat.noBadges": { page: "/home", answers: CHAT, see: inbox, wide: 560, settings: { "chat.readAll": false }, async before(s) { read = false; await chat(s); }, play: offOn },
  "ui.hideChat": { page: "/home", answers: CHAT, see: corner, wide: 900, at: [1, 1], settings: { "chat.readAll": false }, async before(s) { read = false; await chat(s); }, play: offOn },

  "notify.friends": { page: "/home", see: { x: 270, y: 0, width: 900, height: 560 }, wide: 900, off: false, settings: { "notify.friends": true },
    store: { "rx.nt.names": Object.fromEntries(FRIENDS.map((p) => [p.id, { n: p.display, u: p.name }])) },
    async before(s) { this.log = [[2, 95, "Jailbreak"], [6, 60, null], [9, 41, "Tower of Hell"], [1, 22, "DOORS"]].map(([i, ago, g]) => event(i, ago, g)); await s.store({ [mine("rx.nt.log")]: this.log }); await extension(s, "activity.html"); await s.wait(1500); },
    async play(s) { await s.wait(900); for (const [i, g] of [[0, "Jailbreak"], [3, "Tower of Hell"]]) { this.log.push(event(i, 0, g)); await s.store({ [mine("rx.nt.log")]: this.log }); await s.wait(1300); } } },
  "notify.items": { page: "/catalog/1365767/Valkyrie-Helm", css: "#chat-container{display:none!important}", answers: { "https://itemconfiguration.roblox.com/v1/items/price-floor?*": { priceFloor: 60 } },
    async before(s) { const w = s.page.getByText("Watch this item", { exact: true }).first(); await s.set({ "notify.items": true }); await w.waitFor({ timeout: 25_000 }); await s.wait(3000); await s.frame(w, { wide: 760, at: [0.12, 0.62] }); },
    async play(s) { await s.wait(1000); await s.on(); await s.wait(900); const w = s.page.getByRole("switch", { name: "Watch this item" }).or(s.page.getByLabel("Watch this item")).first(); await s.click(w, 700); await s.wait(2000); } },
  "notify.quiet": { page: "/home", see: { x: 270, y: 0, width: 900, height: 400 }, wide: 760, settings: { "notify.friends": true }, async before(s) { await extension(s, "activity.html"); await s.wait(1200); }, play: offOn },

  "accounts.enabled": { page: "/home", see: { x: 900, y: 0, width: 540, height: 560 }, wide: 900, off: false, settings: { "accounts.enabled": true }, async before(s) { await signedIn(s); await vault(s); await s.frame({ x: 520, y: 0, width: 920, height: 575 }, { pad: 0 }); },
    async play(s) { await s.click("#navbar-settings button", 600); await s.wait(700); await s.click(s.page.getByText("Switch Accounts").first(), 500); await s.wait(1500); await s.move({ x: 720, y: 430 }, 600); await s.wait(900); } },
  "account.firstAccount": { page: "/my/account", answers: ACCOUNT, see: "#rx-account-info", wide: 760, settings: { "account.trustedCreator": true }, play: offOn },
  "account.trustedCreator": { page: "/my/account", answers: ACCOUNT, see: "#rx-account-info", wide: 760, settings: { "account.firstAccount": true }, play: offOn },
  "account.themeSwitcher": { page: "/my/account", answers: ACCOUNT, see: "#rx-account-info", wide: 860, settings: { "account.firstAccount": false, "account.trustedCreator": false, "account.themeSwitcher": true }, off: false, async before(s) { await signedIn(s); },
    async play(s) { await s.wait(500); await s.click(s.page.getByText("Light", { exact: true }).last(), 600); await s.wait(600); await s.click(s.page.getByRole("button", { name: "Use Light" }), 600); await s.wait(1300); } },
  "ui.loginNotice": { page: "/home", see: "#login-base h1", wide: 640, async before(s) { await other(s, "https://www.roblox.com/login", (await download("https://www.roblox.com/login")).body.toString("utf8")); await s.page.locator("#login-base").waitFor({ timeout: 9000 }); await s.wait(1500); }, play: offOn },

  "presence.offline": { page: "/home", see: { x: 270, y: 150, width: 900, height: 560 }, wide: 900, async before(s) { await signedIn(s); }, offPatch: { "presence.offline": false, "presence.studio": false },
    async play(s) { await s.wait(800); await s.on(); await s.wait(1200); await s.click(s.page.getByRole("button", { name: "Appear offline" }), 600); await s.wait(1900); } },
  "presence.studio": { page: "/home", see: { x: 270, y: 150, width: 900, height: 560 }, wide: 900, async before(s) { await signedIn(s); }, offPatch: { "presence.offline": false, "presence.studio": false },
    async play(s) { await s.wait(800); await s.on(); await s.wait(1200); await s.click(s.page.getByRole("button", { name: "Show In Studio" }), 600); await s.wait(1900); } },

  "streamer.preset": { page: "/home", answers: CHAT, see: { x: 0, y: 0, width: 1420, height: 887 }, wide: 1420, settings: { "streamer.preset": "off" }, offPatch: { "streamer.preset": "off" }, async before(s) { read = false; await chat(s); }, async play(s) { await s.wait(1100); await s.on({ "streamer.preset": "streaming" }); await s.wait(2000); } },
  "streamer.p.robux": { page: "/home", see: { x: 1000, y: 0, width: 440, height: 160 }, wide: 560, at: [1, 0], spot: "#navbar-robux", settings: custom, play: offOn },
  "streamer.p.ownName": { page: "/home", see: { x: 0, y: 0, width: 300, height: 200 }, wide: 560, at: [0, 0], settings: custom, play: offOn },
  "streamer.p.friends": { page: "/home", see: ".friends-carousel-list-container", wide: 760, at: [0, 0.5], settings: custom, play: offOn },
  "streamer.p.chat": { page: "/home", answers: CHAT, see: inbox, wide: 560, settings: custom, async before(s) { read = false; await chat(s); }, play: offOn },
  "streamer.p.groups": { page: COMMUNITY_PAGE, answers: COMMUNITY, before: ready, see: { x: 290, y: 40, width: 760, height: 475 }, wide: 780, settings: custom, play: offOn },
  "streamer.p.personal": { page: "/my/account", answers: ACCOUNT, see: "#settings-container", wide: 860, at: [0, 0], settings: custom, play: offOn },
  "streamer.hotkey": { page: "/home", see: { x: 0, y: 0, width: 900, height: 560 }, wide: 900, off: false, settings: { "streamer.preset": "off", "streamer.hotkey": true },
    async play(s) { await s.wait(700); for (const n of [0, 1]) { await s.label("Alt + Shift + S", true); await s.page.keyboard.press("Alt+Shift+KeyS"); await s.wait(1900 - n * 400); } } },
};
