// Home section manager (lazy ES module content/homelayout.js, loaded by pages/home.ts on /home):
//  - order and hiding of Roblox's Home sections: the user's own layout (Layout editor, roxtra.layout `home`), else the
//    defaults home.order (Continue + Favorites under the friends) and home.hideEvent (event banner hidden);
//  - the "Customize Home" button (setting home.customizeButton, needs layout.editor) that opens the Layout editor's Home tab.
//
// PERF (found live 2026-12-17: a `:has()` rule over the Home container froze a tab with ~300 tiles and 189 friends):
// sections are TAGGED here (wrapper data-rx-ho, sections data-rx-hs=<key>, keys in shared/homeLayout.ts) and the CSS
// matches only those tags. Tagging is O(sections); the one observer sees only the wrapper's own children (childList, no
// subtree), plus three bounded re-checks for headers that fill in late. No polling, no page-wide observer, no :has().
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { LAYOUT_EVENT, LAYOUT_KEY } from "../shared/layout";
import { homeCss, homeFrom, homePlan, liveSections, sectionWrap, type HomePlan } from "../shared/homeLayout";

const onHome = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home(?:\/|$)/i.test(location.pathname);
const ORDER_ID = "rx-home-order";
const W = "[data-rx-ho]";
let wrapEl: HTMLElement | null = null;
let mo: MutationObserver | null = null;
let timer = 0;
let settings: Settings | null = null;
let saved: ReturnType<typeof homeFrom> | null = null;

function tag(wrap: HTMLElement): void {
  for (const { el, key } of liveSections(wrap)) {
    const e = el as HTMLElement;
    if (key) { if (e.dataset.rxHs !== key) e.dataset.rxHs = key; }
    else if (e.dataset.rxHs) delete e.dataset.rxHs;
  }
}

const findWrap = async () => sectionWrap(await waitFor<HTMLElement>(".game-home-page-container .friend-carousel-container", 25000));

async function apply(): Promise<void> {
  const s = settings;
  if (!s || !saved) return;
  const plan: HomePlan | null = homePlan(saved, s["home.order"] !== false, s["home.hideEvent"] !== false);
  injectStyle(ORDER_ID, homeCss(plan, W));
  if (!plan) { mo?.disconnect(); mo = null; if (wrapEl) delete wrapEl.dataset.rxHo; return; }
  const wrap = wrapEl?.isConnected ? wrapEl : await findWrap();
  if (!wrap) return;
  if (wrap !== wrapEl) { mo?.disconnect(); mo = null; wrapEl = wrap; }
  wrap.dataset.rxHo = "";
  tag(wrap);
  if (!mo) {
    // childList only on the wrapper itself; a section filling in its header later is caught by the short re-checks
    mo = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(() => { if (wrap.isConnected) tag(wrap); else void apply(); }, 120); });
    mo.observe(wrap, { childList: true });
    for (const ms of [800, 2500, 6000]) setTimeout(() => wrap.isConnected && tag(wrap), ms);
  }
}

// ── "Customize Home" button ──────────────────────────────────────────────────
// Right of the Home title when the title sits alone in its row (that row becomes a flex row), otherwise a thin
// right-aligned bar above the Home sections. Never inside the sections wrapper, so it takes no part in their order.
const BTN = "rx-hl-btn";
// sliders icon as a CSS mask (same drawing as icons.ts "sliders"), so this module needs no icon set
const ICON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M4 7h10M18 7h2M4 17h2M10 17h10'/%3E%3Ccircle cx='16' cy='7' r='2'/%3E%3Ccircle cx='8' cy='17' r='2'/%3E%3C/svg%3E")`;
const BTN_CSS = `
[data-rx-hh]{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
[data-rx-hh]>h1{min-width:0}
#rx-hl-bar{display:flex;justify-content:flex-end;margin:0 0 8px}
#${BTN}{margin-left:auto;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;box-sizing:border-box;cursor:pointer;white-space:nowrap;
font:600 14px/1 var(--rx-font);color:var(--rx-text-strong);background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);
transition:background-color var(--rx-dur-1) var(--rx-ease),border-color var(--rx-dur-1) var(--rx-ease)}
#${BTN}::before{content:"";width:16px;height:16px;flex:none;background:currentColor;opacity:.8;-webkit-mask:${ICON} center/contain no-repeat;mask:${ICON} center/contain no-repeat}
#${BTN}:hover{background:var(--rx-hover);border-color:var(--rx-line-strong)}
#${BTN}:active{background:var(--rx-press)}
#${BTN}:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}`;

let guard: MutationObserver | null = null, remounts = 0;
const wantBtn = () => settings?.["layout.editor"] !== false && settings?.["home.customizeButton"] !== false;

async function mountBtn(): Promise<void> {
  if (!wantBtn() || document.getElementById(BTN)) return;
  const box = await waitFor<HTMLElement>("#HomeContainer .game-home-page-container", 20000);
  if (!box || !wantBtn() || document.getElementById(BTN)) return;
  injectStyle("rx-hl-style", BTN_CSS);
  const title = box.closest("#HomeContainer")?.querySelector("h1");
  const row = title?.parentElement;
  const btn = h("button", {
    id: BTN, type: "button", title: "Arrange or hide Home sections", "aria-haspopup": "dialog",
    onclick: () => document.dispatchEvent(new CustomEvent(LAYOUT_EVENT, { detail: "home" })), // content/layout.ts opens the editor's Home tab
  }, "Customize Home");
  // the title row is used only when the title is its only child and it lies outside the sections (nothing else gets rearranged)
  let parent: HTMLElement;
  if (title && row && row.children.length === 1 && !row.closest(".game-home-page-container")) { row.dataset.rxHh = ""; title.after(btn); parent = row; }
  else { box.before(h("div", { id: "rx-hl-bar" }, btn)); parent = box.parentElement!; }
  guard?.disconnect();
  guard = new MutationObserver(() => {
    if (btn.isConnected) return;
    guard?.disconnect(); guard = null;
    if (++remounts <= 5) void mountBtn();
  });
  guard.observe(parent, { childList: true }); // this one node only, never the page
}

function unmountBtn(): void {
  guard?.disconnect(); guard = null;
  document.querySelector("[data-rx-hh]")?.removeAttribute("data-rx-hh");
  document.getElementById("rx-hl-bar")?.remove();
  document.getElementById(BTN)?.remove();
}

// ── boot ─────────────────────────────────────────────────────────────────────
if (onHome()) {
  void Promise.all([loadSettings(), chrome.storage.local.get(LAYOUT_KEY)]).then(([s, got]) => {
    settings = s; saved = homeFrom(got[LAYOUT_KEY]);
    void apply(); void mountBtn();
  });
  watchSettings((s) => { settings = s; void apply(); if (wantBtn()) void mountBtn(); else unmountBtn(); });
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c[LAYOUT_KEY]) { saved = homeFrom(c[LAYOUT_KEY].newValue); void apply(); } });
}
