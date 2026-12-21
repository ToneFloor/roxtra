// Every request about my own transactions. All of them only read.
import { read, type Life } from "../net";
import type { RawTx } from "./parse";

const BASE = "https://apis.roblox.com/transaction-records/v1/users/", MINUTE = 60_000;
type Obj = Record<string, unknown>;
const cur = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
export type TxPage = { data: RawTx[]; next: string | null };
/** An answer without a list is an error, never "no transactions". */
export function parseTxPage(v: unknown): TxPage {
  const o = v as Obj | null;
  if (!Array.isArray(o?.["data"])) throw new Error("Roblox's answer has another shape");
  return { data: (o["data"] as RawTx[]).filter((r) => !!r && typeof r === "object"), next: cur(o["nextPageCursor"]) };
}
/** 100 at a time, newest first: without sortOrder Roblox starts with the oldest. `retry` false: fail at once when we are limited. */
export const records = (ctx: Life, uid: number, type: string, cursor = "", retry = true): Promise<TxPage> =>
  read(ctx, `${BASE}${uid}/transactions?transactionType=${encodeURIComponent(type)}&limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, maxAge: MINUTE, retry, parse: parseTxPage });
export type Frame = "Day" | "Week" | "Month" | "Year";
/** Roblox's own sums, by name. */
export const totals = (ctx: Life, uid: number, frame: Frame, retry = true): Promise<Record<string, number>> =>
  read(ctx, `${BASE}${uid}/transaction-totals?timeFrame=${frame}&transactionType=summary`, { private: true, maxAge: 2 * MINUTE, retry, parse: (v) => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error("Not the totals");
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1])));
  } });
/** { HasSale: true, ... } */
export const typesUsed = (ctx: Life, uid: number, retry = true): Promise<Record<string, boolean>> =>
  read(ctx, `${BASE}${uid}/transaction-types`, { private: true, maxAge: 5 * MINUTE, retry, parse: (v) => { if (v === null || typeof v !== "object") throw new Error("Not the types"); return v as Record<string, boolean>; } });
export const balance = (ctx: Life, uid: number, maxAge = MINUTE): Promise<number> =>
  read(ctx, `https://economy.roblox.com/v1/users/${uid}/currency`, { private: true, maxAge, parse: (v) => { const n = (v as { robux?: unknown } | null)?.robux; if (typeof n !== "number" || !Number.isFinite(n) || n < 0) throw new Error("No balance"); return n; } });

export type Server = { id: number; name: string; game: string; price: number | null; until: string; renews: boolean | null };
/** My paid private servers. What the two tabs mean isn't documented, so both are read. `complete` false: a part is missing. */
export async function myServers(ctx: Life, uid: number): Promise<{ list: Server[]; complete: boolean }> {
  const by = new Map<number, Server>();
  const tab = async (n: number) => {
    const seen = new Set<string>();
    for (let c = "", i = 0; i < 10; i++) {
      const p = await read(ctx, `https://games.roblox.com/v1/private-servers/my-private-servers?privateServersTab=${n}&itemsPerPage=25${c ? `&cursor=${encodeURIComponent(c)}` : ""}`, { private: true, parse: (v) => { const o = v as Obj | null; if (!Array.isArray(o?.["data"])) throw new Error("No list"); return { data: o["data"] as Obj[], next: cur(o["nextPageCursor"]) }; } });
      for (const s of p.data) {
        if (typeof s?.["privateServerId"] !== "number" || s["active"] === false || (typeof s["ownerId"] === "number" && s["ownerId"] !== uid)) continue;
        const price = typeof s["priceInRobux"] === "number" ? s["priceInRobux"] : null, until = String(s["expirationDate"] ?? ""), renews = typeof s["willRenew"] === "boolean" ? s["willRenew"] : null;
        if (until || renews !== null || (price ?? 0) > 0) by.set(s["privateServerId"], { id: s["privateServerId"], name: String(s["name"] ?? "Private server"), game: String(s["universeName"] ?? ""), price, until, renews });
      }
      if (!p.next) return;
      if (seen.has(p.next)) break;
      seen.add(c = p.next);
    }
    throw new Error("Not everything was read");
  };
  const done = await Promise.allSettled([tab(0), tab(1)]), bad = done.filter((r) => r.status === "rejected");
  if (bad.length === 2 && !by.size) throw bad[0]!.reason;
  return { list: [...by.values()], complete: !bad.length };
}
