// Home's sections as the editor lists them.
import { homePlan, liveSections, sectionLabel, TOP_KEYS } from "../home/sections";
import type { Entry, ListCfg, LiveItem } from "../layout/model";
import type { Plan } from "../layout/order";

/** The sections with a name, "Recommended For You (2)" for a second one. */
export function liveLabeled(wrap: Element): LiveItem[] {
  return liveSections(wrap).flatMap(({ el, key }) => {
    if (!key) return [];
    const [, base = key, n] = /^(.*?)(?:#(\d+))?$/.exec(key) ?? [], label = sectionLabel(el, base);
    return [{ key, label: n ? `${label} (${n})` : label }];
  });
}
/** In the order the page shows them now: our own boxes nobody placed, the placed ones, the rest as Roblox has them. */
export function homeEntries(plan: Plan | null, live: readonly LiveItem[]): Entry[] {
  const order = plan?.order ?? [], top: readonly string[] = TOP_KEYS;
  const rank = (k: string) => { const i = order.indexOf(k), t = top.indexOf(k); return i >= 0 ? i + 1 : t >= 0 ? t - top.length : order.length + 1; };
  return [...new Map([...live].reverse().map((s) => [s.key, s])).values()].reverse()
    .sort((a, b) => rank(a.key) - rank(b.key)).map((s) => ({ key: s.key, label: s.label, hidden: !!plan?.hidden.includes(s.key) }));
}
/** The event banner's switch is the setting home.hideEvent, never part of the layout. */
export const toSaved = (entries: readonly { key: string; hidden: boolean }[]): ListCfg => ({ order: entries.map((e) => e.key), hidden: entries.filter((e) => e.hidden && e.key !== "event").map((e) => e.key), links: [] });
export { homePlan };
