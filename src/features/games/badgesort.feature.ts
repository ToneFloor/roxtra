// Sorts all badges of a game. Roblox's own list is only hidden meanwhile; ours repeats its markup, so its styles and our other badge features work on it.
// The pages (games.badgePaging) derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { date } from "../../core/format";
import { thumb } from "../../core/lookups";
import { button, mount } from "../../ui";
import { reorder, swap } from "../../ui/flow.shared";
import { select } from "../../ui/float.shared";
import { badgeList, BOX, inHeader, setSorted, type BadgeList } from "./badgedata.shared";
import { gameOf } from "./game.shared";
import { BADGE_SORTS, PAGE_SIZE, pageCount, rarityText, readSort, sortBadges, type BadgeInfo, type BadgeSort } from "./logic/badges";
import { pic } from "./pic";
import { MUTED, whole } from "./words";

export const feature: Feature = { on: { all: ["games.badges", "games.badgeSort"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };

const KEY = "rx.badgeSort", MARK = "data-rx-sorted";
const saved = (): BadgeSort => { try { return readSort(localStorage.getItem(KEY)); } catch { return "default"; } };
const save = (sort: BadgeSort) => { try { localStorage.setItem(KEY, sort); } catch { /* blocked: it lasts for this page */ } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  ctx.style(`${BOX}[${MARK}]>:not(.container-header,.rx-badge-progress,.rx-sorted-list,.rx-bmore){display:none!important}${BOX}:not([${MARK}])>:is(.rx-sorted-list,.rx-bmore){display:none!important}
.rx-sorted-list{position:relative}.rx-pic{display:block;width:150px;height:150px;max-width:100%}.rx-pic>img{display:block;width:100%;height:100%;object-fit:cover}.rx-badge-when{margin:4px 0 0;font-size:12px;line-height:16px;color:${MUTED}}`);

  let sort: BadgeSort = "default", list: BadgeList | null = null, sorted: BadgeInfo[] = [], page = 0, turn = 0;
  const rows = h("div", { class: "rx-sorted-list" }), more = h("div", { class: "rx-bmore" }), head = h("div", { class: "rx-bsort" });

  // ── the menu ──
  let wanted: BadgeSort = "default";
  const menu = select<BadgeSort>({ label: "Sort badges", hideLabel: true, size: "s", value: "default", choices: BADGE_SORTS, onChange: (v) => { save(v); void apply(v); } });
  const wrong = h("span", { class: "wrong", role: "status" }), again = button({ label: "Try again", kind: "quiet", size: "s", onPress: () => void apply(wanted) });
  mount(head, { signal: ctx.signal, css: ".rx{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}" }).box.append(wrong, again.el, menu.el);
  const fault = (on: boolean) => { wrong.textContent = on ? "Couldn't load all badges." : ""; again.el.hidden = !on; };
  fault(false);
  inHeader(ctx, head, 1);

  // ── the buttons below ──
  const pages = h("span", { class: "muted", role: "status" });
  const prev = button({ label: "Previous", onPress: () => go(page - 1) }), next = button({ label: "Next", onPress: () => go(page + 1) });
  const load = button({ label: "Load more", onPress: () => {
    const ul = [...rows.querySelectorAll<HTMLElement>("ul.stack-list")].at(-1);
    page++; if (ul) void reorder(ul, () => ul.append(...part())); buttons();
  } });
  mount(more, { signal: ctx.signal, css: ":host{display:block}.rx{display:flex;align-items:center;justify-content:center;gap:16px;padding:12px 0}" }).box.append(prev.el, pages, next.el, load.el);
  ctx.place(rows, { at: BOX, where: "last" });
  ctx.place(more, { at: BOX, where: "last" });
  ctx.each(BOX, (el) => { el.toggleAttribute(MARK, sort !== "default"); return () => el.removeAttribute(MARK); });

  const part = () => sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((b) => row(ctx, b, sort));
  function buttons(): void {
    const paged = ctx.get("games.badgePaging"), last = page + 1 >= pageCount(sorted.length), one = pageCount(sorted.length) === 1;
    const focus = (b: { el: HTMLElement }) => b.el.matches(":focus");
    const from = focus(prev) ? next : focus(next) ? prev : null; // the pressed one may go: the keyboard stays here
    prev.el.hidden = !paged || page === 0; next.el.hidden = !paged || last; load.el.hidden = paged || last;
    pages.hidden = !paged || one; pages.textContent = `Page ${whole(page + 1)} of ${whole(pageCount(sorted.length))}`;
    more.hidden = paged ? one : last;
    if (from && (from === next ? prev : next).el.hidden) from.el.focus();
  }
  function go(to: number): void {
    const dir = to > page ? "right" : to < page ? "left" : "fade";
    page = to;
    void swap(rows, h("ul", { class: "stack-list" }, part()), { from: dir });
    buttons();
  }

  const show = () => document.querySelector(BOX)?.toggleAttribute(MARK, sort !== "default");
  async function apply(to: BadgeSort): Promise<void> {
    const mine = ++turn;
    wanted = to; fault(false); menu.set({ value: to, disabled: false });
    if (to !== "default" && !list) {
      menu.set({ disabled: true });
      try { list = await badgeList(ctx, game!.universeId); }
      catch { if (mine === turn && !ctx.signal.aborted) { menu.set({ disabled: false, value: "default" }); fault(true); } return; } // the saved choice stays what was picked
      if (mine !== turn || ctx.signal.aborted) return;
      menu.set({ disabled: false });
    }
    sort = to; page = 0;
    if (to === "default" || !list) { rows.replaceChildren(); show(); setSorted(null); return; }
    sorted = sortBadges(list.badges, to);
    show(); go(0);
    setSorted({ ids: sorted.map((b) => b.id), whole: list.whole });
  }
  ctx.undo(() => setSorted(null));
  ctx.watch(["games.badgePaging"], () => { if (sort !== "default") go(0); });
  if (saved() !== "default") await apply(saved());
};

/** Roblox's own markup of a row. */
function row(ctx: Ctx, b: BadgeInfo, sort: BadgeSort): HTMLElement {
  const href = `https://www.roblox.com/badges/${b.id}`, image = pic(thumb(ctx, "badges/icons", b.id));
  image.className = "thumbnail-2d-container badge-image-container rx-pic";
  const when = sort === "updated" ? ["Updated", b.updated] as const : sort === "newest" || sort === "oldest" ? ["Created", b.created] as const : null;
  const stat = (label: string, value: string) => h("li", null, h("div", { class: "text-label" }, label), h("div", { class: "font-header-2 badge-stats-info" }, value)), n = (v: number | null) => (v === null ? "–" : whole(v));
  return h("li", { class: "stack-row badge-row" },
    h("div", { class: "badge-image" }, h("a", { href, "aria-label": b.name }, image)),
    h("div", { class: "badge-content" },
      h("div", { class: "badge-data-container" }, h("div", { class: "font-header-2 badge-name" }, b.name), h("p", { class: "para-overflow" }, b.description),
        when && Number.isFinite(Date.parse(when[1])) ? h("div", { class: "rx-badge-when" }, `${when[0]}: ${date(when[1])}`) : null),
      h("ul", { class: "badge-stats-container" }, stat("Rarity", b.winRate === null ? "–" : rarityText(b.winRate)), stat("Won Yesterday", n(b.pastDay)), stat("Won Ever", n(b.awarded)))));
}
