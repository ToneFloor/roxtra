// roxtra_profile: the profile, its settings, and logging out everywhere else.
import { host } from "../../worker/host";
import type { Fetch } from "../../worker/roblox";
import { isObj, type Obj, posInt, qs } from "../../worker/value";
import { cursor, given, ids, maybeId, oneOf, size, some, text } from "../args";
import { type Action, call, me, req, sent, stop, type Tools, unsent, wrong } from "../kit";

const USERS = "https://users.roblox.com/v1", SETTINGS = "https://accountsettings.roblox.com/v1", INFO = "https://accountinformation.roblox.com/v1/promotion-channels", PRIVACY = "https://apis.roblox.com/user-settings-api/v1/user-settings";
/** Roblox's numbers for these are their places here; 0 is "Undefined". */
const TRADES = ["Undefined", "Disabled", "NoOne", "Friends", "TopFriends", "Following", "Followers", "All"] as const;
const user = async (p: Obj, f: Fetch): Promise<number> => maybeId(p, "userId") ?? me(f);

/** Roblox answers with a new login for this browser. The saved copy of the old one stops working, so it is saved again. */
const logoutOthers: Action = async (p, f) => {
  const r = req("POST", "https://auth.roblox.com/v2/logoutfromallsessionsandreauthenticate", {});
  if (p.dryRun === true) return unsent(r, { note: "Signs out every other browser, app and device. This browser gets a new login, which ROXTRA saves again." });
  const before = await me(f);
  await sent(r, p, f);
  // not `f`: that one stops when the login changes, which is what just happened
  const who: unknown = await fetch(`${USERS}/users/authenticated`, { credentials: "include", cache: "no-store" }).then((x) => x.ok ? x.json() : null).catch(() => null), userId = isObj(who) ? posInt(who.id) : null;
  if (!userId) stop("signed_out", "Roblox logged out all other sessions, but this browser is signed out too. Sign in again, then re-save the account in ROXTRA.");
  if (userId !== before) stop("signed_out", `Other sessions were logged out, but this browser is now signed in as user ${userId}, not ${before}. Check the account before going on.`);
  try {
    const saved = await host().accounts().saveCurrentQueued(); // this call already holds the login's lock
    return { loggedOutOthers: true, userId, resaved: true, account: saved.account };
  } catch (e) {
    return { loggedOutOthers: true, userId, resaved: false, note: isObj(e) && e.code === "locked"
      ? "ROXTRA's saved accounts are locked, so the saved copy of this login could not be refreshed. Unlock them, then re-save this account (roxtra_account_save_current): the old saved login no longer works."
      : `The saved copy of this login was not refreshed (${e instanceof Error ? e.message : "save failed"}). Re-save this account; the old saved login no longer works.` };
  }
};

export const profile: Tools[string] = {
  display_name_check: call(async (p, f) => { const displayName = text(p, "displayName", 20, 3); return req("GET", `${USERS}/users/${await me(f)}/display-names/validate${qs({ displayName })}`); }),
  display_name_set: call(async (p, f) => { const newDisplayName = text(p, "displayName", 20, 3); return req("PATCH", `${USERS}/users/${await me(f)}/display-names`, { newDisplayName }); }),
  about_set: call((p) => req("POST", `${USERS}/description`, { description: text(p, "description", 1000, 0) })),
  favorite_games: call(async (p, f) => req("GET", `https://games.roblox.com/v2/users/${await user(p, f)}/favorite/games${qs({ limit: size(p), cursor: cursor(p) })}`)),
  username_history: call(async (p, f) => req("GET", `${USERS}/users/${await user(p, f)}/username-history${qs({ limit: size(p, 10), cursor: cursor(p) })}`)),
  badge_dates: call(async (p, f) => {
    const base = `https://badges.roblox.com/v1/users/${await user(p, f)}/badges`;
    return req("GET", p.badgeIds !== undefined ? `${base}/awarded-dates${qs({ badgeIds: ids(p, "badgeIds").join(",") })}` : base + qs({ limit: size(p), cursor: cursor(p) }));
  }),
  theme_get: call(async (_, f) => req("GET", `${SETTINGS}/themes/User/${await me(f)}`)),
  theme_set: call(async (p, f) => { const themeType = oneOf(p, "theme", ["Light", "Dark"]); return req("PATCH", `${SETTINGS}/themes/User/${await me(f)}`, { themeType }); }),
  locale_get: call(() => req("GET", "https://locale.roblox.com/v1/locales/user-locale")),
  locale_set: call((p) => {
    const supportedLocaleCode = text(p, "locale", 10, 2);
    return /^[a-z]{2,3}(_[a-z0-9]{2,4})?$/i.test(supportedLocaleCode) ? req("POST", "https://locale.roblox.com/v1/locales/set-user-supported-locale", { supportedLocaleCode }) : wrong("locale must be a code like en_us.");
  }),
  promotion_channels: call(() => req("GET", `${INFO}?alwaysReturnUrls=true`)),
  promotion_channels_set: call((p) => req("POST", INFO, some({
    ...given(p, ["facebook", "twitter", "youtube", "twitch", "guilded"], (k) => text(p, k, 200, 0)),
    ...(p.visibility === undefined ? {} : { promotionChannelsVisibilityPrivacy: oneOf(p, "visibility", ["NoOne", "Friends", "FriendsAndFollowing", "FriendsFollowingAndFollowers", "AllUsers"]) }),
  }, "Give at least one channel or visibility."))),
  privacy_get: call(() => req("GET", PRIVACY)),
  /** The changed names in privacy_get's own shape. Never captured from Roblox's page. */
  privacy_set: call((p) => {
    const s = isObj(p.settings) ? Object.entries(p.settings) : [], good = (v: unknown) => typeof v === "string" ? v.length <= 60 : typeof v === "boolean" || Number.isSafeInteger(v);
    return s.length && s.length <= 20 && s.every(([k, v]) => /^[a-z]{1,60}$/i.test(k) && good(v)) ? req("POST", PRIVACY, p.settings) : wrong("settings must map setting names (as privacy_get shows them) to their new values.");
  }),
  trade_privacy_get: call(() => req("GET", `${SETTINGS}/trade-privacy`)),
  trade_privacy_set: call((p) => req("POST", `${SETTINGS}/trade-privacy`, { tradePrivacy: TRADES.indexOf(oneOf(p, "tradePrivacy", TRADES.slice(1))) })),
  /** Which 2-step methods are on. Never the recovery codes. */
  security_get: call(async (_, f) => req("GET", `https://twostepverification.roblox.com/v1/users/${await me(f)}/configuration`)),
  logout_others: logoutOthers,
};
