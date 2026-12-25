// Clips for Robux, Plus and friends. What a scene can do: ../studio.mjs. Everybody, every amount and every sale in here is made up.
import fs from "node:fs";
import path from "node:path";
import { answer } from "../answers.mjs";
import { FRIENDS, HOME, ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";

const DAY = 86_400_000, ago = (days) => new Date(Date.now() - days * DAY).toISOString(), mine = (k) => `${k}@${ME.id}`;
const own = { "https://roblox.com/js/hsts.js*": {}, "https://apis.roblox.com/fiat-paid-access-service/v1/purchase/check-by-user": { hasPurchases: false }, "https://economy.roblox.com/v2/metadata": {} };

// ── money ──
const TX = `https://apis.roblox.com/transaction-records/v1/users/${ME.id}/`;
const BOUGHT = [["Lucky Spin x10", 149, "DeveloperProduct"], ["Private server", 100, "PrivateServer"], ["Second Chance", 60, "DeveloperProduct"], ["Season Pass: Winter", 400, "GamePass"], ["Sparkly Bucket Hat", 85, "Asset"], ["Speed Coil", 125, "DeveloperProduct"], ["Cozy Knit Sweater", 70, "Asset"], ["Baby Dragon Egg", 150, "DeveloperProduct"], ["Retro Headphones", 95, "Asset"], ["Extra Loot Pass", 249, "GamePass"]];
const SOLD = [["Neon Skater Hoodie", 70, "Asset"], ["Tiny Dino Backpack", 112, "Asset"], ["Sunset Varsity Jacket", 49, "Asset"], ["Obby Rush: Speed Pass", 175, "GamePass"], ["Cloud Runner Pants", 35, "Asset"]];
const row = (type, i, at, [name, amount, kind], who) => ({ id: 0, idHash: `${type}${i}`, transactionType: type, created: ago(at), isPending: false, agent: { id: who.id, type: "User", name: who.name }, details: { id: 7_000_000 + i % 97, name, type: kind }, currency: { amount, type: "Robux" } });
// a wave with small bumps: looks like a real month, and is the same in every take
const bump = (i) => (i * 7919) % 11 / 11;
const purchases = Array.from({ length: 58 }, (_, i) => row("Purchase", i, i * 0.52 + bump(i) * 0.4, ((b) => [b[0], -b[1], b[2]])(BOUGHT[(i * 7) % 10]), OTHERS[i % 3]));
const sales = Array.from({ length: 96 }, (_, i) => row("Sale", i, i * 0.3 * (1 + i / 90) + bump(i) * 0.8, SOLD[[0, 1, 0, 2, 3, 0, 4, 1, 2][i % 9]], FRIENDS[i % 12])).map((r, i) => ({ ...r, details: { ...r.details, id: 8_000_000 + SOLD.findIndex((x) => x[0] === r.details.name) } }));
const sum = (list) => list.filter((r) => Date.parse(r.created) > Date.now() - 30 * DAY).reduce((n, r) => n + r.currency.amount, 0);
const totals = { ...Object.fromEntries("affiliateSalesTotal currencyPurchasesTotal tradeSystemEarningsTotal tradeSystemCostsTotal premiumPayoutsTotal groupPremiumPayoutsTotal adSpendTotal developerExchangeTotal individualToGroupTotal csAdjustmentTotal".split(" ").map((k) => [k, 0])), salesTotal: sum(sales), purchasesTotal: sum(purchases), premiumStipendsTotal: 1000, incomingRobuxTransferTotal: 0, outgoingRobuxTransferTotal: -250, groupPayoutsTotal: 600, pendingRobuxTotal: 0, incomingRobuxTotal: sum(sales) + 1600, outgoingRobuxTotal: sum(purchases) - 250 };
const money = { ...own,
  [`${TX}transaction-types`]: { HasPurchase: true, HasSale: true, HasGroupPayout: true, HasPremiumStipend: true, HasTransfer: true },
  [`${TX}transaction-totals*`]: totals,
  [`${TX}transactions?*`]: ({ url }) => ({ data: /=Purchase/.test(url) ? purchases : /=Sale/.test(url) ? sales : [], previousPageCursor: null, nextPageCursor: null }),
  "https://economy.roblox.com/v1/developer-exchange/info": { conversionPercent: 0.0038 },
};

// ── friends ──
const CATS = mine("roxtra.tags.cats"), PINS = mine("roxtra.friends.pins"), TRACK = mine("roxtra.friends.track"), SEEN = mine("rx.nt.lastSeen");
const card = (n) => `li[id="${FRIENDS[n].id}"]`;
const cats = { defs: [{ id: "c1", name: "Obby crew", color: "#3d7fd9" }, { id: "c2", name: "School", color: "#2e9e4f" }, { id: "c3", name: "Trading", color: "#c2410c" }], assign: { [FRIENDS[0].id]: ["c1"], [FRIENDS[1].id]: ["c1", "c3"], [FRIENDS[2].id]: ["best", "c2"], [FRIENDS[4].id]: ["c2"], [FRIENDS[5].id]: ["c3"], [FRIENDS[7].id]: ["best", "c1"] }, titles: { [FRIENDS[0].id]: "Best builder I know", [FRIENDS[1].id]: "From summer camp", [FRIENDS[2].id]: "My cousin", [FRIENDS[3].id]: "Jailbreak partner", [FRIENDS[4].id]: "Sits next to me", [FRIENDS[5].id]: "Owes me a pizza" } };
const people = { ...own,
  "https://friends.roblox.com/v1/my/trusted-friends/*/status": { status: "Friends" },
  "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": ({ body }) => ({ userInsights: JSON.parse(body).userIds.map((id) => ({ targetUser: Number(id), profileInsights: [] })) }),
  "https://games.roblox.com/v1/games/multiget-playability-status*": ({ url }) => new URL(url).searchParams.getAll("universeIds[]").map((id) => ({ playabilityStatus: 1, isPlayable: true, universeId: Number(id) })),
};
const friendsPage = { page: "/users/friends", answers: people }, faces = (s) => s.page.waitForFunction(() => { const l = [...document.querySelectorAll("li.avatar-card img")]; return l.length >= 12 && l.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 25_000 });
const quiet = { "friends.categorize": true, "friends.bulkUnfriend": false, "friends.unfriendNotice": false, "friends.titles": false, "friends.lastSeen": false, "peek.enabled": false };
const kept = { [CATS]: cats, [PINS]: [], [TRACK]: { snapshot: [], gone: [] }, [SEEN]: {} };

const inbox = [[OTHERS[1], 0.1, ["junobuilds", "pixelpea", "theorides"]], [OTHERS[0], 0.6, ["novaplays"]], [OTHERS[2], 2, []], [FRIENDS[11], 5, ["ivyonline", "sagecodes"]], [FRIENDS[10], 12, ["pixelpea"]], [FRIENDS[9], 24, []]];
const requests = { ...people,
  "https://friends.roblox.com/v1/my/friends/requests*": { previousPageCursor: null, nextPageCursor: null, data: inbox.map(([p, days, mutual]) => ({ id: p.id, name: p.name, displayName: p.display, mutualFriendsList: mutual, hasVerifiedBadge: false, friendRequest: { sentAt: ago(days), senderId: p.id, sourceUniverseId: null, originSourceType: 1, contactName: null, senderNickname: "" } })) },
  "https://friends.roblox.com/v1/my/new-friend-requests": {},
  "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [] },
};
// two friends whose account is gone: the friends list says so, the names service still knows them
const GONE = [FRIENDS[1].id, FRIENDS[4].id];
const banned = { ...people,
  "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": async (q) => { const r = await answer({ ...q, download }); return r && { ...r, profileDetails: r.profileDetails.map((p) => GONE.includes(p.userId) ? { ...p, isDeleted: true, names: { username: "Account Deleted", displayName: "Account Deleted", combinedName: "Account Deleted" } } : p) }; },
  "https://presence.roblox.com/v1/presence/users": async (q) => { const r = await answer({ ...q, download }); return { userPresences: r.userPresences.map((p) => GONE.includes(p.userId) ? { userId: p.userId, userPresenceType: 0, lastLocation: "Website", placeId: null, rootPlaceId: null, gameId: null, universeId: null } : p) }; },
  "https://thumbnails.roblox.com/v1/batch": async (q) => { const r = await answer({ ...q, download }); return { data: r.data.map((x) => GONE.includes(x.targetId) ? { ...x, state: "Blocked", imageUrl: "https://t6.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72" } : x) }; },
};

// ── a friend's profile ──
const profile = (p, { friend = "Friends", buttons = ["Chat", "Unfriend"], trust = "Friends" } = {}) => ({ ...own,
  "https://apis.roblox.com/profile-platform-api/v1/profiles/get": ({ body }) => {
    const all = {
      ProfileBackground: { assetId: null },
      UserProfileHeader: { userId: p.id, isPremium: false, isRobloxPlus: false, isVerified: false, isRobloxAdmin: false, counts: { friendsCount: 48, followersCount: 204, followingsCount: 63, mutualFriendsCount: 5, isFriendsCountEnabled: true, isFollowersCountEnabled: true, isFollowingsCountEnabled: true, isMutualFriendsCountEnabled: false },
        names: { primaryName: p.display, username: p.name, displayName: p.display }, school: null, contextualInformation: { context: "" }, editName: null, viewerRelationship: { friendshipStatus: friend, trustedFriendStatus: "NotEligible" } },
      Actions: { buttons: buttons.map((type) => ({ type })), contextual: [["Follow", "Block", "Report"]] },
      About: { name: p.display, description: "Always up for a round of Tower of Hell.", socialLinks: null, joinDateTime: p.created },
      CurrentlyPlaying: { isInExperience: false, universeId: null, ageRecommendation: null },
    }, want = JSON.parse(body), ask = want.components.map((c) => c.component);
    return { profileType: "User", profileId: want.profileId, ...(want.includeComponentOrdering ? { componentOrdering: Object.keys(all) } : {}), components: Object.fromEntries(Object.entries(all).filter(([k]) => ask.includes(k))), metadata: { presence: { userId: String(p.id), userPresenceType: "Online", lastLocation: "Website", locationType: "Invalid" } }, onlyEssentialComponents: null, gracefulDegradationEnabled: false };
  },
  // the kept page is builderman's, Roblox's own account: what is asked about 156 is answered with our player
  "https://thumbnails.roblox.com/v1/batch": ({ url, method, body }) => /"targetId":"?156\b/.test(body) ? answer({ url, method, body: body.replace(/("targetId":)"?156\b"?/g, `$1${p.id}`), download }) : undefined,
  "https://thumbnails.roblox.com/v1/users/avatar-3d?userId=156*": ({ method }) => answer({ url: `https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${p.id}`, method, download }),
  "https://avatar.roblox.com/v*users/156/avatar": ({ method }) => answer({ url: `https://avatar.roblox.com/v1/users/${p.id}/avatar`, method, download }),
  "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [] },
  "https://friends.roblox.com/v1/user/following-exists": { followings: [{ isFollowing: false, isFollowed: false, userId: p.id }] },
  "https://friends.roblox.com/v1/my/trusted-friends/*/status": { status: trust },
  "https://trades.roblox.com/v1/users/*/can-trade-with": { canTrade: false, status: "CannotTrade" },
  "https://apis.roblox.com/user-blocking-api/v1/users/batch-check-reciprocal-block": { users: [{ userId: p.id, isBlocked: false, isBlockingViewer: false }] },
  "https://apis.roblox.com/access-management/v1/upsell-feature-access*": { featureName: "MustHideConnections", access: "Denied", recourse: null, recourses: null, v2Recourses: null, shouldPrompt: false },
  "https://inventory.roblox.com/v1/users/*/can-view-inventory": { canView: true },
  "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": { userInsights: [{ targetUser: p.id, profileInsights: [] }] },
  "https://apis.roblox.com/transfer/v1/robux-transfer/user-transfer-limit": { dailyLimit: 5000, monthlyLimit: 20000, perTransferLimit: 2000 },
  [`${TX}transactions?*`]: { data: [], previousPageCursor: null, nextPageCursor: null },
});
const HEAD = ".user-profile-header", NOVA = FRIENDS[2], TESS = OTHERS[1];
const others = { "peek.enabled": false, "friends.trusted": false, "friends.cancelRequest": false, "plus.sendRobux": false, "profile.copyOutfit": false };

// ── Roblox Plus ──
const plusIs = (has) => ({ "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": async (q) => { const ask = JSON.parse(q.body); if (ask.fields?.includes("hasRobloxSubscription")) return { profileDetails: ask.userIds.map((userId) => ({ userId, hasRobloxSubscription: has })), errors: [] }; } });
const itemPage = { ...own,
  "https://itemconfiguration.roblox.com/v1/items/price-floor?*": { priceFloor: 60 }, "https://catalog.roblox.com/v1/favorites/users/*/favorite": null, "https://catalog.roblox.com/v1/catalog/sponsored-items?*": { data: [] },
  "https://inventory.roblox.com/v1/users/*/items/*/is-owned": () => false, "https://apis.roblox.com/marketplace-items/v1/items/details": () => [{}], ...plusIs(false) };
const sent = [[0.2, 150], [3, 400], [9, 250], [16, 1000]].map(([d, amount], i) => ({ id: i + 1, idHash: `t${i}`, created: ago(d), isPending: false, transactionType: "CurrencyTransfer", agent: { id: NOVA.id, type: "User", name: NOVA.name }, currency: { amount: -amount, type: "Robux" }, details: { transferRole: "Sender", transferRequestId: `t${i}` } }));
const plusPage = { ...own, ...plusIs(true),
  "https://apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits": { robuxSavedWithPlus: 1864, itemsBoughtWithPlusDiscount: 23, robuxSentToFriends: 1800, privateServersCreatedForFree: 3 },
  "https://apis.roblox.com/transfer/v1/robux-transfer/user-transfer-limit": { dailyLimit: 500, monthlyLimit: 5000, perTransferLimit: 500 },
  [`${TX}transactions?*`]: { data: sent, previousPageCursor: null, nextPageCursor: null } };
/** The studio keeps no Plus page (it needs an account). So: Roblox's own frame, menu and styles from another kept page, a title, and the box our two parts look for. */
const openPlus = async (s) => {
  const html = fs.readFileSync(path.join(HOME, "pages", "transactions.html"), "utf8").replace('id="transactions-web-app"></div>', 'id="roblox-subscription-container" style="max-width:720px;margin:24px auto"><h1>Roblox Plus</h1></div>');
  await s.page.route("https://www.roblox.com/plus", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await s.page.goto("https://www.roblox.com/plus", { waitUntil: "domcontentloaded", timeout: 25_000 });
  await s.page.locator("#roblox-subscription-container h1").waitFor();
  await s.wait(2500);
};

// ── settings ──
const say = (now, all) => ({ currentValue: now, options: all.map((optionValue) => ({ option: { optionValue }, requiredActions: [] })) });
const WHO = ["AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "NoOne"];
const whoSettings = Object.fromEntries(["whoCanJoinMeInExperiences", "whoCanSeeMyInventory", "whoCanTradeWithMe", "whoCanSeeMyOnlineStatus", "privateServerPrivacy", "whoCanSeeMySocialNetworks", "whoCanSeeMyFriendsList"].map((k) => [k, say("Friends", WHO)]));
const settings = { ...own,
  "https://www.roblox.com/my/settings/json": { ChangeUsernameEnabled: true, IsAdmin: false, UserId: ME.id, Name: ME.name, DisplayName: ME.display, IsEmailOnFile: true, IsEmailVerified: true, IsPhoneFeatureEnabled: true, RobuxRemainingForUsernameChange: 0, PreviousUserNames: "", UseSuperSafePrivacyMode: false, IsAppChatSettingEnabled: true, IsGameChatSettingEnabled: true, IsParentalSpendControlsEnabled: true, IsSetPasswordNotificationEnabled: false, ChangePasswordRequiresTwoStepVerification: false, ChangeEmailRequiresTwoStepVerification: false, UserEmail: "m***@example.com", UserEmailMasked: true, UserEmailVerified: true, CanHideInventory: true, CanTrade: true, MissingParentEmail: false, IsUpdateEmailSectionShown: true, IsUnder13UpdateEmailMessageSectionShown: false, IsUserConnectedToFacebook: false, IsTwoStepToggleEnabled: false, AgeBracket: 0, UserAbove13: true, ClientIpAddress: "", AccountAgeInDays: 3400, IsPremium: false, HasRobloxSubscription: false, IsBcRenewalMembership: false, PremiumFeatureId: null, HasCurrencyOperationError: false, CurrencyOperationErrorMessage: null, Tab: null, ChangePassword: false, IsAccountPinEnabled: false, IsAccountRestrictionsFeatureEnabled: true, IsAccountSettingsSocialNetworksV2Enabled: false, IsUiBootstrapModalV2Enabled: true, IsDateTimeI18nPickerEnabled: true, InApp: false },
  "https://apis.roblox.com/user-settings-api/v2/user-settings/settings-and-options-subset": whoSettings,
  "https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options": whoSettings,
  "https://apis.roblox.com/user-settings-api/v1/user-settings/metadata": { isContactImportFeatureEnabled: false, isDiscoverabilitySettingsEnabled: true, displayUpdateFriendsAboutMyActivitySetting: true, displayAdsSettings: true, displaySpendLimitSettings: false, isShowRobloxTranslationsEnabled: true },
  "https://apis.roblox.com/user-settings-api/v1/user-settings": { themeType: "Dark", ...Object.fromEntries(Object.keys(whoSettings).map((k) => [k, "Friends"])) },
  "https://apis.roblox.com/user-settings-api/v1/account-insights/age-group": { ageGroupTranslationKey: "", isChecked: true, ageVerificationDeadline: null },
  "https://apis.roblox.com/age-verification-service/v1/age-verification/verified-age": { isVerified: false, verifiedAge: 0, isSeventeenPlus: false },
  "https://apis.roblox.com/age-verification-service/v1/age-verification/undo-age-verification-eligibility": () => false,
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-linked-parents": { parents: [], canAddParent: false, eligibleAddParentUpsellVariant: null, eligibleParentTypesToAdd: [] },
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/consents*": { consents: [] },
  "https://apis.roblox.com/test-pilot-api/v1/*": { betaPrograms: [] },
  "https://apis.roblox.com/player-hydration-service/v1/players/signed": {}, "https://itemconfiguration.roblox.com/v1/permissions/*": { isAllowed: false },
  "https://auth.roblox.com/v1/metadata": { isUpdateUsernameEnabled: true, isPasswordRequiredForUsernameChange: true }, "https://auth.roblox.com/v1/username/change/price": { priceInRobux: 1000, basePriceInRobux: 1000, isFreeUsernameChange: false }, "https://auth.roblox.com/v1/passkey/ListCredentials": { credentials: [] },
  "https://accountinformation.roblox.com/v1/promotion-channels": { promotionChannelsVisibilityPrivacy: "NoOne", facebook: null, twitter: null, youtube: null, twitch: null }, "https://accountinformation.roblox.com/v1/phone": { countryCode: null, prefix: null, phone: null, isVerified: false, verificationCodeLength: 6, canBypassPasswordForPhoneUpdate: false },
  "https://accountsettings.roblox.com/v1/emails": { verifiedEmail: "m***@example.com", pendingEmail: null }, "https://accountsettings.roblox.com/v1/account/settings/account-country": { value: { countryName: "United States", subdivisionIso: null, localizedSubdivision: null, localizedName: "United States", countryId: 1 } },
  "https://apis.roblox.com/account-management-api/graphql/*": { data: { userById: { settings: { notifications: { promotionalOffers: { channels: [] } } }, id: String(ME.id) } } }, "https://voice.roblox.com/v1/settings": {}, "https://js.stripe.com/*": {},
  "https://users.roblox.com/v1/gender": { gender: 1 }, "https://users.roblox.com/v1/birthdate": { birthMonth: 1, birthDay: 1, birthYear: 2001 },
};
const BLOCKED = [["Grumpy", "grumpygus77"], ["SpamBot", "freerbx_spam"], ["Tricky", "trickytrader"], ["LoudMic", "loudmiclou"], ["Copycat", "copycatcole"], ["Rusher", "rushrushrudy"], ["NoScope", "noscopened"]].map(([displayName, name], i) => ({ id: 90_000_000_101 + i, name, displayName, hasVerifiedBadge: false }));
const blocked = { ...settings,
  "https://apis.roblox.com/user-blocking-api/v1/users/get-blocked-users*": { blockedUserIds: BLOCKED.map((p) => p.id), cursor: "" },
  "https://users.roblox.com/v1/users": ({ body }) => { const ids = JSON.parse(body).userIds, got = BLOCKED.filter((p) => ids.includes(p.id)); return got.length ? { data: got } : undefined; },
  "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": ({ body }) => { const ids = JSON.parse(body).userIds, got = BLOCKED.filter((p) => ids.includes(p.id)); return got.length ? { profileDetails: got.map((p) => ({ userId: p.id, isVerified: false, names: { username: p.name, displayName: p.displayName, combinedName: p.displayName } })), errors: [] } : undefined; },
};
// Milo's own games, made up, with our characters as icons
const MADE = [[8101, "Obby Rush", 84, 1_284_300, 9210, 640, 18_400], [8102, "Pizza Parlor Tycoon", 31, 402_118, 3120, 98, 5210], [8103, "Neon Skate Park", 12, 96_540, 880, 74, 1930]];
const creator = { ...settings,
  "https://develop.roblox.com/v1/*": { data: MADE.map(([id, name], i) => ({ id, name, rootPlaceId: id * 10, isActive: true, privacyType: "Public", created: ago(700 - 200 * i), updated: ago(2 + 9 * i) })), previousPageCursor: null, nextPageCursor: null },
  "https://games.roblox.com/v1/games/votes*": { data: MADE.map(([id, , , , up, down]) => ({ id, upVotes: up, downVotes: down })) },
  "https://games.roblox.com/v1/games/*/favorites/count": ({ url }) => ({ favoritesCount: MADE.find(([id]) => url.includes(`/${id}/`))?.[6] ?? 0 }),
  "https://games.roblox.com/v1/games?*": { data: MADE.map(([id, name, playing, visits, , , favoritedCount]) => ({ id, name, rootPlaceId: id * 10, playing, visits, favoritedCount, created: ago(700), updated: ago(5) })) },
  "https://thumbnails.roblox.com/v1/games/icons*": { data: MADE.map(([id], i) => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/clips/${[107, 148, 352][i]}-head.png`, version: "TN3" })) },
  "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [] }, "https://groups.roblox.com/v1/user/groups/pending": { data: [] }, ...money,
};

// ── the private servers of a game Milo has one in ──
const DOORS = [2440500124, 6516141723], game = { ...own, ...plusIs(true),
  "https://games.roblox.com/v1/games/*/private-servers*": { previousPageCursor: null, nextPageCursor: null, gameJoinRestricted: false, data: [["Milo's Midnight Run", ME, 3], ["Juno's Hotel", FRIENDS[0], 5]].map(([name, p, playing], i) => ({ vipServerId: 7101 + i, name, playing, maxPlayers: 12, playerTokens: [], players: [], accessCode: `clip-code-${i}`, owner: { id: p.id, name: p.name, displayName: p.display, hasVerifiedBadge: false } })) },
  // without these two Roblox writes "Unable to load servers."
  "https://games.roblox.com/v1/games/multiget-playability-status*": [{ playabilityStatus: "Playable", isPlayable: true, universeId: DOORS[0], unplayableDisplayText: null, playableUxTreatment: null, upsellUxTreatment: null, privatePlaytestInfo: null }],
  "https://apis.roblox.com/asset-permissions-api/v1/assets/check-permissions": { results: [{ value: { status: "NoPermission" } }] },
  "https://games.roblox.com/v1/games/*/servers/*": { previousPageCursor: null, nextPageCursor: null, data: [] },
  "https://apis.roblox.com/private-servers-api/Universe-Private-Server-Settings*": { universeId: DOORS[0], rootPlaceId: DOORS[1], privateServerData: { isAvailable: true, price: 0, privateServerProductId: 1, privateServerLimit: 100, discounts: [{ source: "RobloxSubscription", robux: 100 }] } },
};

// ── what the scenes share ──
const TOP = { page: "/transactions", css: "#chat-container{display:none!important}", see: { x: 880, y: 0, width: 560, height: 350 }, wide: 560, before: (s) => pictures(s, "#navbar-settings, #right-navigation-header img, .avatar-headshot img") }, bar = "#navbar-robux", rest = { x: 1120, y: 250 };
/** One value after the other, each with the pointer on the balance: a tip is written when the pointer comes. */
const tips = (id, values) => async (s) => { for (const [i, [value, label]] of values.entries()) { if (i) await s.move(rest, 350); await s.set({ [id]: value }); await s.label(label, value !== "off"); await s.wait(250); await s.move(bar, 450); await s.wait(1000); } };
const LEFT = { see: { x: 366, y: 236, width: 660, height: 412 }, wide: 660 }, RIGHT = { see: { x: 690, y: 424, width: 660, height: 412 }, wide: 660 };
const flip = (a = 1100, b = 1800) => async (s) => { await s.wait(a); await s.on(); await s.wait(b); };
const HEADER = { see: { x: 480, y: 230, width: 880, height: 550 }, wide: 880 }, NOVAS = `/users/${NOVA.id}/profile`;
/** Our buttons stand in closed roots, where no selector reaches: the middle of the element around them. */
const host = (s, sel) => s.page.locator(sel).first();
/** Every picture of these is there (`n`: at least so many). A slow computer gets time. */
const pictures = (s, sel, n = 0) => s.page.waitForFunction(([q, min]) => { const l = [...document.querySelectorAll(q)].filter((i) => i.tagName === "IMG"); return l.length >= min && l.every((i) => i.complete && i.naturalWidth); }, [sel, n], { timeout: 25_000 });

export default {
  "transactions.panel": { page: "/transactions", answers: money, see: { x: 280, y: 10, width: 890, height: 556 }, wide: 890,
    async play(s) { await s.wait(800); await s.on(); await s.wait(600); await s.click("button:has-text('Spending')", 600); await s.wait(2300); } },
  "transactions.analytics": { page: "/transactions", answers: money, css: "#transactions-web-app,#rx-revenue{max-width:850px}#chat-container{display:none!important}", see: { x: 280, y: 44, width: 890, height: 556 }, wide: 890,
    async before(s) { await s.page.getByText("Outgoing Robux").first().waitFor({ timeout: 25_000 }); await s.wait(800); },
    async play(s) { await s.wait(900); await s.on(); await s.wait(600); await s.click("#rx-revenue button:has-text('Show')", 600); await s.wait(500); await s.scroll(await s.page.evaluate(() => document.querySelector("#rx-revenue").getBoundingClientRect().top - 60), 700); await s.wait(1700); } },
  "creator.enabled": { page: "/my/account?roxtra=creator#!/info", answers: creator, settings: { "creator.enabled": true }, off: false,
    async before(s) { await s.page.locator("dialog[open]").getByText("Obby Rush").waitFor({ timeout: 25_000 }); await s.wait(1500); await s.frame("dialog[open]", { wide: 880 }); },
    async play(s) { await s.wait(1200); await s.click(s.page.locator("dialog[open]").getByText("Visits", { exact: true }).last(), 700); await s.wait(700); await s.click(s.page.locator("dialog[open]").getByText("Likes", { exact: true }).last(), 500); await s.wait(1300); } },
  "creator.gearItem": { page: "/transactions", answers: money, before: TOP.before, settings: { "creator.enabled": true }, see: { x: 800, y: 0, width: 640, height: 400 }, wide: 640,
    async play(s) { await s.click("#navbar-settings button", 500); await s.wait(900); await s.click("#navbar-settings button", 100); await s.on(); await s.wait(250); await s.click("#navbar-settings button", 100); await s.wait(500); await s.move("[data-rx-gear-creator]", 450); await s.wait(1100); } },
  "money.mode": { ...TOP, settings: { "ui.robuxExact": true, "money.currency": "USD", "money.style": "plain" }, offPatch: { "money.mode": "off" }, answers: money, play: tips("money.mode", [["off", "Off"], ["buy", "Purchase price"], ["devex", "DevEx cash-out"]]) },
  "money.currency": { ...TOP, settings: { "ui.robuxExact": true, "money.mode": "buy", "money.style": "plain" }, off: false, answers: money, play: tips("money.currency", [["USD", "US dollar"], ["EUR", "Euro"], ["JPY", "Japanese yen"]]) },
  "money.style": { ...TOP, settings: { "ui.robuxExact": true, "money.mode": "buy", "money.currency": "USD" }, off: false, answers: money, play: tips("money.style", [["default", "Bold"], ["plain", "Regular"], ["italic", "Italic"]]) },
  "ui.robuxExact": { ...TOP, answers: money, settings: { "money.mode": "off", "ui.robuxPrecision": "default" }, async play(s) { await s.wait(300); await s.move(bar, 500); await s.wait(900); await s.move(rest, 400); await s.on(); await s.wait(300); await s.move(bar, 500); await s.wait(1200); } },
  "ui.robuxPrecision": { ...TOP, settings: { "money.mode": "off", "ui.robuxPrecision": "default" }, spot: bar, off: false, answers: { ...money, "https://economy.roblox.com/v1/users/*/currency": { robux: 1_234_567 } },
    async play(s) { for (const [v, label] of [["default", "Roblox default"], ["1", "One decimal"], ["2", "Two decimals"], ["full", "Full count"]]) { await s.set({ "ui.robuxPrecision": v }); await s.label(label, v !== "default"); await s.wait(250); await s.spot(bar); await s.wait(800); } } },

  "plus.tier": { page: "/catalog/136776051/Snowman-Santa", answers: itemPage, settings: { "plus.showFor": "always", "plus.tier": "off" }, see: { x: 780, y: 80, width: 640, height: 400 }, wide: 640, off: false,
    async before(s) { await s.page.locator(".price-row-container .text-robux-lg").first().waitFor({ timeout: 25_000 }); await s.wait(2000); },
    async play(s) { await s.label("Off", false); await s.wait(900); await s.set({ "plus.tier": "10" }); await s.label("10%", true); await s.wait(1300); await s.set({ "plus.tier": "20" }); await s.label("20%", true); await s.wait(1000); } },
  "plus.showFor": { page: "/catalog", answers: { ...own, ...plusIs(false) }, settings: { "plus.tier": "20", "plus.showFor": "member" }, css: "#chat-container{display:none!important}", see: { x: 300, y: 320, width: 690, height: 431 }, wide: 690, off: false,
    async before(s) { await pictures(s, ".item-card-container img", 10); await s.wait(1200); },
    async play(s) { await s.label("Only with Plus", false); await s.wait(1200); await s.set({ "plus.showFor": "always" }); await s.label("Always", true); await s.wait(1700); } },
  "plus.stats": { page: "/home", answers: plusPage, settings: { "plus.transferLimits": false }, see: { x: 480, y: 60, width: 720, height: 450 }, wide: 720, before: openPlus, play: flip() },
  "plus.transferLimits": { page: "/home", answers: plusPage, settings: { "plus.stats": false }, see: { x: 480, y: 60, width: 720, height: 450 }, wide: 720, before: openPlus, play: flip() },
  "plus.psTooltip": { page: `/games/${DOORS[1]}/DOORS#!/game-instances`, answers: game, settings: { "servers.enabled": false }, css: "#chat-container{display:none!important}", see: "#running-game-instances-container", wide: 700, at: [0, 0],
    async before(s) { await s.page.locator("#running-game-instances-container .icon-filled-person-play").first().waitFor({ timeout: 25_000 }); await s.wait(1500); await s.frame("#running-game-instances-container", { wide: 700, at: [0, 0] }); },
    async play(s) { await s.wait(900); await s.on(); await s.wait(700); await s.move("#rx-ps-plus", 600); await s.wait(1500); } },
  "plus.sendRobux": { page: NOVAS, answers: profile(NOVA), settings: others, ...HEADER, see: { x: 366, y: 230, width: 880, height: 550 },
    async play(s) { await s.wait(700); await s.on(); await s.wait(700); await s.click("[data-rx=send-robux]", 500); await s.wait(800); await s.type("250", 90); await s.wait(300); await s.page.keyboard.press("Enter"); await s.wait(1700); } },

  "friends.categorize": { ...friendsPage, settings: quiet, store: kept, ...LEFT, before: faces, async play(s) { await s.wait(900); await s.on(); await s.wait(900); await s.move(card(4), 500); await s.click(`${card(4)} .rx-fc-btn`, 250); await s.wait(500); await s.click(s.page.getByRole("checkbox", { name: "Pin to top" }), 400); await s.wait(500); await s.page.keyboard.press("Escape"); await s.wait(700); } },
  "friends.titles": { ...friendsPage, settings: quiet, store: kept, ...LEFT, before: faces, play: flip() },
  "friends.lastSeen": { ...friendsPage, settings: quiet, store: { ...kept, [SEEN]: Object.fromEntries([[5, 0.7], [6, 2.2], [8, 5.1], [9, 9], [10, 26], [11, 75]].map(([i, h]) => [FRIENDS[i].id, Date.now() - h * 3_600_000])) }, ...RIGHT, before: faces, play: flip() },
  "friends.unfriendNotice": { ...friendsPage, css: "#rx-fc-gone{max-width:640px}", settings: quiet, store: { ...kept, [TRACK]: { snapshot: [...FRIENDS, OTHERS[0], OTHERS[1]].map((p) => ({ id: p.id, name: p.display })), gone: [] } }, ...LEFT, before: faces, async play(s) { await s.wait(1000); await s.on(); await s.wait(900); await s.click("#rx-fc-gone button", 600); await s.wait(1500); } },
  "friends.bulkUnfriend": { ...friendsPage, settings: { ...quiet, "friends.bulkUnfriend": true }, store: kept, see: { x: 366, y: 322, width: 900, height: 562 }, wide: 900, css: "#chat-container{display:none!important}", off: false,
    async before(s) { await faces(s); await s.page.locator("button:has-text('Select friends')").click(); await s.wait(700); },
    async play(s) { await s.wait(500); for (const n of [6, 9]) { await s.click(card(n), 450); await s.wait(150); } await s.click(s.page.getByRole("button", { name: "Unfriend", exact: true }), 500); await s.wait(1500); } },
  "friends.tools": { page: "/users/friends#!/friend-requests", answers: requests, settings: quiet, store: kept, see: { x: 0, y: 40, width: 890, height: 556 }, wide: 890, before: (s) => pictures(s, "li.avatar-card img", 6), async play(s) { await s.wait(900); await s.on(); await s.wait(1100); await s.click("#rx-friends button", 600); await s.wait(2000); } },
  "friends.confirmUnfriend": { page: NOVAS, answers: profile(NOVA), settings: { ...others, "friends.confirmUnfriend": true }, ...HEADER, off: false, async play(s) { await s.wait(500); await s.click(s.page.locator(HEAD).getByRole("button", { name: "Unfriend" }), 700); await s.wait(2000); } },
  "friends.revealBanned": { page: "/users/friends", answers: banned, settings: quiet, store: kept, ...LEFT, before: (s) => s.page.getByText("Account Deleted", { exact: true }).nth(1).waitFor(), play: flip(1000, 2000) },
  "friends.cancelRequest": { page: `/users/${TESS.id}/profile`, answers: profile(TESS, { friend: "RequestSent", buttons: ["Chat", "PendingFriendRequest"], trust: "NotFriends" }), settings: others, ...HEADER, async play(s) { await s.wait(1000); await s.on(); await s.wait(900); await s.click(host(s, "[data-rx=cancel-request]"), 600); await s.wait(1800); } },
  "friends.trusted": { page: NOVAS, answers: profile(NOVA), settings: others, ...HEADER, async play(s) { await s.wait(1000); await s.on(); await s.wait(900); await host(s, "[data-rx=trusted]").waitFor({ timeout: 20_000 }); await s.click(host(s, "[data-rx=trusted]"), 600); await s.wait(1800); } },
  "account.bulkUnblock": { page: "/my/account#!/privacy", answers: blocked, see: { x: 320, y: 80, width: 890, height: 556 }, wide: 890,
    async before(s) { await s.page.getByText("Blocked users").waitFor({ timeout: 25_000 }); await s.wait(800); },
    async play(s) { await s.wait(800); await s.on(); await s.wait(700); const b = await s.page.locator("#rx-unblock").boundingBox(); await s.click({ x: b.x + b.width - 60, y: b.y + b.height / 2 }, 500); await s.wait(500); for (const y of [321, 409, 453]) { await s.click({ x: 506, y }, 300); await s.wait(120); } await s.wait(1300); } },
};
