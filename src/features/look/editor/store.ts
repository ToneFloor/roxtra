// Changing the saved layout. One edit at a time, in every tab: read, change, show, write. If it can't be read, nothing is written.
import { readKeys } from "../../../core";
import { update } from "../../../core/store";
import { reorder } from "../../../ui/flow.shared";
import { sectionWrap } from "../home/sections";
import { ICONS, LISTS } from "../layout/live";
import { addLink, normalizeLayout, removeLink, tooLong, type LayoutCfg, type ListCfg, type Region } from "../layout/model";
import { LAYOUT_KEY, showLayout } from "../public";

export const homeBox = (): HTMLElement | null => sectionWrap(document.querySelector(".game-home-page-container .friend-carousel-container"));
const REGIONS: readonly Region[] = ["sidebar", "topbar", "home"];
const boxes = (r: Region): HTMLElement[] => r === "home" ? [homeBox()].filter((b) => b !== null) : [...document.querySelectorAll<HTMLElement>(r === "topbar" ? `${LISTS[r]},${ICONS}` : LISTS[r])];

/** Put `raw` on the page. The rows that change place glide there. */
function show(raw: LayoutCfg, regions: readonly Region[]): void {
  regions.flatMap(boxes).reduce<() => void>((run, box) => () => void reorder(box, run), () => showLayout(raw))();
}

export type Step = { before: LayoutCfg; next: LayoutCfg; regions: Region[] };
function step(raw: unknown, change: (now: LayoutCfg) => Partial<LayoutCfg> | null): Step | null {
  const before = normalizeLayout(raw), patch = change(before);
  if (!patch) return null;
  if (REGIONS.some((r) => patch[r] && tooLong(patch[r]))) throw new Error("That is more rows than a layout can hold.");
  return { before, next: normalizeLayout({ ...before, ...patch }), regions: REGIONS.filter((r) => patch[r]) };
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
let last: Promise<unknown> = Promise.resolve();
/** `change` gets what is stored now and returns the lists it changes, or null for nothing; it may be asked again, so it only computes.
 *  The page shows it at once and goes back when it could not be saved. Resolves with what was done, null: nothing. */
export function editLayout(change: (now: LayoutCfg) => Partial<LayoutCfg> | null): Promise<Step | null> {
  const run = async (): Promise<Step | null> => {
    const first = step((await readKeys([LAYOUT_KEY]))[LAYOUT_KEY], change);
    if (!first) return null;
    show(first.next, first.regions);
    let saved = null as Step | null;
    try { await update([LAYOUT_KEY], (have) => (saved = step(have[LAYOUT_KEY], change)) && { [LAYOUT_KEY]: saved.next }); } catch (e) { show(first.before, first.regions); throw e; }
    const next = saved?.next ?? first.before; // another tab was faster: show what is stored
    if (!same(next, first.next)) show(next, first.regions);
    return saved;
  };
  const p = last.then(run, run); // one after the other: the second edit builds on the first
  last = p.catch(() => {});
  return p;
}
/** The edit from `was` to `then` only removed a link, and the list changed since: the link goes back to its place in the list of now. null: it was something else, or there is no room. */
function linkBack(was: ListCfg, then: ListCfg, now: ListCfg): ListCfg | null {
  const l = was.links.find((x) => same(removeLink(was, x.key), then));
  if (!l) return null;
  const { list, error } = addLink(now, l.label, l.url), key = list.order.at(-1)!; // a newer link may have its old key
  if (error) return null;
  const next = was.order.slice(was.order.indexOf(l.key) + 1).find((k) => now.order.includes(k));
  return { ...list, order: next ? now.order.flatMap((k) => k === next ? [key, k] : [k]) : list.order, hidden: was.hidden.includes(l.key) ? [...list.hidden, key] : list.hidden };
}
/** Takes one edit back. false: its lists were changed again since, so nothing was done. Only a removed link comes back all the same. */
export const undoLayout = async ({ before, next, regions }: Step): Promise<boolean> =>
  !!await editLayout((now) => {
    if (regions.every((r) => same(now[r], next[r]))) return Object.fromEntries(regions.map((r) => [r, before[r]]));
    const [r] = regions, list = r && regions.length === 1 ? linkBack(before[r], next[r], now[r]) : null;
    return r && list ? { [r]: list } : null;
  });
