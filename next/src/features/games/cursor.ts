// Reads a list page by page, with a limit.
import type { Ctx } from "../../core";
import { read } from "../../core/net";
import { page, type Page } from "./logic/read";

export type Pages = { rows: unknown[]; /** false: the limit came first, there is more. */ whole: boolean };
export async function pages(ctx: Ctx, url: string, o: { max: number; ttl?: number; private?: boolean; pause?: number; onPage?: (rows: number) => void }): Promise<Pages> {
  const rows: unknown[] = [];
  let next: string | null = null;
  for (let i = 0; i < o.max; i++) {
    if (i && o.pause) await new Promise((r) => setTimeout(r, o.pause));
    const p: Page = await read(ctx, next ? `${url}&cursor=${encodeURIComponent(next)}` : url, { ttl: o.ttl ?? 300_000, private: o.private, parse: (r) => page(r) });
    rows.push(...p.rows);
    o.onPage?.(rows.length);
    if (!p.next || p.next === next) return { rows, whole: true };
    next = p.next;
  }
  return { rows, whole: false };
}
