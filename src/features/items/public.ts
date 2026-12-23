// The one file other areas may import from the item pages. Nothing runs on import.
//
// A row in the ROXTRA card on /catalog/<id> and /bundles/<id> (Watch, Wear):
//   const host = itemRow(ctx, "watch");                          // when you have something to show, or a skeleton of the same height
//   mount(host, { signal: ctx.signal }).box.append(control.el);
// The card, the label on the left, the order and the place on the page are done here, whoever comes first. The row goes when your feature stops.
// Nothing to show after all: showRow(host, false).
export type { ItemDetails, ItemRef, ItemType } from "./parse.shared";
export type { Recent } from "./recent";
/** Links and paths to an item; a typed price; one checked item out of a catalog answer (null when it has another shape), its price now (null: off sale) or before it went off sale; "3 days". */
export { cardItem, currentPrice, itemHref, itemKey, parseDetails, parsePrice, remainingText, wasPrice } from "./parse.shared";
/** The recently viewed items of an account, newest first. Rejects when what is stored can't be read. */
export { readRecent } from "./recent";
/** The card on item pages: see above. */
export { cardPlace, itemRow, showRow, type ItemRow } from "./card.shared";
