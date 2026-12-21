// A sort menu on the badge list, with pages. The whole list is read only when a sort is picked.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeSort.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Paging derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { button, mount } from "../../ui";
import { select } from "../../ui/float.shared";
import { swap } from "../../ui/flow.shared";
import { badgeList, BOX, setSorted, type BadgeList } from "./badgedata.shared";
import { gameOf } from "./game.shared";
import { BADGE_SORTS, PAGE_SIZE, pageCount, rarityLabel, readSort, sortBadges, type BadgeInfo, type BadgeSort } from "./logic/badges";
import { pic } from "./pic";
import { date, whole } from "./words";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeSort"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };
const KEY = "rx.badgeSort";

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  let sort: BadgeSort = "default", all: BadgeList | null = null, sorted: BadgeInfo[] = [], at = 0, turn = 0;
  try { sort = readSort(localStorage.getItem(KEY)); } catch { /* blocked: default order */ }
  const paged = () => ctx.get("games.badgePaging");

  ctx.style(`${BOX}>.container-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
${BOX}[data-rx-sorted]>:not(.container-header,.rx-sorted-list,.rx-bmore,.rx-badge-progress){display:none!important}.rx-sorted-list{position:relative}.rx-sorted-list .rx-pic{display:block;width:100%;max-width:150px;aspect-ratio:1}`);
  const menuHost = h("div", { class: "rx-bsort" }), menu = mount(menuHost, { signal: ctx.signal });
  const pick = select({ label: "Sort badges", hideLabel: true, value: sort, choices: BADGE_SORTS, onChange: (v) => {
    sort = v;
    try { localStorage.setItem(KEY, v); } catch { /* lasts for this page */ }
    void apply();
  } });
  menu.box.append(pick.el);
  ctx.place(menuHost, { at: `${BOX} > .container-header`, where: "last" });

  const list = h("div", { class: "rx-sorted-list" }), footHost = h("div", { class: "rx-bmore" });
  const foot = mount(footHost, { signal: ctx.signal, css: ":host{display:block;margin:12px 0}.bar{display:flex;align-items:center;justify-content:center;gap:12px;min-height:40px}" });
  const info = h("span", { class: "muted num", role: "status" });
  const prev = button({ label: "Previous", onPress: () => page(at - 1) }), next = button({ label: "Next", onPress: () => page(at + 1) });
  foot.box.append(h("div", { class: "bar" }, prev.el, info, next.el));
  const outs: (() => Promise<void>)[] = [];

  const show = (on: boolean) => {
    const box = document.querySelector(BOX);
    box?.toggleAttribute("data-rx-sorted", on);
    if (on && !outs.length) outs.push(ctx.place(list, { at: BOX, where: "last" }), ctx.place(footHost, { at: BOX, where: "last" }));
    if (!on) { for (const out of outs.splice(0)) void out(); setSorted(null); }
  };
  ctx.each(BOX, (box) => { box.toggleAttribute("data-rx-sorted", outs.length > 0); return () => box.removeAttribute("data-rx-sorted"); });

  const bar = (text: string, back: boolean, on: string | null) => { info.textContent = text; prev.el.hidden = !back; next.el.hidden = !on; if (on) next.set({ label: on }); };
  /** Draw page `n` at once; the pictures fill in on their own, so a late one can never bring an old page back. */
  function page(n: number): void {
    const last = pageCount(sorted.length) - 1, to = Math.min(Math.max(0, n), last), rows = paged() ? sorted.slice(to * PAGE_SIZE, (to + 1) * PAGE_SIZE) : sorted.slice(0, (to + 1) * PAGE_SIZE);
    const ul = h("ul", { class: "stack-list" }, rows.map((b) => row(ctx, b, sort))), first = !list.childElementCount, from = to < at ? "left" : "right";
    if (paged()) { void swap(list, ul, { from: first ? "fade" : from }); bar(last ? `Page ${to + 1} of ${last + 1}` : "", to > 0, to < last ? "Next" : null); }
    else {
      const have = list.querySelector("ul");
      if (have && n > 0) have.append(...[...ul.children].slice(have.childElementCount)); else void swap(list, ul);
      bar("", false, to < last ? "Show more" : null);
    }
    at = to;
  }
  async function apply(): Promise<void> {
    const my = ++turn;
    if (sort === "default") { show(false); return; }
    if (!all) {
      pick.set({ disabled: true });
      try { all = await badgeList(ctx, game!.universeId); } catch {
        if (my !== turn) return;
        const wanted = sort; // Roblox's own list stays; the menu goes back to what is really shown
        sort = "default"; pick.set({ value: sort, disabled: false });
        const again = button({ label: "Retry", kind: "quiet", size: "s", onPress: () => { note.remove(); sort = wanted; pick.set({ value: sort }); void apply(); } });
        const note = h("span", { class: "small", role: "alert" }, "Couldn't load all badges. ", again.el);
        menu.box.querySelector("[role=alert]")?.remove(); menu.box.prepend(note);
        return;
      }
      pick.set({ disabled: false });
      if (my !== turn) return;
    }
    menu.box.querySelector("[role=alert]")?.remove();
    sorted = sortBadges(all.badges, sort); at = 0;
    list.replaceChildren();
    show(true); page(0);
    setSorted({ ids: sorted.map((b) => b.id), whole: all.whole });
  }
  ctx.watch(["games.badgePaging"], () => { if (outs.length) { list.replaceChildren(); page(0); } });
  ctx.undo(() => setSorted(null));
  if (sort !== "default") await apply();
};

/** One badge in Roblox's own markup, so Roblox's styles and our other badge features work on it. */
function row(ctx: Ctx, b: BadgeInfo, sort: BadgeSort): HTMLElement {
  const stat = (label: string, value: string) => h("li", null, h("div", { class: "text-label" }, label), h("div", { class: "font-header-2 badge-stats-info" }, value));
  const day = sort === "updated" ? ["Updated", b.updated] : sort === "newest" || sort === "oldest" ? ["Created", b.created] : null;
  const picture = pic(thumb(ctx, "badges/icons", b.id));
  picture.classList.add("rx-pic");
  return h("li", { class: "stack-row badge-row" },
    h("div", { class: "badge-image" }, h("a", { href: `https://www.roblox.com/badges/${b.id}` }, h("span", { class: "thumbnail-2d-container badge-image-container" }, picture))),
    h("div", { class: "badge-content" },
      h("div", { class: "badge-data-container" }, h("div", { class: "font-header-2 badge-name" }, b.name), h("p", { class: "para-overflow" }, b.description), day && h("div", { class: "small" }, `${day[0]}: `, h("b", null, date(day[1]!)))),
      h("ul", { class: "badge-stats-container" }, stat("Rarity", b.winRate === null ? "–" : `${b.winRate.toFixed(1)}% (${rarityLabel(b.winRate)})`), stat("Won Yesterday", b.pastDay === null ? "–" : whole(b.pastDay)), stat("Won Ever", b.awarded === null ? "–" : whole(b.awarded)))));
}
