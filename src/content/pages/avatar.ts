// /my/avatar: the ONE content script on Roblox's avatar editor (document_idle). It must never slow the editor down, so at load it
// only reads the settings and, when the browser is idle, adds a "ROXTRA" tab to the editor's own tab row (no request, no page-wide
// observer: the tab row is looked up a few times on idle callbacks, then only the row itself is watched, without subtree).
// Everything else is a lazily imported ES module (web_accessible_resources):
//   content/avatar-studio.js  the Avatar Studio (src/content/avatareditor.ts + its tabs), fetched when the pointer or focus reaches the
//                             ROXTRA tab and opened on click. It sits IN the page flow under the tab row, never over the page or the chat.
//   content/plus-ui.js        Roblox Plus prices on cards (src/content/plus.ts), only once a card with a price exists (owned items have none).
//   content/avatar-outfits.js outfits with deleted items (src/content/avatarOutfits.ts), only once an outfit card exists.
//   content/avatar-grid.js    multi-accessory grid fixes + the quick tools under the preview (avatarSide.ts) / the Advanced panel (avatarGrid.ts)
//   content/avatar-aved.js    the ROXTRA avatar editor (src/content/aved.ts), on idle while avatar.aved is on; it stages card clicks until its Save.
// "Show all avatar editor tabs" (avatar.wrap) is plain CSS (content/avtabs.css) plus one click listener that keeps an open sub-category menu inside
// the tab block; no observer, no request.
import { loadSettings, type Settings } from "../../shared/settingsCore";
import { h, injectStyle, waitFor } from "../../shared/dom";
import { GM_EVT } from "../../shared/gridMerge";

type Studio = typeof import("../avatareditor");
type Grid = typeof import("../avatarGrid");
type Aved = typeof import("../aved");
const AVED = "content/avatar-aved.js"; // the ROXTRA avatar editor (src/content/aved.ts)
const GRID = "content/avatar-grid.js"; // multi-accessory clicks in Roblox's grid + the Advanced panel (src/content/avatarGrid.ts)
const STUDIO = "content/avatar-studio.js", PLUS = "content/plus-ui.js", OUTFITS = "content/avatar-outfits.js";
const OUTFIT_CARD = ".item-card-thumb[data-thumbnail-type*=outfit i]";
// Roblox's tab row (live 2026-12-18: .avatar-tabs-scroller > .tab-wrapper > .right-wrapper > ul#horizontal-tabs, nine 134 px tabs behind a
// sideways scroller) becomes one evenly spaced row that wraps only when needed: src/content/css/avtabs.css (content/avtabs.css, @import-ed
// while avatar.wrap is on, so its rules cost this bundle nothing).
const SC = ".avatar-tabs-scroller", UL = "ul#horizontal-tabs", MENU = `${UL} .dropdown-menu,${SC} .dropdown-menu`;
/** Keep an open sub-category menu inside the tab block (measured once per click on the tab row, never otherwise). */
const fitMenus = () => {
  const box = document.querySelector(SC) ?? document.querySelector(UL);
  if (!box) return;
  const b = box.getBoundingClientRect();
  for (const m of document.querySelectorAll<HTMLElement>(MENU)) {
    m.style.translate = "";
    if (!m.getClientRects().length) continue;
    m.style.maxWidth = b.width + "px";
    const r = m.getBoundingClientRect(), dx = r.right > b.right ? b.right - r.right : 0;
    const x = r.left + dx < b.left ? b.left - r.left : dx;
    if (x) m.style.translate = x + "px 0";
  }
};
const TAB_ROW = "#horizontal-tabs ul, .rbx-tabs-horizontal ul, .rbx-tabs-horizontal [role=tablist]";
const PRICED_CARD = ".item-card-container .text-robux-tile, ul.item-cards-stackable > li.list-item .text-robux-tile";
const CSS = `
.rx-studio-tab{cursor:pointer;user-select:none}
.rx-studio-tab[data-rx-on]{box-shadow:inset 0 -2px 0 var(--rx-emph)}
.rx-studio-tab[data-rx-on] *{color:var(--rx-text-strong)}
.rx-studio-tab [data-rx=studio-tab]::before,.rx-studio-tab[data-rx=studio-tab]::before{content:"";display:inline-block;flex:none;width:6px;height:6px;margin-right:4px;border-radius:50%;background:var(--rx-brand);vertical-align:middle}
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

// avatar.studio (default OFF): the ROXTRA Avatar Editor (lazy content/avatar-app.js frames avatar/page/index.html) replaces Roblox's
// editor on screen; Roblox's editor is only hidden. Everything below (classic) runs only once Roblox's editor is what you see: setting off,
// "Use Roblox's editor", or any failure of the ROXTRA editor (it falls back by itself).
loadSettings().then((s: Settings) => {
  if (!s["avatar.studio"]) return classic(s);
  let ran = false;
  const once = () => { if (!ran) { ran = true; classic(s); } };
  if (sessionStorage.getItem("rx-avapp-roblox")) { sessionStorage.removeItem("rx-avapp-roblox"); return once(); } // "Use Roblox's editor" after a Save reloads into Roblox's
  void waitFor("#avatar-react-container, #content", 10_000).then(() => (import(/* @vite-ignore */ chrome.runtime.getURL("content/avatar-app.js")) as Promise<typeof import("../avatarApp")>)
    .then((m) => { if (!m.mountApp({ onRoblox: once })) once(); }, once));
});
function classic(s: Settings): void {
  if (s["avatar.wrap"]) {
    injectStyle("rx-avtabs-css", `@import"${chrome.runtime.getURL("content/avtabs.css")}";`);
    document.addEventListener("click", (e) => { if ((e.target as Element).closest?.(UL)) { requestAnimationFrame(fitMenus); setTimeout(fitMenus, 120); } }, { capture: true, passive: true });
  }

  // sticky preview, search / filters over Roblox's grid, R6 warning (RoValra ports, avatarPlus.ts)
  if (s["avatar.stickyPreview"] || s["avatar.gridSearch"] || s["avatar.r6NoWarn"]) void (import(/* @vite-ignore */ chrome.runtime.getURL("content/avatarplus-ui.js")) as Promise<unknown>).catch(() => undefined);

  // ── lazy modules, each only once its kind of card exists (checked on idle and after clicks/scrolls, never by an observer):
  //    Roblox Plus prices (a priced card), outfits with deleted items (an outfit card) ──
  const lazy: [string, string][] = [];
  if (s["plus.tier"] !== "off") lazy.push([PRICED_CARD, PLUS]);
  if (s["avatar.repair"]) lazy.push([OUTFIT_CARD, OUTFITS]);
  let lazyT = 0;
  const lazyCheck = () => {
    for (const x of [...lazy]) if (document.querySelector(x[0])) {
      lazy.splice(lazy.indexOf(x), 1);
      (import(/* @vite-ignore */ chrome.runtime.getURL(x[1])) as Promise<unknown>).catch(() => lazy.push(x));
    }
  };
  if (lazy.length) {
    idle(lazyCheck, 4000);
    const later = () => { if (!lazy.length) return; clearTimeout(lazyT); lazyT = window.setTimeout(lazyCheck, 900); };
    document.addEventListener("click", later, { capture: true, passive: true });
    addEventListener("scroll", later, { passive: true });
  }
  // UGC Tester as a page: /my/avatar#rx-ugc (optionally #rx-ugc=ids or links); the module is imported only for that hash
  const ugc = () => {
    const m = /^#rx-ugc(?:=(.*))?$/i.exec(location.hash);
    if (m && s["avatar.ugcTester"] !== false) void (import(/* @vite-ignore */ chrome.runtime.getURL("content/ugctester-ui.js")) as Promise<typeof import("../ugcTester")>)
      .then((u) => u.openTester(u.parseRefs(decodeURIComponent(m[1] ?? "")))).catch(() => undefined);
  };
  ugc(); addEventListener("hashchange", ugc);

  // ── Equip multiple accessories in Roblox's own grid + the "Advanced" button under the preview: tiny hooks, logic elsewhere ──
  // avatar.gridMulti: Roblox's own editor does every click; content/avatar-main.js (page world, src/content/avatarMain.ts) corrects the list it
  // sends to set-wearing-assets and reports the real worn ids here, so content/avatar-grid.js can mark the cards Roblox's stale state got wrong.
  let G: Grid | undefined, gridP: Promise<Grid> | undefined, A: Aved | undefined;
  const grid = (): Promise<Grid> => (gridP ??= (import(/* @vite-ignore */ chrome.runtime.getURL(GRID)) as Promise<Grid>).then((m) => (G = m), (e) => { gridP = undefined; throw e; }));
  // "Advanced" under Roblox's Redraw line (content/avatar-grid.js, on idle) only while the ROXTRA avatar editor is off or could not mount
  // avatar.quick: the quick tools block under the preview (Save as outfit, Update outfit, Copy IDs, Wear by ID, R6/R15, Redraw, Studio) replaces
  // the Advanced link and folds its panel in; all of it lives in the lazy content/avatar-grid.js (src/content/avatarSide.ts)
  let studioOpen: (() => void) | null = null;
  const adv = () => {
    if (s["avatar.quick"]) grid().then((m) => m.mountQuick({ studio: s["avatar.tools"] ? () => studioOpen?.() : null }), () => 0);
    else if (s["avatar.advanced"]) grid().then((m) => m.mountAdvanced(), () => 0);
  };
  // ROXTRA avatar editor (avatar.aved, content/avatar-aved.js): imported on idle; while it is up it STAGES asset card clicks (nothing is sent until its Save)
  if (s["avatar.aved"]) idle(() => void (import(/* @vite-ignore */ chrome.runtime.getURL(AVED)) as Promise<Aved>).then((m) => m.mount(s).then((ok) => { if (ok) A = m; else adv(); })).catch(adv), 1500);
  else idle(adv);
  const root = document.getElementById("content") ?? document.body;
  const hook = (e: MouseEvent) => {
    // the extension was reloaded or updated under this open page: this old script must not swallow Roblox's clicks any more
    if (!chrome.runtime?.id) { root.removeEventListener("click", hook, true); return; }
    const t = e.target as HTMLElement, li = t.closest?.<HTMLElement>("li.item-card");
    if (!li || !e.isTrusted || e.button || !t.closest(".item-card-thumb-container,.item-card-thumb") || li.closest("#rx-av,#rx-adv")
      || !/^asset$/i.test(li.querySelector("[data-thumbnail-type]")?.getAttribute("data-thumbnail-type") ?? "") || !A?.claims(li)) return;
    e.preventDefault(); e.stopPropagation();
    void A.card(li, t);
  };
  if (s["avatar.aved"]) root.addEventListener("click", hook, true);
  if (s["avatar.gridMulti"]) {
    // page -> extension: only {t:"worn", ids: safe integers (<= 300), div, fix: booleans}; anything else is dropped
    document.addEventListener(GM_EVT + "-p", (e) => {
      let o: { t?: unknown; ids?: unknown; div?: unknown; fix?: unknown };
      try { o = JSON.parse(String((e as CustomEvent).detail)); } catch { return; }
      const ids = o?.ids;
      if (o?.t !== "worn" || !Array.isArray(ids) || ids.length > 300 || !ids.every(Number.isSafeInteger) || typeof o.div !== "boolean" || typeof o.fix !== "boolean") return;
      if ((o.div || G) && chrome.runtime?.id) grid().then((m) => m.sync(ids as number[], o.div as boolean, o.fix as boolean), () => 0);
    });
    document.dispatchEvent(new CustomEvent(GM_EVT + "-x", { detail: "on" }));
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
  studioOpen = () => { void toggle().then(() => entry?.scrollIntoView({ block: "nearest", behavior: "smooth" })); };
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
}
