// What other areas may use from catalog, search and buying, on a page. Nothing runs on import; the code behind a function loads when it is
// called. Worker code (MCP) imports public.worker.shared.ts instead.
import type { Ctx } from "../../core";
import type { Gate } from "./buy/types";
import { want } from "./door.shared";

export type * from "./buy/types";

/** The one way to spend Robux from a page (docs/rewrite/PLAN.md, decisions 10 and 24). Rejects when it can't load: then buy nothing.
 *
 *  const gate = await payments(ctx);
 *  const c = await gate.check({ kind: "Asset", id });        // offer, owned and balance, fresh; stops on anything unreadable
 *  if (!c.ok) return show(c.message);                        // reason "open": an earlier payment is unclear, see c.payment
 *  if (!await confirm(... c.offer.name, c.order.price ...)) return;
 *  const r = await gate.pay(c.order);                        // bought | refused | unknown | open. Never call it again by yourself
 *
 *  Something else than an item (private servers): make your own Order with `answer: "status"`. */
export const payments = async (ctx: Ctx): Promise<Gate> => (await want<(ctx: Ctx) => Gate>("pay"))(ctx);
