// Reads a list page by page, with a limit. A failed page rejects: half a list is never shown as the whole one.
import type { Ctx } from "../../core";
import { pages as follow } from "../../core/net";
import { page } from "./logic/read";

export type Pages = { rows: unknown[]; /** false: the limit came first, there is more. */ whole: boolean };
export async function pages(ctx: Ctx, url: string, o: { max: number; private?: boolean; gap?: number; onPage?: (rows: number) => void }): Promise<Pages> {
  let n = 0;
  const r = await follow<unknown>(ctx, (cursor) => cursor ? `${url}&cursor=${encodeURIComponent(cursor)}` : url, {
    max: o.max, maxAge: 300_000, ...(o.private ? { private: true } : {}), ...(o.gap ? { gap: o.gap } : {}),
    parse: (raw) => { const p = page(raw); return { items: p.rows, next: p.next }; }, onPage: (rows) => o.onPage?.(n += rows.length),
  });
  if (r.error) throw r.error;
  return { rows: r.items, whole: r.complete };
}
