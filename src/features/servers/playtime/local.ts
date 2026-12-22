// What this computer recorded for one game. Its own file: 14 months of days are only read when Roblox has no figure, or for the label's hover text.
import { dayKey, formatDuration, formatHours, totalInWindow, universeForPlace } from "./model";
import { readPlaytime } from "./store";

export type Local = { played: string; more: string };
export async function local(uid: number, universe: string | null, place: number): Promise<Local | null> {
  const today = dayKey(Date.now()), { days, games } = await readPlaytime(uid, today), u = universe ?? universeForPlace(games, place), sum = (n: number) => totalInWindow(days, today, n, u!);
  const total = u ? sum(400) : 0;
  return total > 0 ? { played: `Played ${formatHours(total)}`, more: `On this computer: ${formatDuration(sum(7))} in 7 days, ${formatDuration(sum(30))} in 30 days, ${formatDuration(total)} in all.` } : null;
}
