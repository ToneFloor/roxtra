// "Sort badges" on a game's badge list. Any order but Roblox's own hides Roblox's rows and shows ours, made like them, over all badges of the game.
import { h, type Feature, type Start } from "../../core";
import { date, number } from "../../core/format";
import { thumb } from "../../core/lookups";
import { button, mount } from "../../ui";
import { select } from "../../ui/float.shared";
import { failed, reorder, swap } from "../../ui/flow.shared";
import { badgeList, BOX, inHeader, setSorted, type BadgeList } from "./badgedata.shared";
import { gameOf } from "./game.shared";
import { BADGE_SORTS, PAGE_SIZE, pageCount, rarityText, readSort, sortBadges, type BadgeInfo, type BadgeSort } from "./logic/badges";
import { pic } from "./pic";
import { MUTED } from "./words";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeSort"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };

const KEY = "rx.badgeSort", MARK = "data-rx-sorted";
/** A browser that blocks storage throws at every touch: then there is nothing, and the order lasts for this page. */
const stored = <T>(touch: () => T): T | null => { try { return touch(); } catch { return null; } };

const STATS: [label: string, value: (b: BadgeInfo) => string][] = [
  ["Rarity", (b) => b.winRate === null ? "?" : rarityText(b.winRate)],
  ["Won Yesterday", (b) => number(b.pastDay)],
  ["Won Ever", (b) => number(b.awarded)],
];
/** The orders that go by a date also show it. */
const DATED: Partial<Record<BadgeSort, { word: string; of: "created" | "updated" }>> = {
  newest: { word: "Created", of: "created" }, oldest: { word: "Created", of: "created" }, updated: { word: "Updated", of: "updated" },
};

const AIR = 16; // px between Roblox's bar and our list after a page turn
// !important: the grid look gives every list in here a display of its own
const CSS = `${BOX}[${MARK}]>:not(.container-header,.rx-sorted-list,.rx-bmore,[data-rx-slot],.rx-badge-progress),${BOX}:not([${MARK}])>:is(.rx-sorted-list,.rx-bmore){display:none!important}
.rx-sorted-list{scroll-margin-top:calc(var(--rx-top,40px) + ${AIR}px)}.rx-bmore{margin-top:var(--rx-s3)}.rx-bmore[hidden]{display:none}
.rx-pic{display:block;width:150px;max-width:100%;aspect-ratio:1;overflow:hidden;border-radius:var(--rx-r2);background:var(--rx-surface-3)}.rx-pic>img{display:block;width:100%;height:100%;object-fit:cover}
.rx-badge-when{margin:var(--rx-s1) 0 0;font-size:12px;line-height:16px;color:${MUTED}}`;
const HEAD = `.rx{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:var(--rx-s2)}.k-fa{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2)}.k-fa .k-btn{height:32px;padding:0 12px;font-size:13px}`;
const FOOT = `.rx{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:var(--rx-s3)}.note{flex-basis:100%;text-align:center}`;

const focus = (el: HTMLElement | null | undefined) => el?.focus({ preventScroll: true });

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  let order = readSort(stored(() => localStorage.getItem(KEY)));
  /** What the game's list held when it was read; null before that. */
  let found: BadgeList | null = null;
  /** The same badges in the order of the menu. */
  let sorted: BadgeInfo[] = [];
  /** The page on screen; in the growing list the last one that was added. */
  let page = 0, rows = h("ul");

  function row(b: BadgeInfo): HTMLElement {
    const picture = pic(thumb(ctx, "badges/icons", b.id));
    picture.classList.add("rx-pic", "thumbnail-2d-container", "badge-image-container");
    const words = h("div", { class: "badge-data-container" }, h("div", { class: "font-header-2 badge-name" }, b.name), h("p", { class: "para-overflow" }, b.description));
    const dated = DATED[order], day = dated && date(b[dated.of]);
    if (day) words.append(h("div", { class: "rx-badge-when" }, `${dated.word} ${day}`));
    const numbers = STATS.map(([label, value]) => h("li", null, h("div", { class: "text-label" }, label), h("div", { class: "font-header-2 badge-stats-info" }, value(b))));
    const link = h("a", { href: `https://www.roblox.com/badges/${b.id}`, "aria-label": b.name }, picture);
    return h("li", { class: "stack-row badge-row" }, h("div", { class: "badge-image" }, link), h("div", { class: "badge-content" }, words, h("ul", { class: "badge-stats-container" }, numbers)));
  }
  function rowsOnPage(): HTMLElement[] {
    const first = page * PAGE_SIZE;
    return sorted.slice(first, first + PAGE_SIZE).map(row);
  }

  const list = h("div", { class: "rx-sorted-list" }), foot = h("div", { class: "rx-bmore" });
  const turner = (label: string, by: 1 | -1) => button({ label, size: "s", onPress: () => go(by) });
  const back = turner("Previous", -1), onward = turner("Next", 1), more = turner("Load more", 1);
  const say = h("span", { class: "muted num", role: "status" }), note = h("p", { class: "small muted note" });

  function controls(): void {
    const pages = pageCount(sorted.length), at = page + 1, end = at === pages, single = pages === 1;
    const paged = ctx.get("games.badgePaging"), whole = !!found?.whole;
    for (const [b, stop] of [[back, 1], [onward, pages]] as const) { b.set({ disabled: at === stop }); b.el.hidden = single || !paged; }
    more.el.hidden = end || paged;
    say.textContent = single ? "" : paged ? `Page ${at} of ${pages}` : end && whole ? `All ${number(sorted.length)} badges shown` : "";
    note.textContent = whole ? "" : `Only the first ${number(sorted.length)} badges were sorted. This game has more.`;
    note.hidden = whole; foot.hidden = single && whole;
  }
  /** Draws the sorted list from its first page. */
  function draw(): void {
    page = 0;
    rows = h("ul", { class: "stack-list" }, rowsOnPage());
    void swap(list, rows); controls();
  }
  function go(by: 1 | -1): void {
    const paged = ctx.get("games.badgePaging"), had = document.activeElement === foot;
    page += by;
    const fresh = rowsOnPage();
    if (paged) {
      rows = h("ul", { class: "stack-list" }, fresh);
      void swap(list, rows, { from: by > 0 ? "right" : "left" });
    } else void reorder(rows, () => rows.append(...fresh));
    controls();
    // the pressed button may be off or gone now: the keyboard goes on beside it, or in the new rows
    if (had && paged && (page === 0 || page === pageCount(sorted.length) - 1)) focus((by > 0 ? back : onward).el);
    else if (had && more.el.hidden && !paged) focus(fresh[0]?.querySelector("a"));
    if (paged && list.getBoundingClientRect().top < parseFloat(getComputedStyle(list).scrollMarginTop) - AIR) list.scrollIntoView();
  }

  let showing = false;
  function show(on: boolean): void {
    showing = on;
    for (const el of document.querySelectorAll(BOX)) el.toggleAttribute(MARK, on);
    setSorted(on && found ? { ids: sorted.map((b) => b.id), whole: found.whole } : null);
    if (on) draw(); else list.replaceChildren();
  }

  const host = h("div", { class: "rx-bsort" }), wrong = h("div");
  const menu = select<BadgeSort>({
    label: "Sort badges", hideLabel: true, size: "s", choices: [...BADGE_SORTS], value: order,
    onChange(picked) {
      stored(() => localStorage.setItem(KEY, picked));
      void use(picked);
    },
  });
  /** Is this still the order to show? An answer can come after a newer choice, or after the feature stopped. */
  const wanted = (one: BadgeSort) => order === one && !ctx.signal.aborted;
  /** Fills `found`, or says beside the menu that it could not. */
  function fetchFor(one: BadgeSort): Promise<void> {
    menu.set({ disabled: true });
    return badgeList(ctx, game!.universeId).then(
      (answer) => { found = answer; },
      (why: unknown) => { if (wanted(one)) wrong.replaceChildren(failed("The badges couldn't be read.", why, () => void use(one))); },
    );
  }
  async function use(next: BadgeSort): Promise<void> {
    const inHead = document.activeElement === host, ours = next !== "default";
    order = next;
    wrong.replaceChildren();
    if (ours && !found) await fetchFor(next);
    if (!wanted(next)) return;
    menu.set({ disabled: false });
    // a menu that was off, or "Try again" that left, lost the focus: back to the menu, unless the user went on elsewhere
    if (inHead && (!document.activeElement || document.activeElement === document.body)) focus(menu.el);
    if (!ours) sorted = [];
    else if (found) sorted = sortBadges(found.badges, next);
    else return; // the read failed: Roblox's list stays
    show(ours);
  }

  ctx.style(CSS);
  mount(host, { signal: ctx.signal, css: HEAD }).box.append(wrong, menu.el);
  mount(foot, { signal: ctx.signal, css: FOOT }).box.append(back.el, say, onward.el, more.el, note);
  inHeader(ctx, host, 1);
  ctx.place(list, { at: BOX, where: "last" });
  ctx.place(foot, { at: BOX, where: "last" }); // not "after" the list: the core moves only what is "last" behind rows that arrive late
  ctx.each(BOX, (el) => { el.toggleAttribute(MARK, showing); return () => el.removeAttribute(MARK); });
  ctx.undo(() => setSorted(null));
  ctx.watch(["games.badgePaging"], () => { if (showing) draw(); });
  if (order !== "default") await use(order);
};
