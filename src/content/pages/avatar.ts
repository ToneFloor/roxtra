// /my/avatar: the ONE content script on Roblox's avatar editor (document_idle). It must never slow the editor down, so at load it
// only reads the settings and, when the browser is idle, adds a "ROXTRA" tab to the editor's own tab row (no request, no page-wide
// observer: the tab row is looked up a few times on idle callbacks, then only the row itself is watched, without subtree).
// Everything else is a lazily imported ES module (web_accessible_resources):
//   content/avatar-studio.js  the Avatar Studio (src/content/avatareditor.ts + its tabs), fetched when the pointer or focus reaches the
//                             ROXTRA tab and opened on click. It sits IN the page flow under the tab row, never over the page or the chat.
//   content/plus-ui.js        Roblox Plus prices on cards (src/content/plus.ts), only once a card with a price exists (owned items have none).
import { loadSettings, type Settings } from "../../shared/settingsCore";
import { h, injectStyle } from "../../shared/dom";

type Studio = typeof import("../avatareditor");
const STUDIO = "content/avatar-studio.js", PLUS = "content/plus-ui.js";
const TAB_ROW = "#horizontal-tabs ul, .rbx-tabs-horizontal ul, .rbx-tabs-horizontal [role=tablist]";
const PRICED_CARD = ".item-card-container .text-robux-tile, ul.item-cards-stackable > li.list-item .text-robux-tile";
const CSS = `
.rx-studio-tab{cursor:pointer;user-select:none}
.rx-studio-tab[data-rx-on]{box-shadow:inset 0 -2px 0 var(--rx-emph)}
.rx-studio-tab[data-rx-on] *{color:var(--rx-text-strong)}
.rx-studio-tab :focus-visible,.rx-studio-bar button:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
.rx-studio-bar{display:flex;justify-content:flex-end;margin:8px 0}
.rx-studio-bar button{cursor:pointer;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:6px 14px;background:var(--rx-surface-1);color:var(--rx-text-strong);font:600 14px var(--rx-font)}
.rx-studio-bar button[data-rx-on]{border-color:var(--rx-emph)}
`;

const idle = (fn: () => void, timeout = 2000) => { if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout }); else setTimeout(fn, 200); };
let studioP: Promise<Studio> | null = null;
/** The studio module, fetched once (a failed fetch, e.g. after an extension reload, may be retried). */
const studio = (): Promise<Studio> => (studioP ??= (import(/* @vite-ignore */ chrome.runtime.getURL(STUDIO)) as Promise<Studio>).catch((e) => { studioP = null; throw e; }));

/** A copy of one of Roblox's own tabs (same classes, so it looks native in light and dark), emptied of ids, links, menus and state. */
function cloneTab(model: Element): HTMLElement {
  const li = model.cloneNode(true) as HTMLElement;
  li.querySelectorAll("ul, .dropdown-menu, [role=menu], img, svg, [class*=icon], [class*=notification], [class*=badge]").forEach((n) => n.remove());
  for (const el of [li, ...li.querySelectorAll<HTMLElement>("*")]) {
    for (const a of [...el.attributes]) if (a.name === "id" || a.name === "href" || a.name === "role" || a.name === "tabindex" || a.name.startsWith("data-") || a.name.startsWith("aria-")) el.removeAttribute(a.name);
    el.classList.remove("active", "selected", "is-active", "open");
  }
  const leaf = [...li.querySelectorAll<HTMLElement>("*")].reverse().find((e) => !e.children.length && e.textContent?.trim()) ?? li;
  leaf.textContent = "ROXTRA";
  return li;
}

loadSettings().then((s: Settings) => {
  if (!s["avatar.tools"] && s["plus.tier"] === "off") return;

  // ── Roblox Plus prices: only when a priced card exists (checked on idle and after clicks, never by an observer) ──
  let plusDone = s["plus.tier"] === "off", plusT = 0;
  const plusCheck = () => {
    if (plusDone || !document.querySelector(PRICED_CARD)) return;
    plusDone = true;
    (import(/* @vite-ignore */ chrome.runtime.getURL(PLUS)) as Promise<unknown>).catch(() => { plusDone = false; });
  };
  if (!plusDone) {
    idle(plusCheck, 4000);
    const later = () => { if (plusDone) return; clearTimeout(plusT); plusT = window.setTimeout(plusCheck, 900); };
    document.addEventListener("click", later, { capture: true, passive: true });
    addEventListener("scroll", later, { passive: true });
  }
  if (!s["avatar.tools"]) return;

  // ── the ROXTRA entry in the editor's tab row ──
  let entry: HTMLElement | null = null, row: Element | null = null, rowObs: MutationObserver | null = null;
  const setOn = (on: boolean) => { if (!entry) return; entry.toggleAttribute("data-rx-on", on); entry.querySelector("[data-rx=studio-tab]")?.setAttribute("aria-expanded", String(on)); if (entry.matches("[data-rx=studio-tab]")) entry.setAttribute("aria-expanded", String(on)); };
  const place = (root: HTMLElement) => {
    const block = row?.isConnected ? row.closest("#horizontal-tabs, .rbx-tabs-horizontal") ?? row : entry;
    (block ?? document.body).insertAdjacentElement("afterend", root);
  };
  const toggle = async () => {
    let m: Studio;
    try { m = await studio(); } catch { return; }
    if (m.isStudioOpen()) { m.closeStudio(); return; }
    setOn(true);
    if (!await m.openStudio({ place, onClose: () => setOn(false) }).catch(() => null)) setOn(false);
  };
  const wire = (el: HTMLElement, target: HTMLElement) => {
    target.dataset.rx = "studio-tab";
    target.setAttribute("aria-controls", "rx-av"); target.setAttribute("aria-expanded", "false");
    if (target.tagName !== "BUTTON") { target.setAttribute("role", "button"); target.tabIndex = 0; }
    const warm = () => { void studio().catch(() => undefined); }; // hover or focus: fetch the module so the click opens at once
    el.addEventListener("pointerenter", warm, { once: true });
    el.addEventListener("focusin", warm, { once: true });
    el.addEventListener("click", (e) => { e.preventDefault(); void toggle(); });
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void toggle(); } });
  };
  const mountInRow = (ul: Element) => {
    const model = ul.querySelector(":scope > li");
    const li = model ? cloneTab(model) : h("li", null, "ROXTRA");
    li.classList.add("rx-studio-tab");
    wire(li, li.querySelector<HTMLElement>("a, button, span") ?? li);
    ul.append(li);
    entry = li; row = ul;
    // a click on one of Roblox's tabs means "show that tab": the studio folds away (only if it was ever loaded)
    ul.addEventListener("click", (e) => { if (!li.contains(e.target as Node)) void studioP?.then((m) => { if (m.isStudioOpen()) m.closeStudio(); }); }, { capture: true, passive: true });
    // React may redraw the row: watch only this list (direct children), put the tab back if it went missing
    rowObs?.disconnect();
    rowObs = new MutationObserver(() => { if (!li.isConnected && ul.isConnected) ul.append(li); });
    rowObs.observe(ul, { childList: true });
  };
  const mountBar = () => {
    // no tab row (Roblox changed the editor): a small in-flow bar above the item grid or at the top of the content
    const btn = h("button", { type: "button" }, "ROXTRA Avatar Studio");
    const bar = h("div", { class: "rx-studio-bar" }, btn);
    wire(btn, btn);
    const grid = document.querySelector("ul.item-cards-stackable");
    if (grid?.parentElement) grid.parentElement.insertBefore(bar, grid);
    else (document.querySelector("#content, main") ?? document.body).prepend(bar);
    entry = btn;
  };
  const find = (tries: number) => {
    const ul = document.querySelector(TAB_ROW);
    if (ul) { injectStyle("rx-studio-tab-css", CSS); mountInRow(ul); return; }
    if (tries <= 0) { injectStyle("rx-studio-tab-css", CSS); mountBar(); return; }
    setTimeout(() => idle(() => find(tries - 1), 1000), 400);
  };
  idle(() => find(40)); // about 20 s of cheap lookups while the editor draws, then the fallback
  // the editor can be re-mounted as a whole (the old row and its observer go away): re-attach on the next click or tab return
  const recheck = () => {
    if (!entry || entry.isConnected) return;
    const ul = document.querySelector(TAB_ROW);
    if (ul && ul !== row) mountInRow(ul);
  };
  document.addEventListener("click", () => setTimeout(recheck, 300), { capture: true, passive: true });
  document.addEventListener("visibilitychange", recheck);
});
