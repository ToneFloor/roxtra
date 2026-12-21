// What other areas may use from catalog, search and buying. Nothing runs on import; the code behind a function loads when it is called.
import type { Ctx } from "../../core";
import type { Gate } from "./buy/types";

export type * from "./buy/types";

/** Pages: the one way to spend Robux (docs/rewrite/PLAN.md, decisions 10 and 24).
 *
 *  const gate = await payments(ctx);
 *  const c = await gate.check({ kind: "Asset", id });        // offer, owned and balance, fresh; stops on anything unreadable
 *  if (!c.ok) return show(c.message);                        // reason "open": an earlier payment is unclear, see c.payment
 *  if (!await confirm(... c.offer.name, c.order.price ...)) return;
 *  const r = await gate.pay(c.order);                        // bought | refused | unknown | open. Never call it again by yourself
 *
 *  Something else than an item (private servers): make your own Order, with `answer: plainAnswer` from `money()`. */
export const payments = async (ctx: Ctx): Promise<Gate> => (await import("./buy/gate.shared")).gateFor(ctx);

/** The worker (MCP): `ledger`, `through` (save, send once, save the end), `saveJob` / `getJob` / `findJob` for "mcp.jobs", the offer and
 *  answer readers, and `spendOf(method, url, body)`, which says what a raw request would pay for. Pages use `payments`. */
export const money = () => import("./buy/money.shared");
