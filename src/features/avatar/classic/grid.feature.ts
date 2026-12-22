// A search field above the items in Roblox's own editor, and filters by creator, price, sale and Limited. It works on the items Roblox has loaded:
// a search asks for nothing, a filter reads the items' details in groups. ROXTRA's own editors (avatar.studio, aved.recent) have
// their own search: never two at once.
// Derived from RoValra (GPL-3.0) src/content/features/avatar/filters.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { item } from "../../../core/lookups";
import { button, mount } from "../../../ui";
import { collapse, reorder } from "../../../ui/flow.shared";
import { searchField } from "../../../ui/forms.shared";
import { iFilter } from "../../../ui/icons";
import { classify } from "../look/cost";
import { toPrice } from "../view.shared";
import { type Facts, inUse, NONE, named, passes } from "./gridFilter";
import { THUMB } from "./page.shared";

const PANE = ".right-wrapper > .tab-content", LIST = `${PANE} ul.item-cards-stackable`, OUT = "data-rx-out";
export const feature: Feature = { on: { all: ["avatar.gridSearch", { any: [{ id: "avatar.aved", not: true }, { id: "aved.recent", not: true }] }] }, pages: ["avatar"], when: { near: "#avatar-react-container" }, slot: { at: PANE, where: "first", height: 60 } };

const nameOf = (card: Element): string => card.querySelector("[data-item-name]")?.getAttribute("data-item-name") || card.querySelector(".item-card-name")?.textContent || "";
/** "Asset:12" or "Bundle:5"; null for an outfit. */
function keyOf(card: Element): `${"Asset" | "Bundle"}:${number}` | null {
  const t = card.querySelector<HTMLElement>(THUMB)?.dataset, id = Number(t?.["thumbnailTargetId"]), kind = /^(asset|bundle)/i.exec(t?.["thumbnailType"] ?? "Asset")?.[1];
  return kind && Number.isSafeInteger(id) && id > 0 ? `${/^a/i.test(kind) ? "Asset" : "Bundle"}:${id}` : null;
}

export const start: Start = (ctx) => {
  const host = ctx.slot;
  if (!host) return;
  ctx.style(`${LIST}>[${OUT}]{display:none!important}`);
  let words = "", filter = NONE, turn = 0, soon: (() => void) | null = null;
  const note = h("p", { class: "small muted", role: "status" });
  const lists = () => [...document.querySelectorAll<HTMLElement>(LIST)].filter((l) => l.checkVisibility() && l.childElementCount > 0);

  const apply = async (): Promise<void> => {
    const mine = ++turn, facts = new Map<Element, Facts | null>(), all = lists();
    let on = inUse(filter) > 0, failed = false;
    if (!words && !on) { note.textContent = ""; for (const l of all) void reorder(l, () => { for (const c of l.children) c.removeAttribute(OUT); }); return; }
    if (on) {
      note.textContent = "Checking the items…";
      try {
        await Promise.all(all.flatMap((l) => [...l.children]).map(async (c) => {
          const key = keyOf(c), row = key && await item(ctx, key);
          facts.set(c, row ? { ...classify(toPrice(row)), creator: typeof row["creatorName"] === "string" ? row["creatorName"] : "" } : null);
        }));
      } catch { on = false; failed = true; } // the name search still counts, and what the last filter hid comes back
      if (mine !== turn || ctx.signal.aborted) return;
    }
    let shown = 0, total = 0, unsure = 0;
    for (const l of all) void reorder(l, () => {
      for (const c of l.children) {
        const right = named(nameOf(c), words), ok = right && (!on || passes(facts.get(c) ?? null, filter));
        c.toggleAttribute(OUT, !ok);
        total++; if (ok) shown++; else if (right && on && !facts.get(c)) unsure++;
      }
    });
    note.textContent = failed ? "Couldn't load the item details, so the filters are not used. Change a filter to try again." : `${shown} of ${total} loaded items.${unsure ? ` ${unsure} without details are hidden.` : ""} Scroll down to load more.`;
  };
  /** Cards come and go one by one: look once when it is quiet. */
  const later = (ms = 80): void => { soon?.(); soon = ctx.after(ms, () => {
    soon = null; const pane = document.querySelector(PANE);
    if (pane && !pane.checkVisibility()) { ctx.near(pane, again); return; } // the full editor is there instead: look when Roblox's comes back
    const some = lists().length > 0; void collapse(host, some); if (some && (words || inUse(filter))) void apply();
  }); };
  const again = () => later();

  const find = searchField({ label: "Search these items", size: "s", placeholder: "Search these items", onSearch: (q) => { words = q.trim(); void apply(); } });
  const open = button({ label: "Filter", icon: iFilter, size: "s", onPress: () => { void import("./gridFilters").then((m) => { if (!ctx.signal.aborted) m.openFilters(open.el, filter, (f) => {
    filter = f; const n = inUse(f);
    open.set({ label: n ? `Filter (${n})` : "Filter", pressed: n ? true : null });
    later(200);
    if (!n) void apply();
  }); }); } });
  const allowed = () => { const on = ctx.get("avatar.gridFilters"); open.el.hidden = !on; if (!on && inUse(filter)) { filter = NONE; open.set({ label: "Filter", pressed: null }); void apply(); } };
  allowed(); ctx.watch(["avatar.gridFilters"], allowed);
  mount(host, { signal: ctx.signal, css: `:host{clear:both}.bar{display:flex;align-items:center;gap:var(--rx-s2)}.bar>:first-child{flex:1;min-width:0}p{min-height:16px;margin:4px 0 8px}` })
    .box.append(h("div", { class: "bar" }, find.el, open.el), note);
  ctx.on(host, "keydown", (e) => e.stopPropagation()); // letters typed here are not Roblox's shortcuts

  // Roblox changes the list with every tab and adds to it on scroll. A card whose name can't match is never seen
  ctx.each(`${LIST}>li`, (card: HTMLElement) => {
    if (words && !named(nameOf(card), words)) card.setAttribute(OUT, "");
    later();
    return () => { card.removeAttribute(OUT); later(600); }; // the next tab's items may be on their way
  }, { attrs: ["data-thumbnail-target-id"] });
  later(600);
};
