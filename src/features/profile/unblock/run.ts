// CHANGES THE ACCOUNT: the rules for unblocking several people. Reads Roblox's list, sends one after the other, and says what is known afterwards. No page here.
import { bulk } from "../../../core/bulk";
import { many } from "../../../core/format";
import type { Life, Outcome } from "../../../core/net";
import { id, obj } from "../parse.shared";

export const PAGE_SIZE = 50; // the most that is known to work
export const MAX_PAGES = 200; // 10,000 people
export const DELAY_MS = 350;
const ENDS: ReadonlySet<number> = new Set([401, 403]); // everybody after would get the same answer

/** An entry is an id or a person. */
const idOf = (v: unknown): number | null => typeof v === "object" ? id(obj(v)?.["userId"] ?? obj(v)?.["id"]) : id(v);
export const parseIds = (v: unknown): number[] | null => Array.isArray(v) ? v.flatMap((x) => idOf(x) ?? []) : null;

export type BlockedPage = { ids: number[]; cursor: string | null };
/** null when anything in it can't be read: half a page would let someone look unblocked. */
export function parseBlockedPage(v: unknown): BlockedPage | null {
  const top = obj(v), boxes = [obj(top?.["data"]), top], all = (keys: string[]) => boxes.flatMap((b) => keys.map((k) => b?.[k]));
  const lists = all(["blockedUserIds", "blockedUsers", "data"]).filter((x) => Array.isArray(x)), entries: unknown[] = lists.flat();
  const ids = parseIds(entries) ?? [], cursors = all(["cursor", "nextPageCursor", "nextCursor"]).filter((c) => c !== undefined && c !== null && c !== "");
  if (!lists.length || ids.length !== entries.length || cursors.some((c) => typeof c !== "string")) return null;
  return { ids: [...new Set(ids)], cursor: (cursors[0] as string | undefined) ?? null };
}

export type BlockedList = { ids: number[]; complete: boolean };
/** null: not even the first page. `complete` only when Roblox said that there is no more. */
export async function readBlockedList(page: (cursor: string) => Promise<unknown>, max = MAX_PAGES): Promise<BlockedList | null> {
  const ids = new Set<number>(), asked = new Set<string>();
  let cursor: string | null = "", complete = false;
  while (cursor !== null && asked.size < max && !asked.has(cursor)) {
    asked.add(cursor);
    let got: BlockedPage | null = null;
    try { got = parseBlockedPage(await page(cursor)); } catch { /* lost: as good as unreadable */ }
    if (!got) { if (asked.size === 1) return null; break; }
    for (const n of got.ids) ids.add(n);
    cursor = got.cursor; complete = cursor === null;
  }
  return { ids: [...ids], complete };
}

/** Who of `asked` is gone from the list that was read afterwards. null: that list can't tell. */
export function diffAfter(asked: readonly number[], after: BlockedList | null): { unblocked: number[]; stillBlocked: number[] } | null {
  if (!after?.complete) return null;
  const on = new Set(after.ids), sides = { unblocked: [] as number[], stillBlocked: [] as number[] };
  for (const n of asked) sides[on.has(n) ? "stillBlocked" : "unblocked"].push(n);
  return sides;
}

export function resolveSelection<T extends { id: number }>(list: readonly T[], chosen: Iterable<number>): T[] {
  const open = new Set(chosen);
  return list.filter(({ id }) => open.delete(id)); // true only the first time, so nobody is in it twice
}

export type State = "waiting" | "working" | "done" | "failed" | "skipped";
export type RunResult = { done: number[]; failed: { id: number; status: number }[]; skipped: number[] };

/** Without an outcome, or refused by our own check before it left: never sent. */
const stateOf = (o: Outcome<unknown> | undefined): "done" | "failed" | "skipped" =>
  !o || (o.state === "refused" && (o.why === "cancelled" || o.why === "account" || o.why === "unchecked")) ? "skipped" : o.state === "done" ? "done" : "failed";

export async function runBulkUnblock(life: Life, as: number, who: readonly number[], act: (id: number) => Promise<Outcome<unknown>>, onStatus?: (id: number, s: State, info?: string) => void, gap = DELAY_MS): Promise<RunResult | null> {
  const all = [...new Set(who)], over = new AbortController();
  let now = 0;
  const sent = await bulk({ signal: AbortSignal.any([life.signal, over.signal]) }, all, (n) => { now = n; onStatus?.(n, "working"); return act(n); }, {
    as, gap,
    onWait: (s) => onStatus?.(now, "working", `Roblox asks to wait ${many(Math.ceil(s), "second")}`),
    onResult: ({ item, outcome: o }) => {
      onStatus?.(item, stateOf(o));
      if (o.state === "refused" && ENDS.has(o.status)) over.abort();
    },
  });
  if (!sent) return null;
  const got = new Map(sent.map((r) => [r.item, r.outcome])), r: RunResult = { done: [], failed: [], skipped: [] };
  for (const n of all) {
    const o = got.get(n), s = stateOf(o);
    if (s === "failed") r.failed.push({ id: n, status: o && o.state !== "done" ? o.status : 0 }); else r[s].push(n);
    if (!o) onStatus?.(n, "skipped");
  }
  return r;
}

/** Why the run ended early. It says "stopped" only when `skipped` holds somebody: give it only those the stop left out. */
export function stopReason(r: RunResult, why: "you" | "account" | null): string | null {
  const left = r.skipped.length > 0, said = (status: number) => r.failed.some((f) => f.status === status), stopped = (text: string) => left ? `Stopped early. ${text}` : text;
  if (why === "you") return left ? "You stopped it before everybody was sent." : "When you pressed Stop, nobody else was left.";
  if (why === "account") return stopped("You're no longer signed in to the same account. Reload the page.");
  if (said(401)) return stopped("Roblox says you're logged out.");
  return said(403) ? stopped("Roblox didn't allow it.") : null;
}
