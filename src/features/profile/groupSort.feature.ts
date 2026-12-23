// "Sort" at a profile's Communities: by name, and all tiles in a grid. Roblox's tiles stay where they are, only CSS moves them.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/groupFilters.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { readKeys } from "../../core/store";
import { button, mount, oops } from "../../ui";
import { iDown } from "../../ui/icons";

const BOX = ".profile-communities", TILE = `${BOX} :is(#collection-carousel-item,[class*="-carouselItem"])`, KEY = "rx.profile.groupGrid";
export const feature: Feature = { on: "profile.groupFilters", pages: ["profile"], when: { near: TILE } };

const SORTS = [["", "Roblox order"], ["az", "A to Z"], ["za", "Z to A"]] as const;
type Sort = (typeof SORTS)[number][0];
/** Place of each name, 1 for the first; equal names stay in Roblox's order. Roblox's own order has none. */
export const placesOf = (names: readonly string[], sort: Sort): number[] => {
  const at = names.map((_, i) => i), by = sort === "za" ? -1 : 1;
  if (sort) at.sort((a, b) => names[a]!.localeCompare(names[b]!) * by || a - b);
  const out: number[] = [];
  at.forEach((i, n) => { out[i] = sort ? n + 1 : 0; });
  return out;
};
const nameOf = (tile: Element) => (tile.querySelector(".base-tile-title,.base-tile-metadata span:not([class^=rx-])") ?? tile).textContent?.trim() ?? "";

export const start: Start = async (ctx) => {
  const tiles = () => [...document.querySelectorAll<HTMLElement>(TILE)];
  if (tiles().length < 2) return;
  let sort: Sort = "", grid = (await readKeys([KEY]))[KEY] === true;
  const apply = () => {
    const all = tiles(), at = placesOf(all.map(nameOf), sort);
    all.forEach((t, i) => { t.style.order = at[i] ? String(at[i]) : ""; });
    all[0]?.parentElement?.toggleAttribute("data-rx-ggrid", grid);
  };
  ctx.style(`${BOX}{position:relative}${BOX} h2{anchor-name:--rx-gsort}[data-rx-ggrid]{flex-wrap:wrap!important;overflow:visible!important;transform:none!important;row-gap:16px!important}${BOX}:has([data-rx-ggrid]) .scroll-arrow{display:none!important}`);
  const change = async () => {
    const row = tiles()[0]?.parentElement;
    if (row) await (await import("../../ui/flow.shared")).reorder(row, () => { if (!ctx.signal.aborted) apply(); });
  };
  const host = h("div", { "data-rx": "group-sort", style: "position:absolute;top:anchor(--rx-gsort center,14px);translate:0 -50%;inset-inline-end:-10px;z-index:1" }); // on the heading's own line: nothing moves
  const sorter = button({ label: "Sort", icon: iDown, size: "s", kind: "quiet", onPress: () => import("../../ui/float.shared").then(({ openMenu }) => openMenu(sorter.el, { label: "Communities", items: [
    ...SORTS.map(([id, label]) => ({ label, checked: sort === id, onPress: () => { sort = id; change().catch(oops); } })), "line",
    { label: "Show all in a grid", checked: grid, onPress: () => { grid = !grid; void chrome.storage.local.set({ [KEY]: grid }); change().catch(oops); } }] })) });
  mount(host, { signal: ctx.signal }).box.append(sorter.el);
  ctx.place(host, { at: BOX, where: "first" });
  let due = false;
  ctx.each(TILE, () => { // Roblox adds tiles while its row scrolls
    if (due || !sort && !grid) return;
    due = true; requestAnimationFrame(() => { due = false; if (!ctx.signal.aborted) apply(); });
  });
  ctx.undo(() => { sort = ""; grid = false; apply(); });
};
