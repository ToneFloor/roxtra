// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. (platform-chat-api endpoints, "Mark all as read")
// Chat "Mark all as read": what is unread and in which steps it is marked. No DOM, no network.
import { isObj } from "../lists/clean";

const API = "https://apis.roblox.com/platform-chat-api/v1";
export const PAGE_SIZE = 20, MAX_PAGES = 15, MARK_BATCH = 20, MARK_GAP_MS = 300; // 300 chats: the unread ones are the recent ones, on top
export const metaUrl = `${API}/get-conversation-metadata`, markUrl = `${API}/mark-conversations`;
export const listUrl = (cursor: string | null): string =>
  `${API}/get-user-conversations?include_user_data=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}&pageSize=${PAGE_SIZE}`;

export type ChatPage = { unread: Map<string, number>; next: string | null };
export function readPage(v: unknown): ChatPage {
  const r = isObj(v) ? v : {}, unread = new Map<string, number>(), next = r["next_cursor"];
  for (const c of Array.isArray(r["conversations"]) ? r["conversations"] : []) {
    if (!isObj(c)) continue;
    const id = c["id"], n = c["unread_message_count"];
    if (typeof id === "string" && id && id.length <= 200 && typeof n === "number" && n > 0) unread.set(id, n);
  }
  return { unread, next: typeof next === "string" && next ? next : null };
}
/** An answer without a list of chats is an error, never "nothing unread". */
export const isPage = (v: unknown): boolean => isObj(v) && Array.isArray(v["conversations"]);

/** All unread messages of the account, or null when the answer does not say. */
export function readTotal(v: unknown): number | null {
  const n = isObj(v) ? v["global_unread_message_count"] : null;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}

export type Unread = { ids: string[]; /** false: the page limit or a repeated page ended it first, older chats were not looked at. */ all: boolean };
/** Reads pages until every unread message is found, the list ends or a cursor comes back twice. */
export async function findUnread(page: (cursor: string | null) => Promise<unknown>, total: number | null): Promise<Unread> {
  const found = new Map<string, number>(), seen = new Set<string>();
  let cursor: string | null = null, sum = 0;
  for (let i = 0; i < MAX_PAGES; i++) {
    const answer = await page(cursor);
    if (!isPage(answer)) throw new Error("Roblox's chat list could not be read");
    const p: ChatPage = readPage(answer);
    for (const [id, n] of p.unread) { sum += n - (found.get(id) ?? 0); found.set(id, n); }
    if ((total !== null && sum >= total) || !p.next) return { ids: [...found.keys()], all: true };
    if (seen.has(p.next)) break; // the same page again: what comes after it was not seen
    seen.add(p.next);
    cursor = p.next;
  }
  return { ids: [...found.keys()], all: false };
}

export function markBodies(ids: readonly string[]): { conversation_ids: string[] }[] {
  const one = [...new Set(ids)];
  return Array.from({ length: Math.ceil(one.length / MARK_BATCH) }, (_, i) => ({ conversation_ids: one.slice(i * MARK_BATCH, (i + 1) * MARK_BATCH) }));
}

export type Marked = { done: number; total: number; end: "all" | "stopped" | "refused" | "unknown"; error?: unknown };
/** Sends the batches one after the other. `stop` is asked before every request; the first failure ends it, and `done` counts only what Roblox took. */
export async function markAll(ids: readonly string[], o: { send(body: { conversation_ids: string[] }): Promise<unknown>; stop(): boolean; pause(ms: number): Promise<unknown>; step?(done: number, total: number): void; mayHaveWorked?(e: unknown): boolean }): Promise<Marked> {
  const bodies = markBodies(ids), total = bodies.reduce((n, b) => n + b.conversation_ids.length, 0);
  let done = 0;
  for (const body of bodies) {
    if (done) await o.pause(MARK_GAP_MS);
    if (o.stop()) return { done, total, end: "stopped" };
    try { await o.send(body); } catch (error) { return { done, total, end: o.mayHaveWorked?.(error) ? "unknown" : o.stop() ? "stopped" : "refused", error }; }
    done += body.conversation_ids.length;
    o.step?.(done, total);
  }
  return { done, total, end: "all" };
}

/** What the button says afterwards. Never more than what really happened. */
export function markedText(m: Marked, all: boolean): string {
  if (!m.total) return all ? "Nothing unread" : "Only the newest checked";
  if (m.end === "all") return all ? "All read" : `${m.done} marked, only the newest checked`;
  if (m.end === "unknown") return `${m.done} of ${m.total} marked, check the rest`;
  return m.done || m.end === "stopped" ? `${m.done} of ${m.total} marked` : "Could not mark";
}
