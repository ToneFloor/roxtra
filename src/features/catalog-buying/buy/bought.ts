// "Something was paid for": read from the record of payments, so it also covers other tabs, MCP and a payment that was confirmed late.
import type { Ctx } from "../../../core";
import { watchKeys } from "../../../core/store";
import type { Job } from "./types";

/** Payments that ended well since the last look. The first look can't compare: then only young ones count. */
export function newlyPaid(before: Record<string, Job> | null, now: Record<string, Job>, at = Date.now()): Job[] {
  return Object.values(now).filter((j) => j?.state === "done" && typeof j.quote === "number" && (before ? before[j.id]?.state !== "done" : at - j.at < 60_000));
}
/** Runs `run(user id)` after each payment of any account, until `ctx` ends. The balance is worth reading again then; never act on the account from it. */
export function onPurchase(ctx: Pick<Ctx, "undo">, run: (uid: number) => void): void {
  let had: Record<string, Job> | null = null;
  ctx.undo(watchKeys(["mcp.jobs"], (v) => {
    const now = (v["mcp.jobs"] ?? {}) as Record<string, Job>, paid = newlyPaid(had, now);
    had = now;
    for (const uid of new Set(paid.map((j) => Number(/^user:(\d+)$/.exec(String(j.creator))?.[1])))) if (uid) run(uid);
  }));
}
