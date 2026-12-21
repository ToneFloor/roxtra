// The Avatar row: Wear / Take off for an item you own. The control, its question and the one request behind it are the avatar area's.
import type { Feature, Start } from "../../core";
import { wearControl } from "../avatar/public.shared";
import { viewer } from "../../core/net";
import { asker } from "./ask";
import { detailsOf } from "./data";
import { DETAILS_ROW, itemOf } from "./page.shared";
import { itemRow, showRow } from "./card.shared";

export const feature: Feature = { on: { all: ["items.extras", "items.wear"] }, pages: ["item"], when: { near: DETAILS_ROW } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx);
  if (!item || !viewer()) return;
  const d = await detailsOf(asker(ctx), item);
  if (!d.owned || !d.assetType || ctx.signal.aborted) return;
  const host = itemRow(ctx, "wear");
  showRow(host, false);
  showRow(host, await wearControl(ctx, host, { id: item.id, name: d.name ?? `Item ${item.id}`, assetTypeId: d.assetType }));
};
