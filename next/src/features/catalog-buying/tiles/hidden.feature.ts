// Games on the Hidden list stay away on Home and Charts, from the first paint.
import type { Feature, Start } from "../../../core";
import { hiddenList, onHiddenList } from "../../discover-chat/public";
import { GONE, mark, setStored, showAll } from "./hidden.shared";
import { TILE } from "./logic";

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileHide"] }, pages: ["home", "charts"], when: { appears: TILE } };
export const start: Start = async (ctx) => {
  ctx.style(`[${GONE}]{display:none!important}`);
  const take = (s: Awaited<ReturnType<typeof hiddenList>>) => setStored(Object.keys(s.items).map(Number));
  ctx.undo(showAll);
  try { take(await hiddenList()); } catch { /* not readable: nothing is hidden, and the Hidden list on Charts says why */ }
  if (ctx.signal.aborted) return;
  ctx.undo(onHiddenList(take));
  ctx.each(TILE, (tile) => { mark(tile); }, { attrs: ["href", "id"] });
};
