// roxtra_messages: chat, the inbox, and both lists of notifications. Reading never marks anything as read.
import { clampLimit, isObj, type Obj, qs } from "../../worker/value";
import { cursor, ids, maybeId, oneOf, single, text, whole } from "../args";
import { call, calls, idOf, me, type Req, req, sent, stop, type Tools, wrong } from "../kit";

const CHAT = "https://apis.roblox.com/platform-chat-api/v1", PM = "https://privatemessages.roblox.com/v1", NOTES = "https://notifications.roblox.com/v2/stream-notifications";
const creator = (uid: number): string => `https://apis.roblox.com/creator-notifications/v1/creator-stream-notifications/users/${uid}/notifications`;
const isChat = (v: unknown): v is string => typeof v === "string" && /^[\w:.-]{1,200}$/.test(v);
const chatId = (p: Obj): string => isChat(p.conversationId) ? p.conversationId : wrong("conversationId must be a conversation id from chats.");
/** 8: the list behind Creator Hub's bell. 7 is the only other number Roblox takes. */
const channel = (p: Obj): number => p.channel === undefined ? 8 : p.channel === 7 || p.channel === 8 ? p.channel : wrong("channel must be 8 (Creator Hub's notification list) or 7.");
/** Roblox refuses longer lists of ids. */
const twenties = <T>(list: readonly T[]): T[][] => Array.from({ length: Math.ceil(list.length / 20) }, (_, i) => list.slice(i * 20, i * 20 + 20));
const TABS = { inbox: "Inbox", sent: "Sent", news: "", archive: "Archive" } as const;
const MARKS = { read: "mark-read", unread: "mark-unread", archive: "archive", unarchive: "unarchive" } as const;

export const messages: Tools[string] = {
  chats: call((p) => req("GET", `${CHAT}/get-user-conversations${qs({ include_user_data: true, cursor: cursor(p), pageSize: 20 })}`)),
  chat_unread: call(() => req("GET", `${CHAT}/get-conversation-metadata`)),
  chat_mark_read: calls((p) => {
    const list = p.conversationIds;
    if (!Array.isArray(list) || !list.length || list.length > 100 || !list.every(isChat)) wrong("conversationIds must be 1-100 conversation ids.");
    return twenties([...new Set(list as string[])]).map((conversation_ids) => req("POST", `${CHAT}/mark-conversations`, { conversation_ids }));
  }, (p) => ({ marked: (p.conversationIds as unknown[]).length })),
  chat_messages: call((p) => req("GET", `${CHAT}/get-conversation-messages${qs({ conversation_id: chatId(p), pageSize: clampLimit(p.limit, 20, 50), cursor: cursor(p) })}`)),
  async chat_send(p, f) {
    single(p, "conversationId", "userId");
    const content = text(p, "content", 1000), write = (id: string): Req => req("POST", `${CHAT}/send-messages`, { conversation_id: id, messages: [{ content }] });
    const open = p.conversationId === undefined ? req("POST", `${CHAT}/create-conversations`, { conversations: [{ type: "one_to_one", participant_user_ids: [idOf(p, "userId")] }], include_user_data: true }) : null;
    if (p.dryRun === true) return { dryRun: true, requests: open ? [open, write("<id from create-conversations>")] : [write(chatId(p))] };
    let id: string;
    if (open) {
      const d = await sent(open, p, f), c: unknown = isObj(d) && Array.isArray(d.conversations) ? d.conversations[0] : null;
      id = isObj(c) && isChat(c.id) ? c.id : stop("error", "Roblox did not return a conversation id. Nothing was sent.", d);
    } else id = chatId(p);
    return { conversationId: id, result: await sent(write(id), p, f) };
  },
  inbox: call((p) => {
    const tab = p.tab === undefined ? "inbox" : oneOf(p, "tab", ["inbox", "sent", "news", "archive"] as const), page = maybeId(p, "page") ?? 1;
    return req("GET", tab === "news" ? `${PM}/announcements` : `${PM}/messages${qs({ messageTab: TABS[tab], pageNumber: page - 1, pageSize: 20 })}`);
  }),
  inbox_get: call((p) => req("GET", `${PM}/messages/${idOf(p, "messageId")}`)),
  inbox_mark: calls((p) => {
    const mark = oneOf(p, "mark", ["read", "unread", "archive", "unarchive"] as const);
    return twenties(ids(p, "messageIds", 200)).map((messageIds) => req("POST", `${PM}/messages/${MARKS[mark]}`, { messageIds }));
  }, (p, all) => ({ mark: p.mark, sent: (p.messageIds as unknown[]).length, failedMessages: all.flatMap((d) => isObj(d) && Array.isArray(d.failedMessages) ? d.failedMessages as unknown[] : []) })),
  notifications: call((p) => req("GET", `${NOTES}/get-recent${qs({ startIndex: p.startIndex === undefined ? 0 : whole(p, "startIndex"), max: clampLimit(p.limit, 10, 50) })}`)),
  notifications_unread: call(() => req("GET", `${NOTES}/unread-count`)),
  notifications_clear: call(() => req("POST", `${NOTES}/clear-unread`)),
  creator_notifications: call(async (p, f) => { const n = channel(p); return req("GET", creator(await me(f)) + qs({ notificationChannel: n, count: clampLimit(p.limit, 20, 50), cursor: cursor(p) })); }),
  creator_notifications_read: call(async (p, f) => { const n = channel(p); return req("PUT", creator(await me(f)), { "notification-channel": n }); }),
};
