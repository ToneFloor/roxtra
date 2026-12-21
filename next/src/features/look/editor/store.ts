// Changing the saved layout. One edit at a time, in every tab: read, change, show, write. If it can't be read, nothing is written.
import { reorder } from "../../../ui/flow.shared";
import { sectionWrap } from "../home/sections";
import { LISTS } from "../layout/live";
import { normalizeLayout, tooLong, type LayoutCfg, type Region } from "../layout/model";
import { LAYOUT_KEY, showLayout } from "../public.shared";

export const homeBox = (): HTMLElement | null => sectionWrap(document.querySelector(".game-home-page-container .friend-carousel-container"));
const REGIONS: readonly Region[] = ["sidebar", "topbar", "home"];
const boxes = (r: Region): HTMLElement[] => r === "home" ? [homeBox()].filter((b) => b !== null) : [...document.querySelectorAll<HTMLElement>(LISTS[r])];

/** Put `raw` on the page. The rows that change place glide there. */
function show(raw: LayoutCfg, regions: readonly Region[]): void {
  regions.flatMap(boxes).reduce<() => void>((run, box) => () => void reorder(box, run), () => showLayout(raw))();
}

/** `change` gets what is stored now and returns the lists it changes, or null for nothing. Resolves with the layout from before. */
export const editLayout = (change: (now: LayoutCfg) => Partial<LayoutCfg> | null): Promise<LayoutCfg | null> => navigator.locks.request(LAYOUT_KEY, async () => {
  const raw = (await chrome.storage.local.get(LAYOUT_KEY))[LAYOUT_KEY], before = normalizeLayout(raw), patch = change(before);
  if (!patch) return null;
  if (REGIONS.some((r) => patch[r] && tooLong(patch[r]))) throw new Error("That is more rows than a layout can hold.");
  const next = normalizeLayout({ ...before, ...patch }), regions = REGIONS.filter((r) => patch[r]);
  show(next, regions);
  try { await chrome.storage.local.set({ [LAYOUT_KEY]: next }); } catch (e) { show(before, regions); throw e; }
  return before;
});
