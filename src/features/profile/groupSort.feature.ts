// "Sort" at a profile's Communities: by name, or all of them in a grid. Roblox's tiles stay where they are in the document, only CSS moves them.
import { h, type Feature, type Start } from "../../core";
import { byName } from "../../core/format";
import { readKeys } from "../../core/store";
import { button, enter, mount, oops } from "../../ui";
import { iDown } from "../../ui/icons";

const SECTION = ".profile-communities", TILE = `${SECTION} :is(#collection-carousel-item,[class*="-carouselItem"])`, GRID = "data-rx-ggrid", KEY = "rx.profile.groupGrid", ORDER = "rx.profile.groupSort";
export const feature: Feature = { on: "profile.groupFilters", pages: ["profile"], when: { near: TILE } };

type Sort = "" | "az" | "za";
const SORTS: readonly (readonly [Sort, string])[] = [["", "Roblox order"], ["az", "Name: A to Z"], ["za", "Name: Z to A"]];

/** For each name its place, from 1. Equal names keep Roblox's order. All 0: Roblox's order. */
export function placesOf(names: readonly string[], sort: Sort): number[] {
  const out = names.map(() => 0);
  if (sort) names.map((name, i) => ({ name, i })).sort((a, b) => sort === "az" ? byName(a.name, b.name) : byName(b.name, a.name)).forEach(({ i }, place) => { out[i] = place + 1; });
  return out;
}

/** The heading, with everything Roblox wraps it in: beside that, Sort is in no link and stands in the section itself. */
function heading(): Element | null {
  let e = document.querySelector(`${SECTION} h2`);
  while (e?.parentElement && !e.parentElement.matches(SECTION)) e = e.parentElement;
  return e;
}
/** The first text on a tile that is Roblox's. */
function nameOf(tile: Element): string {
  const title = tile.querySelector(".base-tile-title")?.textContent?.trim(), box = tile.querySelector(".base-tile-metadata");
  if (title || !box) return title ?? "";
  const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) if (words.currentNode.textContent?.trim() && !words.currentNode.parentElement?.closest('[class^="rx-"],[class*=" rx-"]')) return words.currentNode.textContent.trim();
  return "";
}

export const start: Start = async (ctx) => {
  const kept = await readKeys([KEY, ORDER]).catch(() => ({} as Record<string, unknown>));
  let grid = kept[KEY] === true, sort: Sort = SORTS.find(([v]) => v === kept[ORDER])?.[0] ?? "", due = false, take: (() => unknown) | null = null, row: HTMLElement | null = null;
  const tiles = new Set<HTMLElement>(), host = h("div", { "data-rx": "group-sort" });
  ctx.style(`${SECTION}{position:relative}[data-rx=group-sort]{position:absolute;right:-10px;z-index:2;display:flex;align-items:center}
[${GRID}]{flex-wrap:wrap!important;transform:none!important;max-width:100%;height:auto!important;row-gap:12px}${SECTION}:has([${GRID}]) .scroll-arrow{display:none!important}`);

  const inOrder = () => [...tiles].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  const lay = () => {
    const list = inOrder(), places = placesOf(sort ? list.map(nameOf) : list.map(() => ""), sort), now = list[0]?.parentElement ?? null;
    list.forEach((t, i) => { t.style.order = places[i] ? String(places[i]) : ""; });
    if (row !== now) row?.removeAttribute(GRID);
    row = now; row?.toggleAttribute(GRID, grid);
  };
  /** The button shows the order that is on, like the kit's `select`. */
  const order = () => SORTS.find(([v]) => v === sort)![1];
  const show = () => { sorter.set({ label: order() }); sorter.el.setAttribute("aria-label", `Sort: ${order()}`); };
  const change = (choice: Record<string, unknown>) => {
    show();
    if (row) void import("../../ui/flow.shared").then((m) => row && m.reorder(row, lay)).catch(oops);
    void chrome.storage.local.set(choice).catch(oops); // last: it throws in a tab from before an update
  };

  const sorter = button({ label: order(), icon: iDown, kind: "quiet", size: "s", onPress: () => void import("../../ui/float.shared").then((m) => m.openMenu(sorter.el, { label: "Communities", items: [
    ...SORTS.map(([value, label]) => ({ label, checked: sort === value, onPress: () => change({ [ORDER]: sort = value }) })), "line",
    { label: "Show all in a grid", checked: grid, onPress: () => change({ [KEY]: grid = !grid }) },
  ] })).catch(oops) });
  sorter.el.setAttribute("aria-haspopup", "menu"); show();
  mount(host, { signal: ctx.signal }).box.append(sorter.el);

  /** Many tiles at once cause one round, before the browser draws them. */
  const soon = () => {
    if (due) return;
    due = true;
    queueMicrotask(() => {
      due = false;
      if (ctx.signal.aborted) return;
      lay();
      if (tiles.size < 2) { void take?.(); take = null; return; }
      if (take) return;
      ctx.frame(() => {
        const head = document.querySelector(`${SECTION} h2`), line = head?.getBoundingClientRect(), section = head?.closest(SECTION)?.getBoundingClientRect();
        return line && section && { top: `${line.top - section.top}px`, height: `${line.height}px` };
      }, (at) => {
        if (!at || take || tiles.size < 2) return;
        Object.assign(host.style, at);
        take = ctx.place(host, { at: heading, where: "after" });
        void enter(host, { from: "fade" });
      });
    });
  };
  ctx.each<HTMLElement>(TILE, (t) => { tiles.add(t); soon(); return () => { tiles.delete(t); t.style.order = ""; soon(); }; }, { attrs: ["href"] }); // Roblox reuses tiles while its row scrolls
  ctx.undo(() => row?.removeAttribute(GRID));
};
