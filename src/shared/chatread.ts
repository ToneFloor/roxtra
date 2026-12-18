// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:39306-39420 (platform-chat-api endpoint schemas: get-user-conversations, mark-conversations), 39866-39876 (R$e: one mark-conversations call with the ids), 154047-154075 (Mark all as read: unread ids from the loaded list plus older pages)
// Chat "Mark all as read": pure logic (no DOM, no network). Unit tested in test/unit/chatread.test.mjs.
// Checked against Roblox's own chat bundle (js.rbxcdn.com ...-ReactChat.js, 2026-12-15 build) on 2026-12-17:
//  - list:  GET  apis.roblox.com/platform-chat-api/v1/get-user-conversations?include_user_data=true&cursor=..&pageSize=20
//           -> { conversations: [{ id, unread_message_count, ... }], next_cursor }  ("" or missing = last page)
//  - total: GET  apis.roblox.com/platform-chat-api/v1/get-conversation-metadata -> { global_unread_message_count }
//  - mark:  POST apis.roblox.com/platform-chat-api/v1/mark-conversations { conversation_ids: [...] }  (Roblox marks one id per
//           opened chat; RoGold sends all ids in one call)

export const CHAT_API = "https://apis.roblox.com/platform-chat-api/v1";
export const PAGE_SIZE = 20; // what Roblox's own chat asks for
export const MAX_PAGES = 15; // 300 conversations: unread ones are the recently updated, at the top
export const MARK_BATCH = 20; // ids per mark-conversations call
export const MARK_GAP_MS = 300; // pause between mark calls (429s also back off in api.ts)

export const listUrl = (cursor: string | null): string =>
  `${CHAT_API}/get-user-conversations?include_user_data=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}&pageSize=${PAGE_SIZE}`;
export const metaUrl = `${CHAT_API}/get-conversation-metadata`;
export const markUrl = `${CHAT_API}/mark-conversations`;

export type Page = { unread: Map<string, number>; next: string | null };
/** One get-user-conversations answer -> unread conversation ids (with their counts) and the next cursor. */
export function readPage(resp: unknown): Page {
  const unread = new Map<string, number>();
  const r = resp as { conversations?: unknown; next_cursor?: unknown } | null;
  if (r && Array.isArray(r.conversations)) {
    for (const c of r.conversations as Record<string, unknown>[]) {
      const n = c?.unread_message_count;
      if (typeof c?.id === "string" && c.id && c.id.length <= 200 && typeof n === "number" && n > 0) unread.set(c.id, n);
    }
  }
  const next = typeof r?.next_cursor === "string" && r.next_cursor ? r.next_cursor : null;
  return { unread, next };
}

/** `get-conversation-metadata` -> total unread messages, or null when absent. */
export function readTotal(resp: unknown): number | null {
  const v = (resp as { global_unread_message_count?: unknown } | null)?.global_unread_message_count;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

/** Walk pages with `fetchPage` until the unread messages found reach `total` (when known), the list ends, a cursor repeats or
 *  MAX_PAGES is reached. Returns the unread ids in list order. */
export async function collectUnread(fetchPage: (cursor: string | null) => Promise<unknown>, total: number | null): Promise<string[]> {
  const found = new Map<string, number>();
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const p = readPage(await fetchPage(cursor));
    for (const [id, n] of p.unread) found.set(id, n);
    if (total !== null && [...found.values()].reduce((a, b) => a + b, 0) >= total) break;
    if (!p.next || seen.has(p.next)) break;
    seen.add(p.next);
    cursor = p.next;
  }
  return [...found.keys()];
}

/** Request bodies for marking `ids` read, MARK_BATCH per call. */
export function markBodies(ids: readonly string[]): { conversation_ids: string[] }[] {
  const out: { conversation_ids: string[] }[] = [];
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += MARK_BATCH) out.push({ conversation_ids: uniq.slice(i, i + MARK_BATCH) });
  return out;
}
