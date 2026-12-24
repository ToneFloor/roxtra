// Which communities, and how many Robux each has. The requests are the community pages' own.
import { outdated } from "../../../core/net";
import { communityApi } from "../../communities/public";
import type { Life } from "../net";

/** robux null: Roblox doesn't show it to me. undefined: it could not be read now. */
export type Fund = { id: number; name: string; robux: number | null | undefined };
const FRESH = 300_000, key = (me: number) => `rx.funds.${me}`;
export const idsIn = (text: string): number[] => [...new Set((text.match(/\d+/g) ?? []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 20);
export const sumOf = (list: readonly Fund[]): { total: number; unread: number } => ({ total: list.reduce((n, g) => n + (g.robux ?? 0), 0), unread: list.filter((g) => typeof g.robux !== "number").length });

/** Roblox's scripts can write here too: it is only shown. */
export function kept(me: number, ids: string): Fund[] | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(key(me)) ?? "null") as { at: number; ids: string; list: Fund[] } | null;
    return v && !outdated(v.at) && v.ids === ids && Math.abs(Date.now() - v.at) < FRESH && v.list.every((g) => Number.isSafeInteger(g.id) && typeof g.name === "string" && (g.robux === null || Number.isSafeInteger(g.robux))) ? v.list : null;
  } catch { return null; }
}
/** The communities named in the setting, else the ones I own, ten at most. One after another: Roblox limits these requests tightly. `lost` gets the error of each one that couldn't be read. */
export async function fundsOf(ctx: Life, me: number, ids: string, lost: (e: unknown) => void): Promise<Fund[]> {
  const api = await communityApi(), mine = await api.myCommunities(ctx, me), asked = idsIn(ids);
  const groups = asked.length ? asked.map((id) => mine.get(id) ?? { id, name: `Community ${id}` }) : [...mine.values()].filter((g) => g.owned).slice(0, 10), list: Fund[] = [];
  for (const { id, name } of groups) list.push({ id, name, robux: await api.funds(ctx, id).catch((e: unknown): undefined => { lost(e); }) });
  if (!ctx.signal.aborted && list.every((g) => g.robux !== undefined)) try { sessionStorage.setItem(key(me), JSON.stringify({ at: Date.now(), ids, list })); } catch { /* full: asked again on the next page */ }
  return list;
}
