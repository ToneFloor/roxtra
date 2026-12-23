// Which of my trades is the one on the page, when its items are all there is to go by.
import type { Trade } from "./store.shared";

/** Words for the user, as they are. */
export class Said extends Error {}
/** `read` fills in a trade's items; it throws only when Roblox wants no more requests now. `fits`: the trades with the page's items. */
export async function oneTrade(trades: readonly Trade[], read: (t: Trade) => Promise<void>, fits: () => readonly Trade[]): Promise<Trade> {
  for (const t of trades) if (!t.shown) await read(t);
  const fit = fits(), unread = trades.find((t) => !t.shown);
  if (fit.length > 1) throw new Said("Two of your trades have these items. Point at the right row in the list and save it there.");
  if (fit[0]) return fit[0]; // one that can't be read, maybe never, must not block this one
  throw unread ? unread.why ?? new Error("A trade couldn't be read") : new Said("This trade is not among your latest completed trades.");
}
