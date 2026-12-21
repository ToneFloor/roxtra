// What other areas may use from catalog, search and buying. Nothing runs on import; the code behind a function loads when it is called.
import type { Ctx } from "../../core";
import type { Gate } from "./buy/types";
import { THUMB } from "./tiles/logic";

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
export const payments = async (ctx: Pick<Ctx, "signal">): Promise<Gate> => (await import("./buy/pay")).gateFor(ctx);

/** For worker code (MCP): the same record of payments, `through`, `spendOf`, and the jobs of uploads. Everything in buy/record.ts. */
export const paymentRecord = (): Promise<typeof import("./buy/record")> => import("./buy/record");

/** Does the overlay's Play button sit on this game tile? Then Quick play keeps away from it. Ask again when a setting changes. */
export const tileHasPlay = (get: Ctx["get"], tile: Element): boolean => get("discover.tileButtons") && get("discover.tilePlay") && !!tile.querySelector(THUMB);

/** Power Search with this text already typed. Nothing happens while `search.enabled` is off. Rejects when it can't load. */
export const openSearchWith = async (ctx: Ctx, text: string): Promise<void> => { (await import("./search/window")).open(ctx, text); };
