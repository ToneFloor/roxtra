// The requests about sending Robux to a person. Only `begin` and the payment gate send something.
import { read, write, type Life, type Outcome } from "../net";
import { parseTxPage } from "../transactions/api";
import { parseLimits, parseSent, type Limits, type Sent } from "./limits";

export const TRANSFER = "https://apis.roblox.com/transfer/v1/robux-transfer";
export const limits = (ctx: Life, fresh = false): Promise<Limits> => read(ctx, `${TRANSFER}/user-transfer-limit`, { private: true, retry: false, fresh, parse: parseLimits });

/** Everything I sent since then. Rejects when Roblox's list could not be read all the way back: never a part that looks like the whole. */
export async function sentSince(ctx: Life, uid: number, since: number, fresh = false): Promise<Sent[]> {
  const rows: { created?: unknown }[] = [], when = (r?: { created?: unknown }) => Date.parse(String(r?.created));
  for (let i = 0, cursor = ""; i < 10; i++) {
    const p = await read(ctx, `https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?transactionType=CurrencyTransfer&itemPricingType=PaidAndLimited&limit=100&sortOrder=Desc&cursor=${encodeURIComponent(cursor)}`, { private: true, retry: false, fresh, parse: parseTxPage });
    rows.push(...p.data);
    if (when(rows[0]) < when(rows.at(-1))) throw new Error("Oldest first: the newest ones are missing");
    if (!p.next || when(rows.at(-1)) < since) return parseSent(rows).filter((s) => s.at >= since);
    cursor = p.next;
  }
  throw new Error("Too many transfers to read");
}

/** Roblox's first step: it names the receiver and gives the transfer an id. No amount is in it, so no Robux can move yet. */
export const begin = (ctx: Life, to: number, as: number): Promise<Outcome<string>> => write(ctx, `${TRANSFER}/initiate-transfer`, { as, body: { transferOrigin: 1, recipientId: to },
  parse: (v) => { const id = (v as { transferRequestId?: unknown } | null)?.transferRequestId; if (typeof id !== "string" || !/^[\w-]{1,80}$/.test(id)) throw new Error("No transfer id"); return id; } });
