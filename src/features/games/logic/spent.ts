// "Total I spent in this game": which purchases count, and the reading that never repeats or forgets. Pure, the reader is passed in.
import { byName, many } from "../../../core/format";
import { num, positiveId, rec, str, time } from "./read";

export type SpentCtx = { universeId: number; placeIds: readonly number[] };
export type SpentTotals = { total: number; count: number; pending: number; scanned: number; oldest: number | null; byItem: { name: string; count: number; total: number }[] };

/** The row names this universe, or no universe but one of its places. */
export function rowInGame(row: unknown, ctx: SpentCtx): boolean {
  const p = rec(rec(rec(row)?.details)?.place);
  const universe = positiveId(p?.universeId), place = positiveId(p?.placeId);
  return universe ? universe === ctx.universeId : place !== null && ctx.placeIds.includes(place);
}

/** One name per purchase, so a page read twice counts once. Rows without a usable id go by where they were. */
export function rowKey(row: unknown, where: string): string {
  const r = rec(row), id = r?.id;
  return str(r?.idHash) || ((typeof id === "number" && id !== 0) || (typeof id === "string" && id !== "" && id !== "0") ? `id:${id}` : `at:${where}`);
}

type Row = { key: string; row: unknown };
/** The keys of one page. A row without an id goes by its whole content, time included, and how many times this page has it: the same row on
 *  the next page is the same purchase, two alike on one page are two. */
function pageKeys(rows: readonly unknown[], page: number): Row[] {
  const alike = new Map<string, number>();
  return rows.map((row, i) => {
    const key = rowKey(row, "");
    if (key !== "at:") return { key, row };
    if (time(rec(row)?.created) === null) return { key: `at:${page}:${i}`, row };
    const text = JSON.stringify(row), n = alike.get(text) ?? 0;
    alike.set(text, n + 1);
    return { key: `row:${n}:${text}`, row };
  });
}
/** Robux paid on `Purchase` rows of this game. The sign does not matter; another currency does not count. */
function add(rows: Iterable<Row>, ctx: SpentCtx): SpentTotals {
  const seen = new Set<string>(), items = new Map<string, { name: string; count: number; total: number }>();
  const t: SpentTotals = { total: 0, count: 0, pending: 0, scanned: 0, oldest: null, byItem: [] };
  for (const { key, row } of rows) {
    const r = rec(row);
    if (!r || r.transactionType !== "Purchase" || seen.has(key)) continue;
    seen.add(key); t.scanned++;
    const at = time(r.created), cur = rec(r.currency), amount = num(cur?.amount);
    if (at !== null && (t.oldest === null || at < t.oldest)) t.oldest = at;
    if (!rowInGame(r, ctx) || amount === null || (cur?.type !== undefined && cur.type !== "Robux")) continue;
    const spent = Math.abs(amount), name = str(rec(r.details)?.name) || "Unknown item", e = items.get(name) ?? { name, count: 0, total: 0 };
    t.total += spent; t.count++;
    if (r.isPending === true) t.pending++;
    e.count++; e.total += spent; items.set(name, e);
  }
  t.byItem = [...items.values()].sort((a, b) => b.total - a.total || byName(a.name, b.name));
  return t;
}
export const spentInGame = (rows: readonly unknown[], ctx: SpentCtx): SpentTotals => add(rows.map((row, i) => ({ key: rowKey(row, String(i)), row })), ctx);

export type TxPage = { rows: readonly unknown[]; next: string | null };
export type SpentState = "idle" | "reading" | "partial" | "capped" | "done" | "failed";
export const PAGES_A_CLICK = 5, MAX_PAGES = 20;

/**
 * Reads the purchase history a few pages per click.
 * partial: more to read. capped: the most we read, or as far as Roblox let us; older purchases are not in the total. done: the whole history, never read again by `more`.
 * failed: the pages before it stay, the next `more` goes on there. Another account: everything is thrown away.
 */
export function spentScan(o: { ctx: SpentCtx; account: number; viewer: () => number | null; page: (cursor: string | null) => Promise<TxPage>; changed?: () => void }) {
  const seen = new Set<string>();
  let rows: Row[] = [], cursor: string | null = null, pages = 0, state: SpentState = "idle", run = 0, error: unknown = null;
  const set = (s: SpentState) => { state = s; o.changed?.(); };
  const reset = () => { run++; rows = []; seen.clear(); cursor = null; pages = 0; set("idle"); };
  const mine = () => o.viewer() === o.account || (reset(), false);
  const more = async (): Promise<void> => {
    if (state === "reading" || state === "done" || state === "capped") return;
    const me = ++run;
    set("reading");
    if (!mine()) return;
    for (let i = 0; i < PAGES_A_CLICK; i++) {
      let got: TxPage;
      try { got = await o.page(cursor); } catch (e) { if (me === run && mine()) { error = e; set("failed"); } return; }
      if (me !== run || !mine()) return;
      rows.push(...pageKeys(got.rows, pages++));
      if (!got.next) return set("done");
      if (seen.has(got.next) || pages >= MAX_PAGES) return set("capped"); // Roblox sends us round in circles: not the whole history
      seen.add(cursor = got.next);
      o.changed?.();
    }
    set("partial");
  };
  return {
    more, reset,
    again: (): Promise<void> => { reset(); return more(); },
    get state() { return state; },
    /** What the last failure was. */
    get error() { return error; },
    get pages() { return pages; },
    totals: (): SpentTotals => add(rows, o.ctx),
  };
}
export type SpentScan = ReturnType<typeof spentScan>;

/** What the total covers, in one sentence. */
export function coverage(state: SpentState, t: SpentTotals, date: (ms: number) => string): string {
  const n = many(t.scanned, "purchase"), since = t.oldest === null ? "" : `, back to ${date(t.oldest)}`;
  if (state === "done") return `Read ${n}${since}. That is your whole history.`;
  if (state === "capped") return `From your last ${n}${since}. Older purchases are not in this total.`;
  if (state === "failed") return `Roblox stopped answering. So far: your last ${n}${since}.`;
  return `So far: your last ${n}${since}. Older purchases are not included yet.`;
}
