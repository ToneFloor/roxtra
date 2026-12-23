// What a run of account actions did, in words. Three endings are kept apart: done, refused (nothing happened) and unknown (it may have worked).
import type { BulkResult } from "../../core/bulk";
import { number } from "../../core/format";

export type Tally<T> = { readonly done: T[]; readonly refused: { readonly item: T; readonly why: string }[]; readonly unknown: T[]; /** Never sent. */ readonly left: T[] };
const WHY: Readonly<Record<string, string>> = { account: "another account is logged in", unchecked: "Roblox did not say who is logged in", rate: "Roblox is limiting requests", challenge: "Roblox wants a security check first", cancelled: "stopped" };

export function tally<T>(all: readonly T[], results: readonly BulkResult<T>[]): Tally<T> {
  const sent = new Set(results.map((r) => r.item)), t: Tally<T> = { done: [], refused: [], unknown: [], left: all.filter((x) => !sent.has(x)) };
  for (const { item, outcome: o } of results) {
    if (o.state === "done") t.done.push(item);
    else if (o.state === "unknown") t.unknown.push(item);
    else if (o.why === "cancelled") t.left.push(item);
    else t.refused.push({ item, why: WHY[o.why] ?? `Roblox said no (${o.status})` });
  }
  return t;
}
/** "Exiled 1 of 3. 1 refused (Roblox said no (403)). 1 may or may not have worked, check them on Roblox: @ada. 0 not done." `name` null: names that streamer mode may hide are shown elsewhere, masked. */
export function afterRun<T>(verb: string, total: number, t: Tally<T>, name: ((x: T) => string) | null): string {
  const why = [...new Set(t.refused.map((r) => r.why))].join(", ");
  return [`${verb} ${number(t.done.length)} of ${number(total)}.`, t.refused.length && `${number(t.refused.length)} refused: ${why}.`,
    t.unknown.length && `${number(t.unknown.length)} may or may not have worked, check them on Roblox${name ? `: ${t.unknown.map(name).join(", ")}` : ""}.`, t.left.length && `${number(t.left.length)} not done.`].filter(Boolean).join(" ");
}
