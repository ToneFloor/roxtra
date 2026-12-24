// New messages: when the inbox is worth reading, which messages in it are new, and what the pop-up says. Pure.
import { isObj } from "../lists/clean";
import { noteId, plain, posInt, rowsOf, type Note } from "./model";
import { oneLine } from "./plain";

const API = "https://privatemessages.roblox.com/v1/messages";
export const UNREAD = `${API}/unread/count`, INBOX = `${API}?messageTab=inbox&pageNumber=0&pageSize=20`;
export const MAX_SEEN_MSG = 200; // ten pages
const LOOK_EVERY = 5; // checks, so about 25 minutes
const ROBLOX = 1; // Roblox's own account

export type Msg = { id: number; subject: string; body: string; /** 0: not known. */ senderId: number; /** Username or "". */ sender: string; /** Display name or "". */ display: string; isRead: boolean; isSystem: boolean };
/** `count` -1: none yet. `seen`: newest first. `wake`: number of the check. */
export type MsgState = { ready: boolean; count: number; seen: number[]; wake: number };
export const EMPTY_MSG: MsgState = { ready: false, count: -1, seen: [], wake: 0 };

const whole = (v: unknown, other: number): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : other);
const remember = (ids: readonly number[]): number[] => [...new Set(ids)].slice(0, MAX_SEEN_MSG);

export function readMsgState(v: unknown): MsgState {
  const s: Record<string, unknown> = isObj(v) ? v : {}, seen: unknown[] = Array.isArray(s["seen"]) ? s["seen"] : [];
  return { ready: s["ready"] === true, count: whole(s["count"], EMPTY_MSG.count), seen: remember(seen.map((id) => posInt(id)).filter(Boolean)), wake: whole(s["wake"], EMPTY_MSG.wake) };
}

/** null: not an inbox answer. */
export function parseInbox(v: unknown): Msg[] | null {
  const rows: Record<string, unknown>[] | null = rowsOf(v, "collection");
  return rows && rows.flatMap((r) => {
    const id = posInt(r["id"]), from: Record<string, unknown> = isObj(r["sender"]) ? r["sender"] : {};
    return id ? [{ id, subject: oneLine(r["subject"], 100), body: oneLine(r["body"], 200), senderId: posInt(from["id"]), sender: plain(from["name"], 50), display: plain(from["displayName"], 50), isRead: r["isRead"] === true, isSystem: r["isSystemMessage"] === true }] : [];
  });
}

/** Roblox's own message about a trade. A player who writes "trade" is not meant. */
export function isTradeSystem({ isSystem, senderId, subject }: Msg): boolean {
  if (!isSystem || senderId !== ROBLOX) return false;
  return subject.toLowerCase().split(/\W+/).includes("trade");
}

export function needsInbox(s: MsgState, count: number, wake: number): boolean {
  if (!s.ready) return true;
  // now and then without a rise: one message read while another came leaves the count the same
  const rose = count > s.count, due = wake % LOOK_EVERY === 0;
  return (rose || due) && count > 0;
}

export function newMessages(s: MsgState, inbox: readonly Msg[], skipTrades: boolean): { fresh: Msg[]; seen: number[] } {
  const old = new Set(s.seen), page = new Map<number, Msg>();
  for (const m of inbox) if (!page.has(m.id)) page.set(m.id, m);
  const seen = remember([...page.keys(), ...old]);
  if (!s.ready) return { fresh: [], seen };
  for (const id of old) page.delete(id);
  const unread = [...page.values()].filter((m) => !m.isRead);
  return { fresh: skipTrades ? unread.filter((m) => !isTradeSystem(m)) : unread, seen };
}

function senderOf(m: Msg): string {
  if (m.isSystem) return "Roblox";
  const names = [...new Set([m.display, m.sender])].filter(Boolean);
  return names.length === 2 ? `${names[0]} (@${names[1]})` : names[0] ?? "A Roblox user";
}
export function messageNote(m: Msg, now: number): Note {
  const { subject, body } = m, message = subject && body ? `${subject} – ${body}` : subject || body || "The message has no text.";
  return { id: noteId("pm", m.id, now), title: `${senderOf(m)} sent you a message`, message };
}
