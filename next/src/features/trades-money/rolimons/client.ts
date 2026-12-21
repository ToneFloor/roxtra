// A page's side of the Rolimons table: some asset ids in, their rows out. The worker decides whether anything is downloaded.
import { ask } from "../net";
import { parseRolimonsRows, type RolimonsItem } from "./table";

export type Values = { items: Map<number, RolimonsItem>; at: number; stale: boolean };
/** null: no values at all right now. */
export async function rolimonsValues(ids: Iterable<number>): Promise<Values | null> {
  const want = [...new Set(ids)].filter((n) => Number.isSafeInteger(n) && n > 0), out: Values = { items: new Map(), at: 0, stale: false };
  if (!want.length) return null;
  for (let i = 0; i < want.length; i += 400) {
    const r = await ask("rx-rolimons", { ids: want.slice(i, i + 400) }).catch(() => null) as { ok?: boolean; rows?: unknown; fetchedAt?: number; stale?: boolean } | null;
    if (r?.ok !== true) return null;
    for (const [id, it] of parseRolimonsRows(r.rows)) out.items.set(id, it);
    out.at = Number(r.fetchedAt) || 0; out.stale = r.stale === true;
  }
  return out;
}
