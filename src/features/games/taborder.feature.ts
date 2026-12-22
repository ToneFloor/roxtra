// Drag the page's tabs into your own order. Roblox's nodes never move: only their CSS order does.
// Saved order derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import type { Feature, Start } from "../../core";
import { reorder } from "../../ui/flow.shared";
import { keepAbsent, moveTab, orderTabs, readOrder } from "./logic/places";

const KEY = "rx.gameTabOrder", TAB = "#horizontal-tabs > li[id]";
export const feature: Feature = { on: "games.tabOrder", pages: ["game"], when: { appears: "#horizontal-tabs" } };

const load = (): string[] => { try { return readOrder(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { return []; } };
const save = (order: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(order)); } catch { /* storage full or blocked: the order lasts for this page */ } };

export const start: Start = (ctx) => {
  ctx.style("#horizontal-tabs{display:flex!important}#horizontal-tabs>li[draggable]{cursor:grab}#horizontal-tabs>li[data-rx-held]{opacity:.5}");
  const tabs = () => [...document.querySelectorAll<HTMLElement>(TAB)];
  let saved = load(), shown: string[] = [], held: HTMLElement | null = null, before: string[] = [];
  const draw = (order: string[]) => { shown = order; for (const li of tabs()) li.style.order = String(order.indexOf(li.id)); };
  const move = (order: string[]) => { const ul = document.getElementById("horizontal-tabs"); if (ul && order.join() !== shown.join()) void reorder(ul, () => draw(order)); };
  const keep = () => save(saved = keepAbsent(shown, saved));

  ctx.each<HTMLElement>(TAB, (li) => { // ours arrive later, and take their saved place then
    li.draggable = true;
    li.setAttribute("aria-keyshortcuts", "Shift+ArrowLeft Shift+ArrowRight");
    draw(orderTabs(tabs().map((x) => x.id), held ? shown : saved));
    return () => { li.style.order = ""; li.removeAttribute("draggable"); li.removeAttribute("aria-keyshortcuts"); };
  });
  const tabOf = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>(TAB) ?? null;
  const drop = (kept: boolean) => {
    if (!held) return;
    held.removeAttribute("data-rx-held"); held = null;
    if (kept) keep(); else move(before);
  };
  ctx.on(document, "dragstart", (e) => {
    held = tabOf(e);
    if (!held || !e.dataTransfer) return;
    before = shown;
    e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "");
    held.setAttribute("data-rx-held", "");
  });
  ctx.on(document, "dragover", (e) => {
    const over = held && tabOf(e);
    if (!over) return;
    e.preventDefault();
    if (over === held) return;
    const r = over.getBoundingClientRect(), side = e.clientX < r.left + r.width / 2 ? "before" : "after";
    // only once the pointer is past the middle in the direction of the drag, or the two would swap back and forth
    if ((side === "after") === (shown.indexOf(held!.id) < shown.indexOf(over.id))) move(moveTab(shown, held!.id, over.id, side));
  });
  ctx.on(document, "drop", (e) => { if (held && tabOf(e)) { e.preventDefault(); drop(true); } });
  ctx.on(document, "dragend", () => drop(false)); // let go somewhere else, or Escape
  ctx.on(document, "keydown", (e) => {
    const li = e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? tabOf(e) : null;
    if (!li) return;
    const right = e.key === "ArrowRight", next = shown[shown.indexOf(li.id) + (right ? 1 : -1)];
    e.preventDefault();
    if (next) { move(moveTab(shown, li.id, next, right ? "after" : "before")); keep(); }
  });
};
