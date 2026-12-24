// A page's side of the Rolimons table: some asset ids in, their rows out. The worker decides whether anything is downloaded.
import { send } from "../../../core/messages";
import { askItems } from "../messages";
import { parseRolimonsRows, type RolimonsItem } from "./table";

export type Values = { items: Map<number, RolimonsItem>; at: number; stale: boolean };
/** null: no values at all right now. `wait`: look for a newer table first. */
export async function rolimonsValues(ids: Iterable<number>, wait = false): Promise<Values | null> {
  const want = [...new Set(ids)].filter((n) => Number.isSafeInteger(n) && n > 0), out: Values = { items: new Map(), at: 0, stale: false };
  if (!want.length) return null;
  for (let i = 0; i < want.length; i += 400) {
    const r = await send(askItems, { ids: want.slice(i, i + 400), wait }).catch(() => null);
    if (!r?.ok) return null;
    if (i && r.fetchedAt !== out.at) return rolimonsValues(want, wait); // the table was renewed between two parts: one answer, one table
    for (const [id, it] of parseRolimonsRows(r.rows)) out.items.set(id, it);
    out.at = r.fetchedAt; out.stale = r.stale;
  }
  return out;
}
