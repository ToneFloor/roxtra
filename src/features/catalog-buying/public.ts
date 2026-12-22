// What other areas may use from catalog, search and buying. Nothing runs on import; the code behind a function loads when it is called.
import type { Ctx } from "../../core";
import type { Gate } from "./buy/types";
import { doors } from "./doors.shared";
import type { Ref } from "./tester/refs";
import { THUMB } from "./tiles/logic";

/** What counts as a game tile, for `when: { hover }`. */
export { TILE } from "./tiles/logic";

export type * from "./buy/types";

/** The one way to spend Robux from a page (docs/rewrite/DECISIONS.md, decisions 10 and 24). Rejects when it can't load: then buy nothing.
 *
 *  const gate = await payments(ctx);
 *  const c = await gate.check({ kind: "Asset", id });        // offer, owned and balance, fresh; stops on anything unreadable
 *  if (!c.ok) return show(c.message);                        // reason "open": an earlier payment is unclear, see c.payment
 *  if (!await confirm(... c.offer.name, c.order.price ...)) return;
 *  const r = await gate.pay(c.order);                        // bought | refused | unknown | open. Never call it again by yourself
 *
 *  Something else than an item (private servers): make your own Order with `answer: "status"`. You must pass
 *    since    Date.now() from right BEFORE your last read of price and state. Read again after the confirm: take the time again too, and make a new
 *             order for it. Without it, or with a later time, `pay` refuses: a payment made in between would not be seen.
 *    An answer with `pending: true` comes back as "unknown" and stays open: read again, and call `gate.proven` once Roblox shows it.
 *    signal   gate.pay(order, { signal }) when a window or a Stop button can end it. It is looked at last, right before the request goes out;
 *             the signal of `ctx` counts by itself, and `gate.run` passes its own on. */
export const payments = async (ctx: Pick<Ctx, "signal">): Promise<Gate> => (await import("./buy/pay")).gateFor(ctx);

export { onPurchase } from "./buy/bought";

/** For worker code (MCP): the same record of payments, `through`, `spendOf`, and the jobs of uploads. Everything in buy/record.ts.
 *  Every spend must pass to `ledger.reserve`, and `through` does the second and third by itself:
 *    payer    "group:<id>" when a group's Robux pay, also to `ledger.open`. All managers of the group then share one record. Kind "payout" is always
 *             keyed by its target, the group.
 *    uid      who pays; 0 for what belongs to the target whoever asks (a community's item, role or name): one record for all its managers.
 *    id       a new uuid for each try, and the same one as the last argument of `ledger.settle`: a refusal closes only its own try.
 *             "proof" there instead: only when a read of Roblox showed the end, never for an answer to a request.
 *    since    Date.now() from right before the last read of price and state. `ok: false` with `open.state` "done": it was paid for since then. */
export const paymentRecord = (): Promise<typeof import("./buy/record")> => import("./buy/record");

/** Does the overlay's Play button sit on this game tile? Then Quick play keeps away from it. Ask again when a setting changes. */
export const tileHasPlay = (get: Ctx["get"], tile: Element): boolean => get("discover.tileButtons") && get("discover.tilePlay") && !!tile.querySelector(THUMB);

/** The one set of buttons over a game tile's picture, for a button of another area: `(await tileButtons()).tilePart(ctx, { row, order, el })`. Only while
 *  "discover.tileButtons" is on. Bottom row: info 1, servers 2, private servers 9 (right corner). */
export const tileButtons = (): Promise<typeof import("./tiles/overlay.shared")> => import("./tiles/overlay.shared");

/** Power Search with this text already typed. Rejects while it is off or can't load. */
export const openSearchWith = async (ctx: Ctx, text: string): Promise<void> => { if (!doors.search) throw new Error("Power Search is off."); await doors.search(ctx, text); };

/** Power Search's shortcut, a word for each key. */
export { keyNames } from "./search/combo";

// ── UGC Tester: try items on an avatar in 3D. Nothing is worn or bought ──
export { parseRefs, type Ref } from "./tester/refs";
/** One item, from a button: `openTester(ctx, [{ id, kind: "asset" }], button)`; a bundle has kind "bundle".
 *  Opens the tester with these items, or adds them to the open one. `from`: the pressed button, the window grows out of it. Item, bundle and avatar pages
 *  only, while "avatar.ugcTester" is on; else it rejects. It closes when `ctx` ends. */
export const openTester = async (ctx: Ctx, refs: readonly Ref[] = [], from?: Element): Promise<void> => { if (!doors.tester) throw new Error("The UGC Tester is off."); await doors.tester(ctx, refs, from); };

/** The moving preview (items.hover) for item cards in a closed box, where a page-wide selector can't reach. `card`: an element with a link to the item and
 *  its picture in `.pic img`. */
export const previewIn = async (ctx: Ctx, box: HTMLElement, card: string): Promise<void> => { const { watchCards } = await import("./preview/watch.shared"); if (!ctx.signal.aborted) watchCards(ctx, box, card, () => ctx.get("items.hover")); };
