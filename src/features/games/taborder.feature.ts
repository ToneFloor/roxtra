// Your own order for the tabs of a game page, by mouse or Shift + arrow keys. Only CSS `order` changes: Roblox's code breaks when its tabs are moved.
import type { Feature, Start } from "../../core";
import { reorder } from "../../ui/flow.shared";
import { keepAbsent, moveTab, orderTabs, readOrder } from "./logic/places";

const ROW = "#horizontal-tabs", TAB = `${ROW} > li[id]`, KEY = "rx.gameTabOrder";
export const feature: Feature = { on: "games.tabOrder", pages: ["game"], when: { appears: ROW } };

function read(): string[] {
  let saved: unknown;
  try { const text = localStorage.getItem(KEY); if (text) saved = JSON.parse(text); } catch { /* blocked or unreadable: nothing is saved */ }
  return readOrder(saved);
}
const tabAt = (e: Event): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>(TAB) : null);

export const start: Start = (ctx) => {
  const tabs = new Set<HTMLElement>();
  let want = read(); // tabs that are not here stay in it, so one that comes later finds its place
  let held: { tab: HTMLElement; /** Where the browser says that the drag is over. */ from: EventTarget | null; before: string[] } | null = null;
  ctx.style(`${ROW}{display:flex!important}${TAB},${TAB} a{cursor:grab}${TAB}.rx-held{opacity:.5}`);

  const shown = () => orderTabs([...document.querySelectorAll<HTMLElement>(TAB)].filter((t) => tabs.has(t)).map((t) => t.id), want);
  function apply(glide: boolean): void {
    const at = new Map(shown().map((id, i) => [id, String(i)])), late = [...tabs].filter((t) => t.style.order !== at.get(t.id));
    if (!late.length) return;
    const set = () => { for (const t of late) t.style.order = at.get(t.id) ?? ""; };
    const row = glide && document.querySelector<HTMLElement>(ROW);
    if (row) void reorder(row, set); else set();
  }
  function save(ids: string[]): void {
    const saved = read(); // another page may have changed it
    want = keepAbsent(ids, saved.length ? saved : want);
    try { localStorage.setItem(KEY, JSON.stringify(want)); } catch { /* full or blocked: it holds until the page is left */ }
    apply(true);
  }
  /** The drag is over: keep what it shows, or go back to the order before it. */
  function end(keep: boolean): void {
    if (!held) return;
    const now = shown();
    held.tab.classList.remove("rx-held");
    want = held.before; held = null;
    if (keep && now.join() !== shown().join()) save(now); else apply(!ctx.signal.aborted);
  }

  ctx.each<HTMLElement>(TAB, (tab) => {
    tabs.add(tab); tab.draggable = true;
    apply(false);
    return () => {
      tabs.delete(tab);
      if (held?.tab === tab) end(false); // a tab that is gone sends no "dragend"
      tab.style.order = ""; tab.removeAttribute("draggable");
    };
  });
  ctx.each<HTMLElement>(`${TAB} a`, (link) => { // it has the focus, not the tab
    link.setAttribute("aria-keyshortcuts", "Shift+ArrowLeft Shift+ArrowRight");
    return () => { link.removeAttribute("aria-keyshortcuts"); if (held?.from === link) end(false); };
  });

  ctx.on(document, "dragstart", (e) => {
    end(false);
    const tab = tabAt(e), from = e.target as Element;
    if (!tab || !tabs.has(tab) || !e.dataTransfer || from !== tab && !from.matches("a")) return; // a picture or marked text
    e.dataTransfer.clearData(); // the link's address: let go elsewhere, it would be opened or pasted
    e.dataTransfer.setData("application/x-rx-tab", tab.id);
    e.dataTransfer.effectAllowed = "move";
    held = { tab, from, before: want };
    tab.classList.add("rx-held");
  });
  ctx.on(document, "dragover", (e) => {
    const over = held && tabAt(e);
    if (!held || !over || !tabs.has(over)) return;
    e.preventDefault(); // may be let go here
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    if (over === held.tab) return;
    const r = over.getBoundingClientRect(); // halves, so a neighbour is passed at its middle and does not swing back
    want = keepAbsent(moveTab(shown(), held.tab.id, over.id, e.clientX < r.left + r.width / 2 ? "before" : "after"), want);
    apply(true);
  });
  ctx.on(document, "drop", (e) => { if (held && tabAt(e)) { e.preventDefault(); end(true); } });
  ctx.on(document, "dragend", () => end(false)); // after a drop there is nothing left to end

  ctx.on(document, "keydown", (e) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, tab = tabAt(e);
    if (!step || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !tab || !tabs.has(tab)) return;
    e.preventDefault(); e.stopPropagation();
    if (held) return;
    const all = shown(), seen = all.filter((id) => document.getElementById(id)?.offsetWidth), next = seen[seen.indexOf(tab.id) + step];
    if (next) save(moveTab(all, tab.id, next, step < 0 ? "before" : "after"));
  }, { capture: true });
};
