// Every request about trades that changes nothing. The three that do are in act.ts.
import { read, type Life } from "../net";
import type { TradeAsset, TradeBundle, TradeDetail, TradeOffer, TradeUser } from "../money/sum";
import type { BalanceTx, InboxMessage } from "./dates";
import type { TradeList } from "./reading";

// Lists are v1, one trade is v2, as on Roblox's own page: the v1 answer about a trade has no word for a bundle in it
const TRADES = "https://trades.roblox.com/v1/trades/", ONE = "https://trades.roblox.com/v2/trades/", MINUTE = 60_000;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v !== null && typeof v === "object" ? v as Obj : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const id = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : 0);
/** An answer that isn't a list is an error, never "no trades". */
const rows = (v: unknown): Obj[] => { if (!Array.isArray(v)) throw new Error("Roblox's answer has another shape"); return v.map(obj); };

const user = (v: unknown): TradeUser => { const u = obj(v); return { id: id(u.id), name: text(u.name), displayName: text(u.displayName) }; };
export type TradeRow = { id: number; user: TradeUser; created: string; status: unknown };
export type TradePage = { rows: TradeRow[]; next: string | null };
export const parseTradePage = (raw: unknown): TradePage => ({
  rows: rows(obj(raw).data).map((r) => ({ id: id(r.id), user: user(r.user), created: text(r.created), status: r.status })).filter((r) => r.id && r.user.id),
  next: text(obj(raw).nextPageCursor) || null,
});
/** Robux that are left out are none, as on Roblox's own page. Others that aren't a plain amount stay null: unknown, not 0. Something that is no asset and no bundle, or has no id, is an error: a trade with a gap must not pass for a whole one. */
export function parseTrade(raw: unknown): TradeDetail {
  const t = obj(raw), offers = [t.participantAOffer, t.participantBOffer].map(obj).map((o): TradeOffer => {
    const userAssets: TradeAsset[] = [], bundles: TradeBundle[] = [];
    for (const i of rows(o.items)) {
      const { itemType, targetId } = obj(i.itemTarget), n = id(Number(targetId)), copy = text(i.collectibleItemInstanceId);
      const rest = { name: text(i.itemName), serialNumber: id(i.serialNumber) || null, recentAveragePrice: typeof i.recentAveragePrice === "number" ? i.recentAveragePrice : null };
      if (n && itemType === "Asset") userAssets.push({ id: copy, assetId: n, ...rest });
      else if (n && itemType === "Bundle") bundles.push({ id: n, copy, ...rest });
      else throw new Error("Something in this trade can't be read");
    }
    const robux = o.robux ?? 0;
    return { user: user(o.user), robux: typeof robux === "number" && Number.isFinite(robux) && robux >= 0 ? robux : null, userAssets, bundles };
  });
  if (!id(t.tradeId)) throw new Error("Not a trade");
  return { id: id(t.tradeId), offers, status: t.status as string };
}

export const tradePage = (ctx: Life, list: TradeList, cursor = "", fresh = false): Promise<TradePage> =>
  read(ctx, `${TRADES}${list}?limit=25&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { parse: parseTradePage, maxAge: MINUTE, private: true, fresh });
/** `fresh`: right before it is declined. */
export const trade = (ctx: Life, tradeId: number, fresh = false): Promise<TradeDetail> => read(ctx, `${ONE}${tradeId}`, { parse: parseTrade, maxAge: 5 * MINUTE, private: true, fresh });
/** For somebody who waits with a finger on a button: asked without waiting out a limit, and given up after `ms`. null: no answer by then. */
export const tradeSoon = (ctx: Life, tradeId: number, ms = 3000): Promise<TradeDetail | null> =>
  read({ signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(ms)]) }, `${ONE}${tradeId}`, { parse: parseTrade, maxAge: 5 * MINUTE, private: true, retry: false }).catch(() => null);
/** 100 ids at most. Never from a copy: one that Roblox left out would be left out again. */
export const users = (ctx: Life, ids: readonly number[]): Promise<TradeUser[]> =>
  read(ctx, "https://users.roblox.com/v1/users", { body: { userIds: ids, excludeBannedUsers: false }, maxAge: 0, parse: (r) => rows(obj(r).data).map(user).filter((u) => u.id && u.name) });

const INBOX = "https://privatemessages.roblox.com/v1/messages?messageTab=inbox&pageSize=20&pageNumber=";
export const inboxPage = (ctx: Life, n: number): Promise<{ list: InboxMessage[]; pages: number }> =>
  read(ctx, `${INBOX}${n}`, { private: true, maxAge: 2 * MINUTE, parse: (r) => {
    const list = rows(obj(r).collection) as unknown as InboxMessage[], pages = obj(r).totalPages;
    if (typeof pages !== "number" || !(pages >= 0)) throw new Error("Not an inbox"); // else one page would pass for all of them
    return { list, pages };
  } });
export const tradeRobuxPage = (ctx: Life, uid: number, cursor: string): Promise<{ list: BalanceTx[]; next: string | null }> =>
  read(ctx, `https://economy.roblox.com/v2/users/${uid}/transactions?transactionType=TradeRobux&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    { private: true, maxAge: 2 * MINUTE, parse: (r) => ({ list: rows(obj(r).data) as unknown as BalanceTx[], next: text(obj(r).nextPageCursor) || null }) });
