// Reads the playtime log of one account. Only the playtime feature writes it.
import type { Ctx } from "../../../core";
import { dayKey, mergeMonths, playtimeKeys, type DayMap } from "../../servers/public.shared";

const keys = (me: number) => playtimeKeys(dayKey(Date.now()), me);
export const myDays = async (me: number): Promise<DayMap> => mergeMonths(await chrome.storage.local.get(keys(me)), me);
export function onMyDays(ctx: Pick<Ctx, "undo">, me: number, run: () => void): void {
  const changed = (c: Record<string, unknown>, area: string) => { if (area === "local" && keys(me).some((k) => k in c)) run(); };
  chrome.storage.onChanged.addListener(changed);
  ctx.undo(() => chrome.storage.onChanged.removeListener(changed));
}
