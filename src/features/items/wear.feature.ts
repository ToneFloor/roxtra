// The Avatar row: Wear / Take off for an item you own. The control, its question and the one request behind it are the avatar area's.
import type { Feature, Start } from "../../core";
import { wearControl } from "../avatar/public";
import { viewer } from "../../core/net";
import { asker } from "./ask";
import { detailsOf, whenBought } from "./data";
import { DETAILS_ROW, itemOf } from "./page.shared";
import type { ItemDetails } from "./parse.shared";
import { itemRow, showRow } from "./card.shared";

export const feature: Feature = { on: { all: ["items.extras", "items.wear"] }, pages: ["item"], when: { near: DETAILS_ROW } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item || !viewer()) return;
  let there = false, host: HTMLElement | null = null;
  const look = async (d: ItemDetails): Promise<void> => {
    if (there || !d.owned || !d.assetType || ctx.signal.aborted) return;
    there = true;
    host ??= itemRow(ctx, "wear");
    showRow(host, false);
    try { showRow(host, await wearControl(ctx, host, { id: item.id, name: d.name ?? `Item ${item.id}`, assetTypeId: d.assetType })); } catch (e) { there = false; throw e; } // a lost answer: the next look fills the same row
  };
  await look(await detailsOf(ask, item));
  whenBought(ctx, ask, item, look);
};
