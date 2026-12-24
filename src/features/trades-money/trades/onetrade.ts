// Which of my trades is the one on the page, when its items are all there is to go by.
import type { Trade } from "./store.shared";

/** Words for the user, as they are. */
export class Said extends Error {}
/** `trades`: the ones it can be. `read` fills in a trade's items; it throws only when Roblox wants no more requests now. `fits`: the ones it can be after that. */
export async function oneTrade(trades: readonly Trade[], read: (t: Trade) => Promise<void>, fits: () => readonly Trade[]): Promise<Trade> {
  for (const t of trades) if (!t.shown) await read(t);
  const left = fits(), fit = trades.filter((t) => t.shown && left.includes(t)), unread = trades.find((t) => !t.shown);
  if (fit.length > 1) throw new Said("Two of your trades have these items. Point at the right row in the list and save it there.");
  // one of the same partner that can't be read, maybe never, must not block this one. Somebody else's may be the right one
  if (fit[0] && trades.every((t) => t.shown || t.user.id === fit[0]!.user.id)) return fit[0];
  throw unread ? unread.why ?? new Error("A trade couldn't be read") : new Said("This trade is not among your latest completed trades, or something in it can't be read.");
}
