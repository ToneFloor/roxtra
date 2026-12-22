// The gate on a page: gate.ts with the core's requests and the worker's record. Loaded when `payments(ctx)` is first called.
import type { Ctx } from "../../../core";
import { send as tell } from "../../../core/messages";
import { freshViewer, read, write, type Outcome as Sent } from "../../../core/net";
import { createGate } from "./gate";
import { lease, open, paid, reserve, settle } from "./messages";
import { NotSent } from "./outcome";
import type { Gate, Job, Ledger, Payment } from "./types";

const ledger: Ledger = {
  reserve(spend, o = {}) {
    if (o.again === true) throw new Error("A page names the payment it means"); // MCP only
    return tell(reserve, { spend, id: o.id ?? crypto.randomUUID(), ...(o.again ? { again: o.again } : {}) });
  },
  settle: (uid, id, end, attempt) => tell(settle, { uid, id, end, ...(attempt ? { attempt } : {}) }),
  open: (s) => tell(open, s),
  paid: (s) => tell(paid, s),
  lease: (uid, id, on) => tell(lease, { uid, id, on }),
};
const text = (v: unknown): string | null => (typeof v === "string" ? v : null);
export const paymentOf = (j: Job): Payment => ({ id: j.id, kind: j.kind, target: String(j.ids?.["target"] ?? ""), name: text(j.ids?.["name"]), price: typeof j.quote === "number" ? j.quote : null, at: j.at, ...(typeof j.ids?.["transfer"] === "string" ? { transfer: j.ids["transfer"] } : {}) });

/** The core's three endings as Roblox's status and body, which outcome.ts reads. */
export function answerOf(r: Sent<unknown>): { status: number; body: unknown } {
  if (r.state === "done") return { status: 200, body: r.value };
  if (r.state === "unknown") return { status: r.status, body: r.body ?? null };
  if (r.why === "account") throw new NotSent("Your Roblox account changed");
  if (r.why === "cancelled" || r.why === "unchecked") throw new NotSent("Not sent");
  return { status: r.why === "rate" ? 429 : r.status || 403, body: r.body ?? null };
}

export function gateFor(ctx: Pick<Ctx, "signal">): Gate {
  return createGate({
    read: (url) => read(ctx, url, { fresh: true, private: true, retry: false, parse: (v) => v }),
    // no request starts after 60 s: later, the record lets another tab try again
    send: async (r, as, signal) => answerOf(await write<unknown>({ signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(60_000), ...(signal ? [signal] : [])]) }, r.url, { as, method: r.method ?? "POST", body: r.body, timeout: 30_000 })),
    signal: ctx.signal,
    viewer: () => freshViewer(ctx),
    ledger, payment: paymentOf,
  });
}
