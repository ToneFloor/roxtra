// Part E, social, avatar, account and community (roxtra_friends, roxtra_messages, roxtra_play, roxtra_avatar, roxtra_outfits, roxtra_profile, roxtra_group_settings, roxtra_group_moderation).
// Ops "social.<tool name without roxtra_>", each with an `action` argument; read-only actions are listed with readActions().
// Every param is re-checked here (the worker is a trust boundary). Every write honours dryRun: it returns the exact request unsent.
import { mcpAccounts } from "./accounts";
import { readActions } from "./mcpLog";
import {
  bad, byStatus, challengeOf, clampLimit, httpError, isObj, onlyOne, pathId, posInt, priceGuard, priorSpend, rbxMultipart, rbxRequest, requestError, spend, takeFile,
  type Failure, type RbxResponse, type RpcResult, type Spend,
} from "./mcpRoblox";
import { listUrl as chatListUrl, markBodies, metaUrl as chatMetaUrl, markUrl as chatMarkUrl } from "../shared/chatread";
import { listUrl as inboxUrl, writes as inboxWrites, TABS } from "../shared/messages";
import { browserTrackerId, playerUri, ticketFrom, validTarget, TICKET_URL, type JoinTarget } from "../shared/robloxLaunch";

type P = Record<string, unknown>;
type F = typeof fetch;
const FR = "https://friends.roblox.com/v1", AV = "https://avatar.roblox.com", GR = "https://groups.roblox.com/v1", AP = "https://apis.roblox.com";
const BLOCK = `${AP}/user-blocking-api/v1/users`, PM = "https://privatemessages.roblox.com/v1", NT = "https://notifications.roblox.com/v2/stream-notifications";
const US = "https://users.roblox.com/v1", WHO = `${US}/users/authenticated`, LOOK = `${AP}/look-api`;
const GROUP_META = `${GR}/groups/configuration/metadata`;

readActions("social.friends", ["list", "online", "requests", "request_count", "status", "followers", "followings", "trusted", "blocked", "block_check", "alias_get"]);
readActions("social.messages", ["chats", "chat_unread", "chat_messages", "inbox", "inbox_get", "notifications", "notifications_unread", "creator_notifications"]);
readActions("social.play", ["presence"]);
readActions("social.avatar", ["get", "rules"]);
readActions("social.outfits", ["list", "get", "pin_get", "looks"]);
readActions("social.profile", ["display_name_check", "favorite_games", "username_history", "badge_dates", "theme_get", "locale_get", "promotion_channels", "privacy_get", "trade_privacy_get", "security_get"]);
readActions("social.group_settings", ["settings_get", "social_links", "pending"]);
readActions("social.group_moderation", ["bans", "keywords", "forums", "forum_posts", "forum_comments", "announcements", "relationships"]);

// ── param checks: each throws a Failure that the handler returns as-is ─────────────────────────────────
const no = (msg: string): never => { throw bad(msg); };
const id = (p: P, k: string): number => posInt(p[k]) ?? no(`${k} must be a positive integer.`);
const optId = (p: P, k: string): number | undefined => p[k] === undefined ? undefined : id(p, k);
/** A string id for a URL path (forum category, post, draft and announcement ids). */
const pid = (p: P, k: string): string => pathId(p[k]) ?? no(`${k} must be an id (letters, digits, _ and -).`);
/** Refuses conflicting targets. */
const single = (p: P, ...keys: string[]) => { const x = onlyOne(p, ...keys); if (x) throw x; };
const nat = (p: P, k: string): number => p[k] === undefined ? 0 : Number.isSafeInteger(p[k]) && (p[k] as number) >= 0 ? p[k] as number : no(`${k} must be a whole number of 0 or more.`);
const str = (p: P, k: string, max: number, min = 1): string =>
  typeof p[k] === "string" && (p[k] as string).length >= min && (p[k] as string).length <= max ? p[k] as string : no(`${k} must be text of ${min}-${max} characters.`);
const optStr = (p: P, k: string, max: number, min = 0) => p[k] === undefined ? undefined : str(p, k, max, min);
const bool = (p: P, k: string): boolean | undefined => p[k] === undefined ? undefined : typeof p[k] === "boolean" ? p[k] as boolean : no(`${k} must be true or false.`);
const ids = (p: P, k: string, max = 100): number[] => {
  const v = p[k];
  if (!Array.isArray(v) || !v.length || v.length > max) return no(`${k} must be a list of 1-${max} ids.`);
  return v.map((x) => posInt(x) ?? no(`${k} must hold positive integers.`));
};
const pick = <T extends string>(p: P, k: string, list: readonly T[]): T => list.includes(p[k] as T) ? p[k] as T : no(`${k} must be one of ${list.join(", ")}.`);
const cursor = (p: P) => optStr(p, "cursor", 2000, 1);
const code2 = (p: P) => p.twoStepCode === undefined ? undefined : /^\d{6}$/.test(String(p.twoStepCode)) ? String(p.twoStepCode) : no("twoStepCode must be the 6-digit code.");
/** Legacy list endpoints accept limit 10, 25, 50 or 100 only (forums and announcements stop at 25): the smallest that holds the asked number. */
const lim = (p: P, def = 25, max = 100) => { const n = clampLimit(p.limit, def, max); return [10, 25, 50, 100].find((x) => x >= n)!; };
const qs = (o: Record<string, unknown>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null) for (const x of Array.isArray(v) ? v : [v]) u.append(k, String(x));
  const s = u.toString();
  return s ? "?" + s : "";
};

// ── requests ───────────────────────────────────────────────────────────────────────────────────────────
type Req = { method: string; url: string; body?: unknown; form?: Record<string, unknown> };
const R = (method: string, url: string, body?: unknown, extra: Partial<Req> = {}): Req => ({ method, url, body, ...extra });
const GET = (url: string) => R("GET", url);
/** The dry-run answer: the exact request, with the file named but not sent. */
const dry = (r: Req, extra: P = {}): RpcResult => ({ ok: true, data: { dryRun: true, method: r.method, url: r.url,
  ...(r.form ? { form: Object.fromEntries(Object.entries(r.form).map(([k, v]) => [k, Array.isArray(v) && v[0] instanceof Blob ? `<file ${v[1]}>` : v])) } : r.body !== undefined ? { body: r.body } : {}), ...extra } });
const raw = (r: Req, f: F, twoStepCode?: string): Promise<RbxResponse> => r.form ? rbxMultipart(r.url, r.form, f, { method: r.method, twoStepCode })
  : rbxRequest(r.url, { method: r.method, body: r.body, twoStepCode }, f);
/** twoStepCode (code2(p)) goes with every write, so a 2-step challenge can be answered. */
async function call(r: Req, f: F, twoStepCode?: string): Promise<unknown> {
  const res = await raw(r, f, twoStepCode);
  if (!res.ok) throw challengeOf(res) ?? httpError(res);
  return res.data ?? {};
}
/** Sends r, or for a write with dryRun:true returns it unsent. */
const send = async (r: Req, p: P, f: F): Promise<RpcResult> => r.method !== "GET" && p.dryRun === true ? dry(r) : { ok: true, data: await call(r, f, code2(p)) };
/** Sends a spend after its guards, or shows it for dryRun. An answer that is not a JSON object confirms nothing. */
async function pay(s: Spend, r: Req, p: P, f: F): Promise<RpcResult> {
  if (p.dryRun === true) return dry(r, { quote: s.quote });
  const twoStepCode = code2(p);
  const x = await spend(s, p, () => raw(r, f, twoStepCode), (res) => res.ok && !isObj(res.data) ? "unknown" : byStatus(res));
  return x.ok ? { ok: true, data: x.r.data } : x;
}
async function me(f: F): Promise<number> {
  const d = await call(GET(WHO), f);
  return (isObj(d) && posInt(d.id)) || no("Could not read the signed-in user.");
}
const uidOr = async (p: P, f: F) => optId(p, "userId") ?? await me(f);

export async function handleSocialRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  const fn = OPS[op];
  if (!fn) return bad(`Unknown op ${op}.`);
  if (!isObj(p)) return bad("params must be an object.");
  try { return await fn(String(p.action), p, fetchImpl); }
  catch (e) { return isObj(e) && e.ok === false ? e as Failure : requestError(e); }
}
type Handler = (a: string, p: P, f: F) => Promise<RpcResult>;
const unknownAction = (a: string): Failure => bad(`Unknown action ${a}.`);

// ── roxtra_friends ─────────────────────────────────────────────────────────────────────────────────────
/** Roblox leaves the names out of its friend lists: adds them with one lookup per 100 users. Without the lookup the ids stay, with a note. */
async function named(url: string, f: F): Promise<RpcResult> {
  const d = await call(GET(url), f), list = isObj(d) ? [d.data, d.PageItems].find(Array.isArray) : null;
  const rows = (list ?? []).filter(isObj) as P[], idOf = (x: P) => posInt(x.id) ?? posInt(x.userId) ?? posInt(x.senderId);
  const want = [...new Set(rows.filter((x) => !x.name).map(idOf))].filter((x): x is number => x !== null);
  const found = new Map<unknown, P>();
  try {
    for (let i = 0; i < want.length; i += 100) {
      const u = await call(R("POST", `${US}/users`, { userIds: want.slice(i, i + 100), excludeBannedUsers: false }), f);
      for (const x of isObj(u) && Array.isArray(u.data) ? u.data : []) if (isObj(x) && x.name) found.set(x.id, x);
    }
  } catch { /* the ids are still useful; the note below says what is missing */ }
  for (const x of rows) { const u = found.get(idOf(x)); if (u) Object.assign(x, { name: u.name, displayName: u.displayName }); }
  const missing = want.filter((x) => !found.has(x)).length;
  return { ok: true, data: missing ? { ...d as P, note: `Names are missing for ${missing} of ${rows.length} users: Roblox did not return them. The ids are right.` } : d };
}
const friends: Handler = async (a, p, f) => {
  const page = (max?: number) => qs({ limit: lim(p, 25, max), cursor: cursor(p) });
  switch (a) {
    case "list": return named(`${FR}/users/${await uidOr(p, f)}/friends`, f);
    case "online": return named(`${FR}/users/${await uidOr(p, f)}/friends/online`, f);
    case "requests": return named(`${FR}/my/friends/requests${page()}`, f);
    case "request_count": return send(GET(`${FR}/user/friend-requests/count`), p, f);
    // friendshipOriginSourceType: what Roblox's profile page sends. Guess: other values are accepted too.
    case "send_request": return send(R("POST", `${FR}/users/${id(p, "userId")}/request-friendship`, { friendshipOriginSourceType: "UserProfile" }), p, f);
    case "accept": return send(R("POST", `${FR}/users/${id(p, "userId")}/accept-friend-request`, {}), p, f);
    case "decline": return send(R("POST", `${FR}/users/${id(p, "userId")}/decline-friend-request`, {}), p, f);
    case "unfriend": return send(R("POST", `${FR}/users/${id(p, "userId")}/unfriend`, {}), p, f);
    case "status": return send(GET(`${FR}/users/${await me(f)}/friends/statuses${qs({ userIds: ids(p, "userIds").join(",") })}`), p, f);
    case "follow": return send(R("POST", `${FR}/users/${id(p, "userId")}/follow`, {}), p, f);
    case "unfollow": return send(R("POST", `${FR}/users/${id(p, "userId")}/unfollow`, {}), p, f);
    case "followers": case "followings": {
      const base = `${FR}/users/${await uidOr(p, f)}/${a}`;
      return p.countOnly === true ? send(GET(`${base}/count`), p, f) : named(base + page(), f);
    }
    case "trusted": {
      const kind = pick(p, "kind", ["candidates", "requests", "count", "status"] as const);
      if (kind === "count") return send(GET(`${FR}/user/trusted-friend-requests/count`), p, f);
      // candidates answers 400 to 100, although its error text lists it.
      return kind === "status" ? send(GET(`${FR}/my/trusted-friends/${id(p, "userId")}/status`), p, f) : named(`${FR}/my/trusted-friends/${kind}${page(50)}`, f);
    }
    case "block": return send(R("POST", `${BLOCK}/${id(p, "userId")}/block-user`, {}), p, f);
    case "unblock": return send(R("POST", `${BLOCK}/${id(p, "userId")}/unblock-user`), p, f);
    case "blocked": return send(GET(`${BLOCK}/get-blocked-users${qs({ count: clampLimit(p.limit, 50, 50), cursor: cursor(p) })}`), p, f);
    case "block_check": return send(R("POST", `${BLOCK}/batch-check-reciprocal-block`, { userIds: ids(p, "userIds"), requesterUserId: await me(f) }), p, f);
    case "alias_get": return send(R("POST", "https://contacts.roblox.com/v1/user/get-tags", { targetUserIds: ids(p, "userIds") }), p, f);
    case "alias_set": {
      const userId = id(p, "userId"), alias = str(p, "alias", 20, 0);
      const r = R("POST", "https://contacts.roblox.com/v1/user/tag", { targetUserId: userId, userTag: alias });
      if (p.dryRun === true) return dry(r);
      // Roblox's own check first (filtered words, length); an empty alias clears it.
      if (alias) {
        const v = await call(GET(`https://contacts.roblox.com/v1/user/tag/validate${qs({ alias })}`), f);
        if (isObj(v) && typeof v.status === "string" && v.status !== "Success") return { ok: false, code: "invalid_alias", error: `Roblox refused the alias (${v.status}).`, details: v };
      }
      return { ok: true, data: await call(r, f, code2(p)) };
    }
    default: return unknownAction(a);
  }
};

// ── roxtra_messages ────────────────────────────────────────────────────────────────────────────────────
const CHAT = `${AP}/platform-chat-api/v1`, CONV = /^[\w:.-]{1,200}$/;
const convId = (p: P) => CONV.test(String(p.conversationId)) && typeof p.conversationId === "string" ? p.conversationId : no("conversationId must be a conversation id from chats.");
const CREATOR = (uid: number) => `${AP}/creator-notifications/v1/creator-stream-notifications/users/${uid}/notifications`;
/** 8 is what Creator Hub's bell reads and marks; 7 is the only other number Roblox accepts (its meaning is not public). */
const channel = (p: P) => p.channel === undefined ? 8 : p.channel === 7 || p.channel === 8 ? p.channel : no("channel must be 8 (Creator Hub's notification list) or 7.");
const messages: Handler = async (a, p, f) => {
  switch (a) {
    case "chats": return send(GET(chatListUrl(cursor(p) ?? null)), p, f);
    case "chat_unread": return send(GET(chatMetaUrl), p, f);
    case "chat_mark_read": {
      const list = p.conversationIds;
      if (!Array.isArray(list) || !list.length || list.length > 100 || !list.every((x) => typeof x === "string" && CONV.test(x))) return bad("conversationIds must be 1-100 conversation ids.");
      const reqs = markBodies(list as string[]).map((b) => R("POST", chatMarkUrl, b));
      if (p.dryRun === true) return { ok: true, data: { dryRun: true, requests: reqs } };
      for (const r of reqs) await call(r, f, code2(p));
      return { ok: true, data: { marked: list.length } };
    }
    // Reading never marks a chat read (Roblox's UI marks with mark-conversations; that is chat_mark_read).
    case "chat_messages": return send(GET(`${CHAT}/get-conversation-messages${qs({ conversation_id: convId(p), pageSize: clampLimit(p.limit, 20, 50), cursor: cursor(p) })}`), p, f);
    case "chat_send": {
      // Shapes from Roblox's chat bundle (ReactChat.js) and a live capture of create-conversations (2026-12-20, aborted before Roblox).
      // send-messages itself was not captured live: its body comes from the bundle only.
      single(p, "conversationId", "userId");
      const content = str(p, "content", 1000);
      const create = p.conversationId === undefined
        ? R("POST", `${CHAT}/create-conversations`, { conversations: [{ type: "one_to_one", participant_user_ids: [id(p, "userId")] }], include_user_data: true }) : null;
      const sendReq = (cid: string) => R("POST", `${CHAT}/send-messages`, { conversation_id: cid, messages: [{ content }] });
      if (p.dryRun === true) return { ok: true, data: { dryRun: true, requests: create ? [create, sendReq("<id from create-conversations>")] : [sendReq(convId(p))] } };
      let cid = create ? "" : convId(p);
      if (create) {
        const d = await call(create, f, code2(p)), c = isObj(d) && Array.isArray(d.conversations) ? d.conversations[0] : null;
        cid = isObj(c) && typeof c.id === "string" && CONV.test(c.id) ? c.id : "";
        if (!cid) return { ok: false, code: "error", error: "Roblox did not return a conversation id. Nothing was sent.", details: d };
      }
      return { ok: true, data: { conversationId: cid, result: await call(sendReq(cid), f, code2(p)) } };
    }
    case "inbox": {
      const tab = p.tab === undefined ? "inbox" : pick(p, "tab", TABS);
      return send(GET(inboxUrl({ tab, page: optId(p, "page") ?? 1 })), p, f);
    }
    case "inbox_get": return send(GET(`${PM}/messages/${id(p, "messageId")}`), p, f);
    case "inbox_mark": {
      const mark = pick(p, "mark", ["read", "unread", "archive", "unarchive"] as const);
      const reqs = inboxWrites(mark, ids(p, "messageIds", 200)).map((w) => R("POST", w.url, w.body));
      if (p.dryRun === true) return { ok: true, data: { dryRun: true, requests: reqs } };
      const failed: unknown[] = [];
      for (const r of reqs) { const d = await call(r, f, code2(p)); if (isObj(d) && Array.isArray(d.failedMessages)) failed.push(...d.failedMessages); }
      return { ok: true, data: { mark, sent: (p.messageIds as unknown[]).length, failedMessages: failed } };
    }
    case "notifications": return send(GET(`${NT}/get-recent${qs({ startIndex: nat(p, "startIndex"), max: clampLimit(p.limit, 10, 50) })}`), p, f);
    case "notifications_unread": return send(GET(`${NT}/unread-count`), p, f);
    case "notifications_clear": return send(R("POST", `${NT}/clear-unread`), p, f);
    case "creator_notifications":
      return send(GET(CREATOR(await me(f)) + qs({ notificationChannel: channel(p), count: clampLimit(p.limit, 20, 50), cursor: cursor(p) })), p, f);
    case "creator_notifications_read": return send(R("PUT", CREATOR(await me(f)), { "notification-channel": channel(p) }), p, f);
    default: return unknownAction(a);
  }
};

// ── roxtra_play ────────────────────────────────────────────────────────────────────────────────────────
/** A one-use authentication ticket. The worker cannot sign Roblox's hardware-bound header, so this is a plain cookie request. */
async function ticket(f: F): Promise<string | null> {
  const post = (token?: string) => f(TICKET_URL, { method: "POST", credentials: "include", cache: "no-store", body: "{}",
    headers: { "content-type": "application/json", ...(token ? { "x-csrf-token": token } : {}) }, signal: AbortSignal.timeout(10_000) });
  let r = await post();
  const fresh = r.status === 403 ? r.headers.get("x-csrf-token") : null;
  if (fresh) r = await post(fresh);
  return r.ok ? ticketFrom(r.headers) : null;
}
const play: Handler = async (a, p, f) => {
  let target: JoinTarget;
  switch (a) {
    case "presence": return send(R("POST", "https://presence.roblox.com/v1/presence/users", { userIds: ids(p, "userIds") }), p, f);
    case "join_game": target = { kind: "public", placeId: id(p, "placeId") }; break;
    case "join_server": target = { kind: "server", placeId: id(p, "placeId"), jobId: str(p, "jobId", 200) }; break;
    case "join_user": {
      const userId = id(p, "userId");
      const d = await call(R("POST", "https://presence.roblox.com/v1/presence/users", { userIds: [userId] }), f);
      const pr = isObj(d) && Array.isArray(d.userPresences) ? d.userPresences.find((x) => isObj(x) && x.userId === userId) : null;
      const placeId = isObj(pr) ? posInt(pr.placeId) ?? posInt(pr.rootPlaceId) : null, gameId = isObj(pr) && typeof pr.gameId === "string" ? pr.gameId : "";
      if (!placeId || !gameId) return { ok: false, code: "not_joinable", error: "Roblox does not show which server this user is in (offline, not in a game, or their joins are private).", details: pr };
      target = { kind: "server", placeId, jobId: gameId };
      break;
    }
    default: return unknownAction(a);
  }
  if (!validTarget(target)) return bad("Not a valid join target.");
  if (p.dryRun === true) return { ok: true, data: { dryRun: true, target } };
  const tk = await ticket(f);
  if (!tk) return { ok: false, code: "no_ticket", error: "Roblox gave no authentication ticket (signed out, or the request was refused). Nothing was launched." };
  // The URI carries the ticket: it goes only to the local helper, which hands it to the OS and never returns or logs it.
  return { ok: true, data: { target, uri: playerUri(target, { ticket: tk, launchTime: Date.now(), browserTrackerId: browserTrackerId(""), joinAttemptId: crypto.randomUUID() }) } };
};

// ── roxtra_avatar ──────────────────────────────────────────────────────────────────────────────────────
const AV4 = `${AV}/v4/avatar`;
type Def = { avatarModel?: P; avatarConfigurations?: P };
async function avatarNow(f: F): Promise<Def> {
  const d = await call(GET(AV4 + qs({ selectionTypes: [0, 1, 2, 3, 4, 5, 6] })), f);
  return isObj(d) ? d as Def : {};
}
const wornAssets = (d: Def) => (Array.isArray(d.avatarModel?.assets) ? d.avatarModel.assets as P[] : []).filter((x) => posInt(x.id))
  .map((x) => ({ id: x.id as number, ...(isObj(x.meta) ? { meta: x.meta } : {}) }));
// updateTypes are sent by name, as Roblox's own editor does ("UpdateAssets", "UpdateEmotes", "UpdateThumbnailCustomizations", live 2026-12-19).
// Guess: "UpdateBodyColors", "UpdateScales", "UpdateAvatarType" (names from the v2 updateMask docs).
const patch = (updateTypes: string[], avatarDefinition: P) => R("PATCH", AV4, { updateTypes, avatarDefinition });
const HEX = /^#?[0-9a-fA-F]{6}$/;
const COLORS = ["headColor", "torsoColor", "rightArmColor", "leftArmColor", "rightLegColor", "leftLegColor"];
const SCALES = ["height", "width", "head", "depth", "proportion", "bodyType"];
const avatar: Handler = async (a, p, f) => {
  switch (a) {
    case "get": return { ok: true, data: await avatarNow(f) };
    case "rules": return send(GET(`${AV}/v1/avatar-rules`), p, f);
    case "redraw": return send(R("POST", `${AV}/v1/avatar/redraw-thumbnail`), p, f);
    case "rig": return send(patch(["UpdateAvatarType"], { updateAvatarModel: { playerAvatarType: pick(p, "avatarType", ["R6", "R15"] as const) === "R6" ? 1 : 3 } }), p, f);
    case "thumbnail_camera": {
      const t = p.thumbnails;
      if (!Array.isArray(t) || !t.length || t.length > 3) return bad("thumbnails must be a list of 1-3 {thumbnailType, emoteAssetId, camera}.");
      const models = t.map((x) => {
        const c = isObj(x) ? x.camera : null;
        if (!isObj(x) || ![0, 1, 2].includes(x.thumbnailType as number) || !Number.isSafeInteger(x.emoteAssetId) || (x.emoteAssetId as number) < 0 || !isObj(c)
          || !["fieldOfViewDeg", "yRotDeg", "distanceScale"].every((k) => Number.isFinite(c[k]))) return no("Each thumbnail needs thumbnailType 0-2, emoteAssetId (0 = none) and camera {fieldOfViewDeg, yRotDeg, distanceScale}.");
        return { thumbnailType: x.thumbnailType, emoteAssetId: x.emoteAssetId, camera: { fieldOfViewDeg: c.fieldOfViewDeg, yRotDeg: c.yRotDeg, distanceScale: c.distanceScale } };
      });
      // Only the types listed are sent, so the other thumbnail keeps its settings.
      return send(patch(["UpdateThumbnailCustomizations"], { updateAvatarConfig: { thumbnailCustomizationModels: models } }), p, f);
    }
  }
  // The rest read the live avatar, merge, and write it whole, so nothing else worn is lost.
  let r: Req;
  switch (a) {
    case "wear": case "remove": {
      const list = ids(p, "assetIds", 50), cur = wornAssets(await avatarNow(f));
      const assets = a === "wear" ? [...cur, ...list.filter((x) => !cur.some((c) => c.id === x)).map((x) => ({ id: x }))] : cur.filter((c) => !list.includes(c.id));
      r = patch(["UpdateAssets"], { updateAvatarModel: { assets } });
      break;
    }
    case "body_colors": {
      const c = p.bodyColors;
      if (!isObj(c) || !Object.keys(c).length || !Object.entries(c).every(([k, v]) => COLORS.includes(k) && typeof v === "string" && HEX.test(v))) return bad(`bodyColors must map ${COLORS.join(", ")} to "#RRGGBB".`);
      const now = (await avatarNow(f)).avatarModel?.bodyColors;
      const next = { ...(isObj(now) ? now : {}), ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, "#" + (v as string).replace("#", "").toUpperCase()])) };
      r = patch(["UpdateBodyColors"], { updateAvatarModel: { bodyColors: next } });
      break;
    }
    case "scales": {
      const s = p.scales;
      if (!isObj(s) || !Object.keys(s).length || !Object.entries(s).every(([k, v]) => SCALES.includes(k) && typeof v === "number" && v >= 0 && v <= 2)) return bad(`scales must map ${SCALES.join(", ")} to numbers 0-2 (avatar rules give the real bounds).`);
      const now = (await avatarNow(f)).avatarModel?.scales;
      r = patch(["UpdateScales"], { updateAvatarModel: { scales: { ...(isObj(now) ? now : {}), ...s } } });
      break;
    }
    case "emotes": {
      const e = p.emotes;
      if (!Array.isArray(e) || !e.length || e.length > 8 || !e.every((x) => isObj(x) && Number.isSafeInteger(x.position) && (x.position as number) >= 1 && (x.position as number) <= 8 && Number.isSafeInteger(x.assetId) && (x.assetId as number) >= 0))
        return bad("emotes must be 1-8 {position 1-8, assetId} (assetId 0 empties the slot).");
      const now = (await avatarNow(f)).avatarConfigurations?.emotes;
      const slots = new Map<number, number>();
      for (const x of Array.isArray(now) ? now : []) if (isObj(x) && posInt(x.assetId) && posInt(x.position)) slots.set(x.position as number, x.assetId as number);
      for (const x of e as P[]) if (x.assetId) slots.set(x.position as number, x.assetId as number); else slots.delete(x.position as number);
      // The whole bar in one request: a slot not listed is emptied (Roblox's editor sends the same shape).
      r = patch(["UpdateEmotes"], { updateAvatarConfig: { emoteRequestModels: [...slots].sort((x, y) => x[0] - y[0]).map(([position, assetId]) => ({ assetId, position })) } });
      break;
    }
    default: return unknownAction(a);
  }
  return send(r, p, f);
};

// ── roxtra_outfits ─────────────────────────────────────────────────────────────────────────────────────
const outfitDetails = async (oid: number, f: F) => { const d = await call(GET(`${AV}/v4/outfits/${oid}/details`), f); return isObj(d) ? d : {}; };
/** The outfit fields to write: given assetIds/name, else a snapshot of what is worn now. */
async function outfitModel(p: P, f: F, snapshot: boolean): Promise<P> {
  const m: P = {};
  single({ assetIds: p.assetIds, fromCurrent: p.fromCurrent || undefined }, "assetIds", "fromCurrent");
  const name = optStr(p, "name", 100, 1);
  if (name !== undefined) m.name = name;
  if (p.assetIds !== undefined) m.assets = ids(p, "assetIds", 50).map((x) => ({ id: x }));
  else if (snapshot) {
    const d = await avatarNow(f), am = d.avatarModel ?? {};
    Object.assign(m, { assets: wornAssets(d), bodyColors: am.bodyColors, scale: am.scales, playerAvatarType: am.playerAvatarType });
  }
  return m;
}
const outfits: Handler = async (a, p, f) => {
  switch (a) {
    case "list": return send(GET(`${AV}/v2/avatar/users/${await uidOr(p, f)}/outfits${qs({ paginationToken: cursor(p), outfitType: "Avatar", page: 1, itemsPerPage: clampLimit(p.limit, 50), isEditable: true })}`), p, f);
    case "get": return send(GET(`${AV}/v4/outfits/${id(p, "outfitId")}/details`), p, f);
    case "create": return send(R("POST", `${AV}/v4/outfits/create`, { outfitDefinition: { updateOutfitModel: await outfitModel(p, f, true) } }), p, f);
    case "update": {
      const oid = id(p, "outfitId"), m = await outfitModel(p, f, p.fromCurrent === true);
      // Guess: outfit updateTypes by name, like the avatar ones.
      const types = [m.name !== undefined && "UpdateName", m.assets && "UpdateAssets", m.bodyColors && "UpdateBodyColors", m.scale && "UpdateScales", m.playerAvatarType && "UpdateAvatarType"].filter(Boolean) as string[];
      if (!types.length) return bad("Give name, assetIds or fromCurrent:true.");
      return send(R("PATCH", `${AV}/v4/outfits/${oid}`, { updateTypes: types, outfitDefinition: { updateOutfitModel: m } }), p, f);
    }
    case "delete": return send(R("POST", `${AV}/v1/outfits/${id(p, "outfitId")}/delete`), p, f);
    case "wear": {
      const d = await outfitDetails(id(p, "outfitId"), f), om = isObj(d.outfitModel) ? d.outfitModel : {}, uid = await me(f);
      const all = (Array.isArray(om.assets) ? om.assets as P[] : []).filter((x) => posInt(x.id));
      // Owned parts only: one is-owned read per asset (an outfit holds a few dozen at most).
      const owned = await Promise.all(all.map(async (x) => (await call(GET(`https://inventory.roblox.com/v1/users/${uid}/items/Asset/${x.id}/is-owned`), f)) === true));
      const assets = all.filter((_, i) => owned[i]).map((x) => ({ id: x.id, ...(isObj(x.meta) ? { meta: x.meta } : {}) }));
      const model: P = { assets };
      const types = ["UpdateAssets"];
      if (isObj(om.bodyColors)) { model.bodyColors = om.bodyColors; types.push("UpdateBodyColors"); }
      if (isObj(om.scale)) { model.scales = om.scale; types.push("UpdateScales"); }
      if (om.playerAvatarType === 1 || om.playerAvatarType === 3) { model.playerAvatarType = om.playerAvatarType; types.push("UpdateAvatarType"); }
      const r = patch(types, { updateAvatarModel: model });
      const skipped = all.filter((_, i) => !owned[i]).map((x) => x.id);
      if (p.dryRun === true) return dry(r, { skippedNotOwned: skipped });
      return { ok: true, data: { result: await call(r, f, code2(p)), worn: assets.length, skippedNotOwned: skipped } };
    }
    case "pin_get": return send(GET(`${AV}/v4/outfits/pinned-outfit${qs({ universeId: id(p, "universeId") })}`), p, f);
    case "pin": return send(R("PUT", `${AV}/v4/outfits/pin`, { universeId: String(id(p, "universeId")), outfitId: String(id(p, "outfitId")) }), p, f);
    case "unpin": return send(R("DELETE", `${AV}/v4/outfits/pin`, { universeId: String(id(p, "universeId")), ...(p.outfitId !== undefined ? { outfitId: String(id(p, "outfitId")) } : {}) }), p, f);
    case "looks": single(p, "lookId", "userId"); return send(GET(p.lookId !== undefined ? `${LOOK}/v2/looks/${id(p, "lookId")}` : `${LOOK}/v1/users/${await uidOr(p, f)}/looks${qs({ limit: clampLimit(p.limit, 25, 50), cursor: cursor(p) })}`), p, f);
    case "look_create":
      return send(R("POST", `${LOOK}/v1/looks/create`, { name: str(p, "name", 100), description: optStr(p, "description", 1000) ?? "", assets: ids(p, "assetIds", 50).map((x) => ({ id: x })), lookType: optStr(p, "lookType", 40, 1) ?? "Avatar", ...(p.groupId !== undefined ? { groupId: id(p, "groupId") } : {}) }), p, f);
    case "look_update": {
      const body = { ...(p.name !== undefined ? { name: str(p, "name", 100) } : {}), ...(p.description !== undefined ? { description: str(p, "description", 1000, 0) } : {}) };
      if (!Object.keys(body).length) return bad("Give name or description.");
      return send(R("PATCH", `${LOOK}/v1/looks/${id(p, "lookId")}`, body), p, f);
    }
    case "look_delete": return send(R("DELETE", `${LOOK}/v1/looks/${id(p, "lookId")}`), p, f);
    default: return unknownAction(a);
  }
};

// ── roxtra_profile ─────────────────────────────────────────────────────────────────────────────────────
const TRADE_PRIVACY = ["Undefined", "Disabled", "NoOne", "Friends", "TopFriends", "Following", "Followers", "All"] as const;
const LOGOUT_URL = "https://auth.roblox.com/v2/logoutfromallsessionsandreauthenticate";
/** Logs out every other session. Roblox answers with a fresh login cookie; the saved copy in ROXTRA is refreshed from it. */
async function logoutOthers(p: P, f: F): Promise<RpcResult> {
  // Guess: SecureAuthenticationIntent is optional (OpenAPI marks no field required); without it Roblox may refuse and nothing changes.
  const r = R("POST", LOGOUT_URL, {});
  if (p.dryRun === true) return dry(r, { note: "Signs out every other browser, app and device. This browser gets a new login, which ROXTRA saves again." });
  const before = await me(f);
  await call(r, f, code2(p));
  // Plain fetch: the bridge's guarded fetch aborts once the login cookie changes, which is exactly what just happened.
  const who = await fetch(WHO, { credentials: "include", cache: "no-store" }).then((x) => x.ok ? x.json() : null).catch(() => null) as P | null;
  const now = isObj(who) ? posInt(who.id) : null;
  if (!now) return { ok: false, code: "signed_out", error: "Roblox logged out all other sessions, but this browser is signed out too. Sign in again, then re-save the account in ROXTRA." };
  if (now !== before) return { ok: false, code: "signed_out", error: `Other sessions were logged out, but this browser is now signed in as user ${now}, not ${before}. Check the account before going on.` };
  try {
    const saved = await mcpAccounts.saveCurrentQueued();
    return { ok: true, data: { loggedOutOthers: true, userId: now, resaved: true, account: isObj(saved) ? saved.account : undefined } };
  } catch (e) {
    const locked = isObj(e) && e.code === "locked";
    return { ok: true, data: { loggedOutOthers: true, userId: now, resaved: false,
      note: locked ? "ROXTRA's saved accounts are locked, so the saved copy of this login could not be refreshed. Unlock them, then re-save this account (roxtra_account_save_current): the old saved login no longer works."
        : `The saved copy of this login was not refreshed (${e instanceof Error ? e.message : "save failed"}). Re-save this account; the old saved login no longer works.` } };
  }
}
const profile: Handler = async (a, p, f) => {
  switch (a) {
    case "display_name_check": return send(GET(`${US}/users/${await me(f)}/display-names/validate${qs({ displayName: str(p, "displayName", 20, 3) })}`), p, f);
    case "display_name_set": return send(R("PATCH", `${US}/users/${await me(f)}/display-names`, { newDisplayName: str(p, "displayName", 20, 3) }), p, f);
    case "about_set": return send(R("POST", `${US}/description`, { description: str(p, "description", 1000, 0) }), p, f);
    case "favorite_games": return send(GET(`https://games.roblox.com/v2/users/${await uidOr(p, f)}/favorite/games${qs({ limit: lim(p), cursor: cursor(p) })}`), p, f);
    case "username_history": return send(GET(`${US}/users/${await uidOr(p, f)}/username-history${qs({ limit: lim(p, 10), cursor: cursor(p) })}`), p, f);
    case "badge_dates": {
      const base = `https://badges.roblox.com/v1/users/${await uidOr(p, f)}/badges`;
      return send(GET(p.badgeIds !== undefined ? `${base}/awarded-dates${qs({ badgeIds: ids(p, "badgeIds").join(",") })}` : base + qs({ limit: lim(p), cursor: cursor(p) })), p, f);
    }
    case "theme_get": return send(GET(`https://accountsettings.roblox.com/v1/themes/User/${await me(f)}`), p, f);
    case "theme_set": return send(R("PATCH", `https://accountsettings.roblox.com/v1/themes/User/${await me(f)}`, { themeType: pick(p, "theme", ["Light", "Dark"] as const) }), p, f);
    case "locale_get": return send(GET("https://locale.roblox.com/v1/locales/user-locale"), p, f);
    case "locale_set": {
      const loc = str(p, "locale", 10, 2);
      if (!/^[a-z]{2,3}(_[a-z0-9]{2,4})?$/i.test(loc)) return bad("locale must be a code like en_us.");
      return send(R("POST", "https://locale.roblox.com/v1/locales/set-user-supported-locale", { supportedLocaleCode: loc }), p, f);
    }
    case "promotion_channels": return send(GET("https://accountinformation.roblox.com/v1/promotion-channels?alwaysReturnUrls=true"), p, f);
    case "promotion_channels_set": {
      const body: P = {};
      for (const k of ["facebook", "twitter", "youtube", "twitch", "guilded"]) if (p[k] !== undefined) body[k] = str(p, k, 200, 0);
      if (p.visibility !== undefined) body.promotionChannelsVisibilityPrivacy = pick(p, "visibility", ["NoOne", "Friends", "FriendsAndFollowing", "FriendsFollowingAndFollowers", "AllUsers"] as const);
      if (!Object.keys(body).length) return bad("Give at least one channel or visibility.");
      return send(R("POST", "https://accountinformation.roblox.com/v1/promotion-channels", body), p, f);
    }
    case "privacy_get": return send(GET(`${AP}/user-settings-api/v1/user-settings`), p, f);
    case "privacy_set": {
      const s = p.settings;
      if (!isObj(s) || !Object.keys(s).length || Object.keys(s).length > 20 || !Object.entries(s).every(([k, v]) => /^[a-zA-Z]{1,60}$/.test(k) && (typeof v === "string" ? v.length <= 60 : typeof v === "boolean" || Number.isSafeInteger(v))))
        return bad("settings must map setting names (as privacy_get shows them) to their new values.");
      // Guess: the body is the changed keys in privacy_get's own shape (the request was not captured).
      return send(R("POST", `${AP}/user-settings-api/v1/user-settings`, s), p, f);
    }
    case "trade_privacy_get": return send(GET("https://accountsettings.roblox.com/v1/trade-privacy"), p, f);
    case "trade_privacy_set": return send(R("POST", "https://accountsettings.roblox.com/v1/trade-privacy", { tradePrivacy: TRADE_PRIVACY.indexOf(pick(p, "tradePrivacy", TRADE_PRIVACY.slice(1))) }), p, f);
    // Never recovery codes: only the configuration (which 2-step methods are on).
    case "security_get": return send(GET(`https://twostepverification.roblox.com/v1/users/${await me(f)}/configuration`), p, f);
    case "logout_others": return logoutOthers(p, f);
    default: return unknownAction(a);
  }
};

// ── roxtra_group_settings ──────────────────────────────────────────────────────────────────────────────
/** Typed check, not an approval: the caller names the group it means; a mismatch changes nothing. */
async function nameGuard(g: number, p: P, f: F): Promise<Failure | null> {
  const want = str(p, "expectedGroupName", 100);
  const d = await call(GET(`${GR}/groups/${g}`), f), live = isObj(d) ? d.name : undefined;
  return live === want ? null : { ok: false, code: "target_mismatch", error: `Community ${g} is named ${JSON.stringify(live)}, not ${JSON.stringify(want)}. Nothing was changed.` };
}
/** Live Robux cost from Roblox's own group configuration (creation or a name change). */
async function groupCost(which: "create" | "rename", f: F): Promise<unknown> {
  const d = await call(GET(GROUP_META), f);
  return !isObj(d) ? null : which === "create" ? (isObj(d.groupConfiguration) ? d.groupConfiguration.cost : null) : (isObj(d.groupNameChangeConfiguration) ? d.groupNameChangeConfiguration.cost : null);
}
const LINK_TYPES = ["Facebook", "Twitter", "YouTube", "Twitch", "GooglePlus", "Discord", "RobloxGroup", "Amazon", "Guilded"] as const;
const linkBody = (p: P) => ({ type: pick(p, "linkType", LINK_TYPES), url: str(p, "url", 500), title: str(p, "title", 100) });
const groupSettings: Handler = async (a, p, f) => {
  // Take the staged icon first, even for a dry run or a refusal, so it does not hold a staging slot.
  const file = a === "create_group" || a === "icon" ? await takeFile(p.file) : null;
  if (file && "ok" in file) return file;
  if (a === "pending") return send(GET(`${GR}/user/groups/pending`), p, f);
  if (a === "primary_clear") return send(R("DELETE", `${GR}/user/groups/primary`), p, f);
  if (file && a === "create_group") {
    const name = str(p, "name", 50), uid = await me(f);
    const s: Spend = { uid, kind: "group.create", target: "new", ids: { name }, check: "the communities you own (roxtra_user_groups) and your Robux transactions (roxtra_wallet)." };
    const prior = await priorSpend(s, p, async (job) => {
      const d = await call(GET(`${GR}/users/${uid}/groups/roles`), f);
      const own = (isObj(d) && Array.isArray(d.data) ? d.data : []).find((x) => isObj(x) && isObj(x.group) && x.group.name === job.ids?.name && isObj(x.role) && x.role.rank === 255);
      const groupId = own ? posInt(own.group.id) : null;
      if (!groupId) return null;
      const g = await call(GET(`https://groups.roblox.com/v2/groups${qs({ groupIds: groupId })}`), f), row = isObj(g) && Array.isArray(g.data) ? g.data[0] : null;
      // One minute of slack between this PC's clock and Roblox's.
      return isObj(row) && Date.parse(String(row.created)) >= job.at - 60_000 ? { groupId, name: job.ids?.name } : null;
    });
    if (prior) return prior;
    const live = await groupCost("create", f), g = priceGuard(live, p.expectedPrice, "community creation cost", p.dryRun);
    if (g) return g;
    return pay({ ...s, quote: { cost: live } }, R("POST", `${GR}/groups/create`, undefined, { form: {
      name, description: optStr(p, "description", 1000) ?? "", publicGroup: String(p.publicGroup !== false), buildersClubMembersOnly: "false", Files: [file.blob, file.name] } }), p, f);
  }
  const g = id(p, "groupId"), G = `${GR}/groups/${g}`;
  switch (a) {
    case "shout": return send(R("PATCH", `${G}/status`, { message: str(p, "message", 255, 0) }), p, f);
    case "settings_get": return send(GET(`${G}/settings`), p, f);
    case "settings_set": {
      const body: P = {};
      for (const k of ["isApprovalRequired", "areEnemiesAllowed", "areGroupFundsVisible", "areGroupGamesVisible", "isMemberListVisibleToPublic"]) if (p[k] !== undefined) body[k] = bool(p, k);
      for (const k of ["verificationLevel", "accountTenureRequirement", "slowmode"]) if (p[k] !== undefined) body[k] = Number.isSafeInteger(p[k]) && (p[k] as number) >= 0 ? p[k] : no(`${k} must be a whole number of 0 or more.`);
      if (!Object.keys(body).length) return bad("Give at least one setting.");
      return send(R("PATCH", `${G}/settings`, body), p, f);
    }
    case "description": return send(R("PATCH", `${G}/description`, { description: str(p, "description", 1000, 0) }), p, f);
    case "rename": {
      const name = str(p, "name", 50);
      const s: Spend = { uid: await me(f), kind: "group.rename", target: String(g), ids: { name }, check: "the community's name (roxtra_group_info) and your Robux transactions (roxtra_wallet)." };
      const prior = await priorSpend(s, p, async (job) => {
        const d = await call(GET(G), f);
        return isObj(d) && typeof d.name === "string" && d.name === job.ids?.name ? { groupId: g, name: d.name } : null;
      });
      if (prior) return prior;
      const live = await groupCost("rename", f), guard = priceGuard(live, p.expectedPrice, "name change cost", p.dryRun);
      if (guard) return guard;
      return pay({ ...s, quote: { cost: live } }, R("PATCH", `${G}/name`, { name }), p, f);
    }
    case "icon": return send(R("PATCH", `${GR}/groups/icon${qs({ groupId: g })}`, undefined, { form: { Files: [file!.blob, file!.name] } }), p, f);
    case "social_links": return send(GET(`${G}/social-links`), p, f);
    case "social_link_add": return send(R("POST", `${G}/social-links`, linkBody(p)), p, f);
    case "social_link_update": return send(R("PATCH", `${G}/social-links/${id(p, "linkId")}`, linkBody(p)), p, f);
    case "social_link_delete": return send(R("DELETE", `${G}/social-links/${id(p, "linkId")}`), p, f);
    case "notification_pref": {
      const type = p.notificationType === undefined ? 0 : [0, 1, 2, 3, 4].includes(p.notificationType as number) ? p.notificationType : no("notificationType must be 0-4.");
      return send(R("PATCH", `${G}/notification-preference`, { notificationsEnabled: bool(p, "enabled") ?? no("enabled is required."), type }), p, f);
    }
    case "primary_set": return send(R("POST", `${GR}/user/groups/primary`, { groupId: g }), p, f);
    case "delete_role": return send(R("DELETE", `${G}/rolesets/${id(p, "roleId")}`), p, f);
    case "change_owner": {
      const userId = id(p, "userId");
      if (posInt(p.expectedNewOwnerId) !== userId) return { ok: false, code: "target_mismatch", error: "expectedNewOwnerId must equal userId. Nothing was changed." };
      const guard = await nameGuard(g, p, f);
      if (guard) return guard;
      const roles = await call(GET(`${GR}/users/${userId}/groups/roles`), f);
      if (!(isObj(roles) && Array.isArray(roles.data) && roles.data.some((x) => isObj(x) && isObj(x.group) && x.group.id === g)))
        return { ok: false, code: "target_mismatch", error: `User ${userId} is not a member of community ${g}. Nothing was changed.` };
      return send(R("POST", `${G}/change-owner`, { userId }), p, f);
    }
    case "deactivate": case "claim": {
      const guard = await nameGuard(g, p, f);
      if (guard) return guard;
      return send(R("POST", `${G}/${a === "claim" ? "claim-ownership" : "deactivate"}`), p, f);
    }
    default: return unknownAction(a);
  }
};

// ── roxtra_group_moderation (assign_role / unassign_role run on the node side with an Open Cloud key) ────────────
const groupModeration: Handler = async (a, p, f) => {
  const g = id(p, "groupId"), G = `${GR}/groups/${g}`, page = (max?: number) => qs({ limit: lim(p, 25, max), cursor: cursor(p) });
  const rel = () => pick(p, "relationship", ["allies", "enemies"] as const);
  const relRequests = () => rel() === "allies" ? `${G}/relationships/allies/requests` : no("Only allies have requests: an enemy is set without one. Use relationship allies, or leave requests out.");
  switch (a) {
    case "decline_join":
      single(p, "userId", "userIds");
      return send(p.userIds !== undefined ? R("DELETE", `${G}/join-requests`, { UserIds: ids(p, "userIds") }) : R("DELETE", `${G}/join-requests/users/${id(p, "userId")}`), p, f);
    case "bans": return send(GET(`${G}/bans${page()}`), p, f);
    case "ban": return send(R("POST", `${G}/bans/${id(p, "userId")}`, {}), p, f);
    case "unban": return send(R("DELETE", `${G}/bans/${id(p, "userId")}`), p, f);
    case "keywords": return send(GET(`${G}/blocked-keywords${page()}`), p, f);
    case "keyword_add": return send(R("POST", `${G}/blocked-keywords`, { keywords: str(p, "keyword", 1000), isPrivate: bool(p, "isPrivate") ?? false }), p, f);
    case "keyword_update": return send(R("PATCH", `${G}/blocked-keywords/${id(p, "keywordId")}`, { keyword: str(p, "keyword", 100), isPrivate: bool(p, "isPrivate") ?? false }), p, f);
    case "keyword_delete": return send(R("DELETE", `${G}/blocked-keywords/${id(p, "keywordId")}`), p, f);
    case "forums": return send(GET(`${G}/forums${qs({ archived: bool(p, "archived") ?? false, limit: lim(p, 25, 25), cursor: cursor(p) })}`), p, f);
    case "forum_posts": {
      const base = `${G}/forums/${pid(p, "categoryId")}/posts${p.pinned === true ? "/pinned" : ""}`;
      return send(GET(base + qs({ includeCommentCount: true, limit: lim(p, 25, 25), cursor: cursor(p) })), p, f);
    }
    case "forum_comments": return send(GET(`${G}/forums/${pid(p, "categoryId")}/posts/${pid(p, "postId")}/comments${page(25)}`), p, f);
    case "announcements": return send(GET(`${G}/announcements${page(25)}`), p, f);
    case "announcement_draft": return send(R("POST", `${G}/announcements/drafts`, { title: str(p, "title", 200), content: str(p, "content", 10000) }), p, f);
    case "announcement_publish": return send(R("POST", `${G}/announcements/drafts/${pid(p, "draftId")}/publish${qs({ sendNotifications: bool(p, "sendNotifications") ?? false })}`), p, f);
    case "announcement_update": return send(R("PATCH", `${G}/announcements/${pid(p, "announcementId")}`, { title: str(p, "title", 200), content: str(p, "content", 10000) }), p, f);
    case "announcement_delete": return send(R("DELETE", `${G}/announcements/${pid(p, "announcementId")}`), p, f);
    case "relationships":
      return send(GET(`${p.requests === true ? relRequests() : `${G}/relationships/${rel()}`}${qs({ StartRowIndex: nat(p, "startIndex"), MaxRows: clampLimit(p.limit, 50) })}`), p, f);
    case "relationship_request": return send(R("POST", `${G}/relationships/${rel()}/${id(p, "otherGroupId")}`), p, f);
    case "relationship_accept": return send(R("POST", `${relRequests()}/${id(p, "otherGroupId")}`), p, f);
    case "relationship_decline": return send(R("DELETE", `${relRequests()}/${id(p, "otherGroupId")}`), p, f);
    case "relationship_remove": return send(R("DELETE", `${G}/relationships/${rel()}/${id(p, "otherGroupId")}`), p, f);
    default: return unknownAction(a);
  }
};

const OPS: Record<string, Handler> = {
  "social.friends": friends, "social.messages": messages, "social.play": play, "social.avatar": avatar, "social.outfits": outfits,
  "social.profile": profile, "social.group_settings": groupSettings, "social.group_moderation": groupModeration,
};
