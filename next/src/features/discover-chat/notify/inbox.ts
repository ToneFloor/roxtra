// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. (inbox notifications and their wording)
// New messages: when the inbox is worth reading and what in it is new. No chrome.*, no network.
import { isObj } from "../lists/clean";
import { oneLine } from "../messages/plain";
import { noteId, posInt, rowsOf, type Note } from "./model";

const API = "https://privatemessages.roblox.com/v1/messages";
export const INBOX = `${API}?messageTab=inbox&pageNumber=0&pageSize=20`, UNREAD = `${API}/unread/count`, MAX_SEEN_MSG = 200, ROBLOX = 1;
export type Msg = { id: number; subject: string; body: string; senderId: number; sender: string; display: string; isRead: boolean; isSystem: boolean };
export type MsgState = { ready: boolean; count: number; seen: number[]; wake: number };
export const EMPTY_MSG: MsgState = { ready: false, count: -1, seen: [], wake: 0 };
export function readMsgState(v: unknown): MsgState {
  const s = isObj(v) ? v : {}, seen = s["seen"];
  return { ready: s["ready"] === true, count: typeof s["count"] === "number" ? s["count"] : -1, seen: Array.isArray(seen) ? seen.map(posInt).filter(Boolean) : [], wake: typeof s["wake"] === "number" ? s["wake"] : 0 };
}

export const plainText = (v: unknown, max = 180): string => oneLine(v, max);
export function parseInbox(v: unknown): Msg[] | null {
  const str = (x: unknown) => typeof x === "string" ? x : "";
  return rowsOf(v, "collection")?.flatMap((m) => {
    const id = posInt(m["id"]), s = isObj(m["sender"]) ? m["sender"] : {};
    return id ? [{ id, subject: oneLine(m["subject"], 120), body: plainText(m["body"]), senderId: posInt(s["id"]), sender: str(s["name"]), display: str(s["displayName"]), isRead: m["isRead"] === true, isSystem: m["isSystemMessage"] === true }] : [];
  }) ?? null;
}
/** Roblox's own message about a trade: the trade alerts already say it. */
export const isTradeSystem = (m: Msg): boolean => m.isSystem && m.senderId === ROBLOX && /\btrade\b/i.test(m.subject);

/** Until there is a baseline, when the unread count rose, and every 6th time while something is unread. */
export const needsInbox = (s: MsgState, count: number, wake: number, every = 6): boolean => !s.ready || (count > 0 && (count > s.count || wake % every === 0));
/** The first look only remembers what is there. */
export function newMessages(s: MsgState, inbox: readonly Msg[], skipTrades: boolean): { fresh: Msg[]; seen: number[] } {
  return { fresh: s.ready ? inbox.filter((m) => !m.isRead && !s.seen.includes(m.id) && !(skipTrades && isTradeSystem(m))) : [], seen: [...new Set([...inbox.map((m) => m.id), ...s.seen])].slice(0, MAX_SEEN_MSG) };
}
export function messageNote(m: Msg, now: number): Note {
  const who = m.isSystem ? "Roblox" : m.display && m.sender && m.display !== m.sender ? `${m.display} (@${m.sender})` : m.display || m.sender || "someone";
  return { id: noteId("pm", m.id, now), title: `Message from ${who}`, message: [m.subject, m.body].filter(Boolean).join(" - ") || "New message" };
}
