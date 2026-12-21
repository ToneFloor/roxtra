// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
// Bulk unblock, the thinking part: reading the blocked list, unblocking one person at a time, and what may be claimed afterwards.
import { id, obj } from "../parse.shared";

export const PAGE_SIZE = 50, DELAY_MS = 400;
/** 10,000 people. A list that goes in circles stops earlier. */
export const MAX_PAGES = 200;

const idsIn = (list: readonly unknown[]): number[] => list.flatMap((x) => id(obj(x) ? obj(x)?.["userId"] ?? obj(x)?.["id"] : x) ?? []);
/** User ids from a list of ids or people; null when it is no list. */
export const parseIds = (v: unknown): number[] | null => Array.isArray(v) ? idsIn(v) : null;
export type BlockedPage = { ids: number[]; cursor: string | null };
/** One page of the list. Roblox never wrote down the field names, so every spelling seen so far counts. null: this is not such a page. */
export function parseBlockedPage(v: unknown): BlockedPage | null {
  const outer = obj(v), inner = obj(outer?.["data"]);
  for (const o of [inner, outer]) {
    const list = o?.["blockedUserIds"] ?? o?.["blockedUsers"] ?? o?.["data"];
    if (!Array.isArray(list)) continue;
    const ids = idsIn(list), next = [o, outer].flatMap((x) => [x?.["cursor"], x?.["nextPageCursor"], x?.["nextCursor"]]).find((c) => c !== undefined && c !== null);
    return ids.length !== list.length || (next !== undefined && typeof next !== "string") ? null : { ids, cursor: next || null }; // half a page is no page
  }
  return null;
}

export type BlockedList = { ids: number[]; complete: boolean };
/** Everybody on the list. null: not even the first page could be read. `complete` false: there may be more. */
export async function readBlockedList(page: (cursor: string) => Promise<unknown>, max = MAX_PAGES): Promise<BlockedList | null> {
  const ids = new Set<number>(), been = new Set<string>();
  for (let n = 0, cursor = ""; n < max; n++) {
    const p = parseBlockedPage(await page(cursor).catch(() => null));
    if (!p) return n ? { ids: [...ids], complete: false } : null;
    for (const x of p.ids) ids.add(x);
    if (!p.cursor) return { ids: [...ids], complete: true };
    if (been.has(p.cursor)) break;
    been.add(cursor = p.cursor);
  }
  return { ids: [...ids], complete: false };
}
/** Who is really gone from the list. null: the new list has holes, so nothing may be claimed. */
export function diffAfter(asked: readonly number[], after: BlockedList | null): { unblocked: number[]; stillBlocked: number[] } | null {
  if (!after?.complete) return null;
  const now = new Set(after.ids);
  return { unblocked: asked.filter((x) => !now.has(x)), stillBlocked: asked.filter((x) => now.has(x)) };
}
/** The people a confirm names and a run acts on: chosen and really on the list, in its order. */
export const resolveSelection = <T extends { id: number }>(list: readonly T[], chosen: Iterable<number>): T[] => { const set = new Set(chosen); return list.filter((p) => set.has(p.id)); };

export type State = "waiting" | "working" | "done" | "failed" | "skipped";
export type RunResult = { done: number[]; failed: { id: number; status: number }[]; skipped: number[] };
export type RunOptions = { delayMs?: number; maxRetries?: number; sleep?(ms: number): Promise<void>; /** Asked before every request. */ canContinue?(): Promise<boolean>; onStatus?(id: number, s: State, info?: string): void };
/** One person at a time. "Too many requests" waits and tries that person again; "logged out" or "not allowed" ends the run. */
export async function runBulkUnblock(who: readonly number[], act: (id: number) => Promise<unknown>, o: RunOptions = {}): Promise<RunResult> {
  const { delayMs = DELAY_MS, maxRetries = 4, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), canContinue = async () => true, onStatus = () => {} } = o;
  const out: RunResult = { done: [], failed: [], skipped: [] }, list = [...new Set(who)];
  let over = false;
  for (const p of list) onStatus(p, "waiting");
  const one = async (p: number): Promise<State> => {
    onStatus(p, "working");
    for (let again = 0; ; again++) {
      if (!await canContinue()) { over = true; return "skipped"; }
      try { await act(p); return "done"; } catch (e) {
        const { status = 0, retryAfter = 0 } = e as { status?: number; retryAfter?: number };
        if (status === 429 && again < maxRetries) {
          const ms = retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** again;
          onStatus(p, "working", `Roblox asked to slow down. Waiting ${Math.round(ms / 1000)} s`);
          await sleep(ms);
          continue;
        }
        out.failed.push({ id: p, status });
        over = status === 401 || status === 403;
        return "failed";
      }
    }
  };
  for (const [i, p] of list.entries()) {
    if (i && !over) await sleep(delayMs);
    const end = over ? "skipped" : await one(p);
    if (end === "done" || end === "skipped") out[end].push(p);
    onStatus(p, end);
  }
  return out;
}
/** Why a run ended before its last person, or null. */
export const stopReason = (r: RunResult, why: "you" | "account" | null): string | null => {
  const s = r.failed.at(-1)?.status;
  return why === "you" ? "You stopped it." : why === "account" ? "Your Roblox account changed, so ROXTRA stopped."
    : s === 401 ? "Roblox says you are logged out, so ROXTRA stopped." : s === 403 ? "Roblox did not allow it, so ROXTRA stopped." : null;
};
