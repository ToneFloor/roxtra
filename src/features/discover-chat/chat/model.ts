// "Mark all as read" in the chat: Roblox's addresses and answers, when to stop looking, the batches, and what may be said at the end. No page, no network.
import { isObj } from "../lists/clean";

const API = "https://apis.roblox.com/platform-chat-api/v1";
export const metaUrl = `${API}/get-conversation-metadata`, markUrl = `${API}/mark-conversations`;
export const listUrl = (cursor: string | null): string => `${API}/get-user-conversations?include_user_data=true${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}&pageSize=20`;

/** 500 chats: weeks of a busy account, and at a second a page still under half a minute. */
export const MAX_PAGES = 25;
/** Half a page of the list: a lost answer leaves few chats in doubt. */
export const MARK_BATCH = 10;
const PAUSE = 300, MAX_ID = 300;

/** `unread`: chat id to its unread messages, in Roblox's order. */
export type ChatPage = { unread: Map<string, number>; next: string | null };
/** `all`: no unread chat can have been missed. */
export type Unread = { ids: string[]; all: boolean };
export type Marked = { done: number; total: number; end: "all" | "stopped" | "refused" | "unknown"; error?: unknown };
export type MarkBody = { conversation_ids: string[] };

const fields = (v: unknown): Record<string, unknown> => isObj(v) ? v : {};

/** One pair for a chat with something unread, none for anything else in the list. */
function unreadIn(chat: unknown): [id: string, messages: number][] {
  const { id, unread_message_count: messages } = fields(chat);
  if (typeof id !== "string" || id === "" || id.length > MAX_ID) return [];
  return typeof messages === "number" && messages > 0 ? [[id, messages]] : [];
}

export function readPage(v: unknown): ChatPage {
  const { conversations: chats, next_cursor: more } = fields(v);
  return {
    unread: new Map(Array.isArray(chats) ? chats.flatMap(unreadIn) : []),
    next: typeof more === "string" ? more || null : null,
  };
}

/** Unread messages, not chats. */
export function readTotal(v: unknown): number | null {
  const { global_unread_message_count: messages } = fields(v);
  if (typeof messages !== "number" || messages < 0) return null;
  return Number.isFinite(messages) ? messages : null;
}

export async function findUnread(ask: (cursor: string | null) => Promise<unknown>, total: number | null): Promise<Unread> {
  const chats: ChatPage["unread"] = new Map(), asked = new Set<string | null>();
  let cursor: string | null = null, missing = total ?? Infinity, all = false;
  do {
    asked.add(cursor);
    const answer = await ask(cursor);
    if (!Array.isArray(fields(answer)["conversations"])) throw new Error("Roblox sent no chat list");
    const page = readPage(answer);
    page.unread.forEach((messages, id) => {
      missing -= messages - (chats.get(id) ?? 0); // on two pages: only the difference is new
      chats.set(id, messages);
    });
    cursor = page.next;
    all = cursor === null || missing <= 0;
  } while (!all && asked.size < MAX_PAGES && !asked.has(cursor)); // asked before: the list goes in circles
  return { ids: [...chats.keys()], all };
}

export function markBodies(ids: readonly string[]): MarkBody[] {
  const left = [...new Set(ids)], bodies: MarkBody[] = [];
  while (left.length) bodies.push({ conversation_ids: left.splice(0, MARK_BATCH) });
  return bodies;
}

export type MarkSteps = {
  send(body: MarkBody): Promise<unknown>;
  /** True: nothing more may be sent. */
  stop(): boolean;
  pause(ms: number): Promise<unknown>;
  /** After each batch that Roblox took. */
  step?(done: number, total: number): void;
  /** The failed request may have worked all the same. */
  mayHaveWorked?(e: unknown): boolean;
};

function endAfter(error: unknown, o: MarkSteps): Marked["end"] {
  if (o.mayHaveWorked?.(error)) return "unknown";
  return o.stop() ? "stopped" : "refused"; // stopped: it was dropped while it still waited for its turn
}

export async function markAll(ids: readonly string[], o: MarkSteps): Promise<Marked> {
  const waiting = markBodies(ids), run: Marked = { done: 0, total: new Set(ids).size, end: "all" };
  for (let body = waiting.shift(); body; body = waiting.shift()) {
    if (o.stop()) return { ...run, end: "stopped" };
    try {
      await o.send(body);
    } catch (error) {
      return { ...run, end: endAfter(error, o), error };
    }
    run.done += body.conversation_ids.length;
    o.step?.(run.done, run.total);
    if (waiting.length) await o.pause(PAUSE);
  }
  return run;
}

/** A few words, for a narrow header. Never more than what really happened. */
export function markedText({ done, total, end }: Marked, all: boolean): string {
  const part = `${done} of ${total}`;
  if (end === "unknown") return `${part}, check the rest`;
  if (end === "stopped") return `Stopped, ${part}`;
  if (end === "refused") return done ? `${part} marked` : "Couldn't mark them";
  if (!total) return all ? "Nothing unread" : "Newest: none unread";
  return all ? "All read" : `Newest ${done} marked`;
}
