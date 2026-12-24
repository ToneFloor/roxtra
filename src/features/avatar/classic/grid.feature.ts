// Search and filters above the items in Roblox's own avatar editor, for the items it has loaded so far. Cards are only marked, never moved.
import { h, type Feature, type Start } from "../../../core";
import { item } from "../../../core/lookups";
import { button, mount } from "../../../ui";
import { collapse, failed, reorder } from "../../../ui/flow.shared";
import { searchField } from "../../../ui/forms.shared";
import { iFilter } from "../../../ui/icons";
import { classify } from "../look/cost";
import { toPrice } from "../view.shared";
import { inUse, named, NONE, passes, type Facts, type Filter } from "./gridFilter";
import { THUMB } from "./page.shared";

const TAB = ".right-wrapper > .tab-content", CARD = `${TAB} ul.item-cards-stackable > li`, OUT = "data-rx-out";
// aved.recent brings a search of its own, but only inside aved
export const feature: Feature = {
  on: { all: ["avatar.gridSearch", { any: [{ id: "avatar.aved", not: true }, { id: "aved.recent", not: true }] }] }, pages: ["avatar"],
  when: { near: "#avatar-react-container" }, slot: { at: TAB, where: "first", height: 52 },
};

/** ms of quiet. Cards: Roblox adds a row in a few frames. Filter: between two keys. Fold: the next tab's items are on their way. First: a slow page has shown no items at all yet. */
const CARDS = 100, TYPING = 250, FOLD = 700, FIRST = 10_000;
const CSS = `.bar{display:flex;gap:var(--rx-s2)}.bar>:first-child{flex:1;min-width:0}.note{min-height:16px;margin-top:4px;color:var(--rx-text-muted);font-size:12px;line-height:16px}`;

type Key = `${"Asset" | "Bundle"}:${number}`;
/** null: an outfit, or something else we can't ask about. */
function keyOf(card: Element): Key | null {
  const t = card.querySelector<HTMLElement>(THUMB), id = Number(t?.dataset["thumbnailTargetId"]), kind = /^(asset|bundle)/i.exec(t?.dataset["thumbnailType"] || "Asset")?.[1]?.toLowerCase();
  return kind && Number.isSafeInteger(id) && id > 0 ? `${kind === "asset" ? "Asset" : "Bundle"}:${id}` : null;
}
const nameOf = (card: HTMLElement): string => card.dataset["itemName"] ?? card.querySelector<HTMLElement>("[data-item-name]")?.dataset["itemName"] ?? card.querySelector(".item-card-name")?.textContent ?? "";

export const start: Start = (ctx) => {
  const slot = ctx.slot;
  if (!slot) return;
  const cards = new Set<HTMLElement>(), facts = new Map<Key, Facts | null>();
  let words = "", filter: Filter = NONE, broken: HTMLElement | null = null, turn = 0, folding: (() => void) | null = null, open = true, seen = false, cancel = () => {};
  const filtering = () => inUse(filter) > 0 && !broken;

  const btn = button({ label: "Filter", icon: iFilter, size: "s", onPress: () => import("./gridFilters").then((m) => { if (!ctx.signal.aborted) m.openFilters(btn.el, filter, use); }) });
  const field = searchField({ label: "Search these items", size: "s", onSearch: (q) => { words = q.trim(); void look(); } }), note = h("div", { class: "note", role: "status" });
  mount(slot, { signal: ctx.signal, css: CSS }).box.append(h("div", { class: "bar" }, field.el, btn.el), note);
  for (const type of ["keydown", "keypress", "keyup"] as const) ctx.on(slot, type, (e) => e.stopPropagation()); // Roblox has shortcuts on letters

  /** null: its details are not here yet. */
  function shows(card: HTMLElement): boolean | null {
    if (!named(nameOf(card), words)) return false;
    if (!filtering()) return true;
    const key = keyOf(card), known = key ? facts.get(key) : null;
    return known === undefined ? null : passes(known, filter);
  }
  function draw(): void {
    const now = [...cards].map((card) => [card, shows(card)] as const), change = now.filter(([card, on]) => on !== null && card.hasAttribute(OUT) === on);
    for (const list of new Set(change.map(([card]) => card.parentElement))) if (list) void reorder(list, () => { for (const [card, on] of change) if (card.parentElement === list) card.toggleAttribute(OUT, !on); });
    if (broken) { if (broken.parentNode !== note) note.replaceChildren(broken); return; }
    if (!words && !filtering()) { note.textContent = ""; return; }
    if (now.some(([, on]) => on === null)) { note.textContent = "Checking the items…"; return; }
    const blank = filtering() ? now.filter(([card]) => { const key = keyOf(card); return !(key && facts.get(key)) && named(nameOf(card), words); }).length : 0;
    note.textContent = `${now.filter(([, on]) => on).length} of ${cards.size} loaded items.${blank ? ` ${blank} without details are hidden.` : ""} Scroll down to load more.`;
  }
  async function look(): Promise<void> {
    const mine = ++turn;
    cancel();
    const tab = document.querySelector(TAB); // the one of now: Roblox may replace it
    if (!tab) return;
    if (!tab.checkVisibility()) { cancel = ctx.near(tab, () => { void look(); }); return; } // behind the full editor: rest until Roblox's items are back
    if (cards.size) { folding?.(); folding = null; if (!open) { open = true; void collapse(slot!, true); } }
    else folding ??= ctx.after(seen ? FOLD : FIRST, () => { folding = null; if (!cards.size) { open = false; void collapse(slot!, false); } });
    draw();
    const ask = filtering() ? new Set([...cards].filter((c) => shows(c) === null).map((c) => keyOf(c)!)) : [];
    let why: unknown;
    const got = await Promise.all([...ask].map(async (key) => { const r = await item(ctx, key); facts.set(key, r ? { ...classify(toPrice(r)), creator: String(r["creatorName"] ?? "") } : null); })).catch((x: unknown) => { why = x; return null; });
    if (mine !== turn || ctx.signal.aborted) return; // typed on, or another filter
    if (!got) broken = failed("Couldn't load the item details, so the filters are not used.", why, () => { broken = null; void look(); });
    if (!got || got.length) draw();
  }
  const soon = (ms: number) => { turn++; cancel(); cancel = ctx.after(ms, () => { void look(); }); };
  function use(f: Filter): void {
    if (f !== NONE && !ctx.get("avatar.gridFilters")) return; // its window was still open
    filter = f; broken = null;
    const n = inUse(f);
    btn.set({ label: n ? `Filter (${n})` : "Filter", pressed: n > 0 });
    if (n) soon(TYPING); else void look();
  }
  const buttonOn = () => { btn.el.hidden = !ctx.get("avatar.gridFilters"); if (btn.el.hidden) use(NONE); };

  ctx.style(`[${OUT}]{display:none!important}`);
  ctx.each(CARD, (card) => {
    cards.add(card); seen = true;
    card.toggleAttribute(OUT, shows(card) !== true); // before it is painted. Not known yet: it comes when it may
    soon(CARDS);
    return () => { cards.delete(card); if (!ctx.signal.aborted) soon(CARDS); };
  }, { attrs: ["data-thumbnail-target-id", "data-thumbnail-type", "data-item-name"] });
  ctx.undo(() => { for (const card of document.querySelectorAll(`[${OUT}]`)) card.removeAttribute(OUT); });
  ctx.watch(["avatar.gridFilters"], buttonOn);
  btn.el.hidden = !ctx.get("avatar.gridFilters");
  ctx.each(TAB, () => soon(CARDS));
};
