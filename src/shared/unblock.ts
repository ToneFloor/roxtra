// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-257.js:50-183 (blocked-list reading), 291-347 (unblock run + re-check), 739-742 (constants); endpoints src/main-1.js:203081-203098
// Bulk unblock logic: tolerant parsing of the blocked-users response, paging, the one-at-a-time run with 429 backoff, and
// the re-read that tells which people really are unblocked. Pure: network and clock are injected (unit tested).
// Endpoints (both apis.roblox.com, cookie auth):
//   GET  /user-blocking-api/v1/users/get-blocked-users?count=&cursor=     [SRC zod: response record<string, unknown>; shape UNVERIFIED live]
//   POST /user-blocking-api/v1/users/{userId}/unblock-user                 [SRC zod: no body, response {}]

export const PAGE_SIZE = 50;       // j
export const MAX_PAGES = 20;       // G
export const DELAY_MS = 400;       // te: pause between two unblocks

/** Positive safe integers from an array of ids or of `{ userId | id }` objects; null when it is not an array. */
export function parseIds(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const out: number[] = [];
  for (const x of v) {
    const raw = typeof x === "object" && x !== null ? ((x as { userId?: unknown }).userId ?? (x as { id?: unknown }).id) : x;
    const n = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
    if (typeof n === "number" && Number.isSafeInteger(n) && n > 0) out.push(n);
  }
  return out;
}

/**
 * One page of the blocked list. Roblox's field names are not documented, so every spelling RoGold accepts is accepted here:
 * ids under blockedUserIds / blockedUsers (also inside `data`), or `data` itself being the array; next cursor under
 * cursor / nextPageCursor / nextCursor. Null = not a recognisable page.
 */
export function parseBlockedPage(resp: unknown): { ids: number[]; cursor: string | null } | null {
  if (typeof resp !== "object" || resp === null) return null;
  const t = resp as Record<string, unknown>;
  const inner = typeof t.data === "object" && t.data !== null && !Array.isArray(t.data) ? (t.data as Record<string, unknown>) : null;
  for (const s of [inner, t]) {
    if (!s) continue;
    const raw = s.blockedUserIds ?? s.blockedUsers ?? s.data;
    if (!Array.isArray(raw)) continue;
    const ids = parseIds(raw);
    if (!ids || ids.length !== raw.length) return null;
    const c = s.cursor ?? s.nextPageCursor ?? s.nextCursor ?? t.cursor ?? t.nextPageCursor ?? t.nextCursor;
    if (c != null && typeof c !== "string") return null;
    return { ids, cursor: c || null };
  }
  return null;
}

export type BlockedList = { ids: number[]; complete: boolean };
/** b: read the whole list (page by page, up to maxPages). Null when the very first page is unreadable; `complete:false` when later pages fail or the cap is hit. */
export async function readBlockedList(fetchPage: (cursor: string) => Promise<unknown>, maxPages = MAX_PAGES): Promise<BlockedList | null> {
  const seen = new Set<number>(); const order: number[] = [];
  const cursors = new Set<string>();
  let cursor = "";
  for (let n = 0; n < maxPages; n++) {
    let page: ReturnType<typeof parseBlockedPage> = null;
    try { page = parseBlockedPage(await fetchPage(cursor)); } catch { page = null; }
    if (!page) return n === 0 ? null : { ids: order, complete: false };
    for (const id of page.ids) if (!seen.has(id)) { seen.add(id); order.push(id); }
    if (!page.cursor) return { ids: order, complete: true };
    if (cursors.has(page.cursor)) break;
    cursors.add(page.cursor);
    cursor = page.cursor;
  }
  return { ids: order, complete: false };
}

/** g: after a run, who is gone from the list and who is still on it. Null when the re-read was incomplete (nothing can be claimed). */
export function diffAfter(requested: number[], after: BlockedList | null): { unblocked: number[]; stillBlocked: number[] } | null {
  if (!after || !after.complete) return null;
  const now = new Set(after.ids);
  return { unblocked: requested.filter((id) => !now.has(id)), stillBlocked: requested.filter((id) => now.has(id)) };
}

/** The exact people a confirmation lists / a run acts on: selected ids that are really on the list, in list order. */
export function resolveSelection<T extends { id: number }>(list: T[], selected: Iterable<number>): T[] {
  const sel = new Set(selected);
  return list.filter((p) => sel.has(p.id));
}

export type ItemStatus = "waiting" | "working" | "done" | "failed" | "skipped";
export type RunResult = { done: number[]; failed: { id: number; status: number }[]; skipped: number[] };
type StatusError = { status?: number; retryAfter?: number };

/**
 * Unblocks one person at a time. Waits `delayMs` between people, backs off on 429 (Retry-After seconds when given, else
 * 2 s doubling) up to `maxRetries` times per person, and skips the rest on 401/403 (logged out / refused).
 * `act` and `sleep` are injected so this runs without a network. `onStatus` drives the live status.
 */
export async function runBulkUnblock(
  ids: number[],
  act: (id: number) => Promise<unknown>,
  o: { delayMs?: number; maxRetries?: number; sleep?: (ms: number) => Promise<void>; canContinue?: () => Promise<boolean>; onStatus?: (id: number, s: ItemStatus, info?: string) => void } = {},
): Promise<RunResult> {
  const delayMs = o.delayMs ?? DELAY_MS, maxRetries = o.maxRetries ?? 4;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const list = [...new Set(ids)];
  const res: RunResult = { done: [], failed: [], skipped: [] };
  for (const id of list) o.onStatus?.(id, "waiting");
  let aborted = false, first = true;
  for (const id of list) {
    if (aborted) { res.skipped.push(id); o.onStatus?.(id, "skipped"); continue; }
    if (!first) await sleep(delayMs);
    first = false;
    o.onStatus?.(id, "working");
    for (let attempt = 0; ; attempt++) {
      if (o.canContinue && !await o.canContinue()) {
        aborted = true; res.skipped.push(id); o.onStatus?.(id, "skipped"); break;
      }
      try { await act(id); res.done.push(id); o.onStatus?.(id, "done"); break; }
      catch (e) {
        const st = (e as StatusError)?.status ?? 0;
        if (st === 429 && attempt < maxRetries) {
          const ra = (e as StatusError).retryAfter ?? 0;
          const wait = ra > 0 ? ra * 1000 : 2000 * 2 ** attempt;
          o.onStatus?.(id, "working", `Roblox asked to slow down, waiting ${Math.round(wait / 1000)} s`);
          await sleep(wait);
          continue;
        }
        res.failed.push({ id, status: st }); o.onStatus?.(id, "failed", st ? `error ${st}` : "failed");
        if (st === 401 || st === 403) aborted = true;
        break;
      }
    }
  }
  return res;
}
