// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:166090-166275 (sidebar: Tiny / Enable Sidebar Toggle / Sidebar Hidden / Pinned, the menu button flips "Sidebar Hidden", aria-expanded), 162946-162980 + 97667-97696 (Age Group in Top Bar), 166105-166140 + 108795-108873 (Voice Ban Indicator under the name), 175177-175250 (GameCardSize, LockScroll)
// Sidebar, top bar and game list options: a lazy ES module (content/bars.js) that global.ts (core, every page) imports only while one
// of the `bar.*` / `list.*` settings is on. It reads and watches the settings itself.
//  - Left menu modes: pure CSS (shared/bars.ts) + one delegated click listener on Roblox's own menu button.
//  - Age group chip beside your name on the top bar, voice-suspension line under your name in the menu: one GET each, cached 10 min
//    per account in the tab (rbx() mirror), only while their switch is on.
//  - Game lists (Home, Charts): rows and their scrollers are tagged (data-rx-gl / data-rx-lock), the CSS matches only the tags.
// No page-wide observers: short waitFor()s, one childList observer on the menu list (about 15 rows), re-scans of the game rows on scrollend.
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, saveSiteSettings, siteSaveError, watchSettings, type Settings } from "../shared/settingsCore";
import { rbx } from "../shared/api";
import { metaViewerId } from "../shared/session";
import { webClientLink } from "./webClientLink";
import { ageLabel, listCss, menuShown, ownsMenuButton, sidebarCss, voiceBan, voiceBanText, voiceBanTitle, type BarOpts } from "../shared/bars";

const MENU_UL = "#left-navigation-container nav>ul";
const MENU_BTN = ".rbx-nav-collapse .menu-button";
const AGE_LI = "#header li.age-bracket-label";
const TTL = 600_000; // RoGold keeps both answers 10 minutes

let s: Settings | null = null;
const on = (k: string) => s?.[k] === true;
const opts = (): BarOpts => ({ tiny: on("bar.sidebarTiny"), toggle: on("bar.sidebarToggle"), hidden: on("bar.sidebarHidden"), pinned: on("bar.sidebarPinned"), hidePlus: on("bar.hidePlus") });

const CSS = `
.rx-vb{display:block;margin-top:2px;font:600 12px/1.3 var(--rx-font);color:var(--rx-warn);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-age{display:inline-flex;align-items:center;height:18px;margin-left:4px;padding:0 6px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);
font:600 11px/1 var(--rx-font);color:inherit;opacity:.85;white-space:nowrap;align-self:center}`;

// ── left menu ────────────────────────────────────────────────────────────────
function menuButton(): HTMLElement | null { return document.querySelector<HTMLElement>(MENU_BTN); }
function syncButton(): void {
  const b = menuButton();
  if (!b) return;
  const shown = menuShown(opts(), innerWidth);
  if (opts().toggle && shown !== null) b.setAttribute("aria-expanded", String(shown)); else b.removeAttribute("aria-expanded");
}
// One capturing listener (document): it runs before React's root listener, so at the widths where the button is ours Roblox's drawer
// state never flips (it would pop open later when the window gets narrow).
let clickHooked = false;
function hookClick(): void {
  if (clickHooked) return;
  clickHooked = true;
  document.addEventListener("click", (e) => {
    const o = opts();
    if (!ownsMenuButton(o, innerWidth) || !(e.target as Element | null)?.closest?.(MENU_BTN)) return;
    e.stopPropagation();
    e.preventDefault();
    void saveSiteSettings({ "bar.sidebarHidden": !o.hidden }).catch(siteSaveError); // watchSettings below re-applies the CSS
  }, true);
  addEventListener("resize", syncButton, { passive: true });
}

// Tiny menu: the labels are hidden, so every link gets its label as a tooltip (and keeps it for screen readers).
function titleLinks(ul: Element): void {
  for (const a of ul.querySelectorAll<HTMLElement>(":scope>li>:is(a,button)")) {
    // the label span (Roblox: icon span, label span, count badge); the profile row: the display name
    const t = ((a.querySelector(":scope>span:nth-of-type(2),:scope>div span>span") ?? a).textContent ?? "").replace(/\s+/g, " ").trim();
    if (t && !a.title) { a.title = t; a.dataset.rxTitle = ""; }
  }
}
function untitleLinks(): void {
  document.querySelectorAll<HTMLElement>(`${MENU_UL}>li>[data-rx-title]`).forEach((a) => { a.removeAttribute("title"); delete a.dataset.rxTitle; });
}

let menuObs: MutationObserver | null = null;
function watchMenu(ul: Element): void {
  if (menuObs) return;
  let t = 0;
  // the menu list only (no subtree): Roblox re-rendering a row brings back our tooltip and voice line
  menuObs = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => void decorateMenu(), 150); });
  menuObs.observe(ul, { childList: true });
}

// ── voice suspension under your name ─────────────────────────────────────────
let ban: { uid: number; text: string; title: string } | null = null;
async function loadBan(): Promise<void> {
  const uid = metaViewerId();
  if (!uid) { ban = null; return; }
  if (ban?.uid === uid) return;
  try {
    const b = voiceBan(await rbx<unknown>("https://voice.roblox.com/v1/settings", { ttl: TTL, retry429: false }), Date.now());
    ban = b ? { uid, text: voiceBanText(b, Date.now()), title: voiceBanTitle(b) } : { uid, text: "", title: "" };
  } catch { ban = { uid, text: "", title: "" }; } // no answer: show nothing
}
function placeBan(ul: Element): void {
  const col = ul.querySelector<HTMLElement>(':scope>li:first-child>a[href$="/users/profile"]>div');
  const have = ul.querySelector(".rx-vb");
  if (!on("bar.voiceBan") || !ban?.text || !col) { have?.remove(); return; }
  if (have && have.parentElement === col) return;
  have?.remove();
  col.append(h("span", { class: "rx-vb", title: ban.title, role: "status" }, ban.text));
}

async function decorateMenu(): Promise<void> {
  const ul = document.querySelector(MENU_UL);
  if (!ul) return;
  if (on("bar.sidebarTiny")) titleLinks(ul); else untitleLinks();
  for (const li of ul.children) { // the Roblox Plus row (bar.hidePlus): tagged so the whole row, gap included, can go
    const plus = on("bar.hidePlus") && !!li.querySelector(':scope>a[href$="/plus"]');
    if (plus !== li.hasAttribute("data-rx-plus")) li.toggleAttribute("data-rx-plus", plus);
  }
  if (on("bar.voiceBan")) await loadBan();
  placeBan(ul);
  if (on("bar.sidebarTiny") || on("bar.voiceBan") || on("bar.hidePlus")) watchMenu(ul);
  else { menuObs?.disconnect(); menuObs = null; }
}

// ── age group chip on the top bar ────────────────────────────────────────────
let age: { uid: number; label: string | null } | null = null;
async function placeAge(): Promise<void> {
  const want = on("bar.ageGroup");
  if (!want) { document.querySelectorAll(".rx-age").forEach((n) => n.remove()); return; }
  const uid = metaViewerId();
  if (!uid) return;
  const li = await waitFor<HTMLElement>(AGE_LI, 15000);
  if (!li || !on("bar.ageGroup")) return;
  if (age?.uid !== uid) {
    try { age = { uid, label: ageLabel(await rbx<unknown>("https://users.roblox.com/v1/users/authenticated/age-bracket", { ttl: TTL, retry429: false })) }; }
    catch { age = { uid, label: null }; }
  }
  if (!age.label || !on("bar.ageGroup")) return;
  const have = li.querySelector<HTMLElement>(".rx-age");
  if (have) { have.textContent = age.label; return; }
  li.append(h("span", { class: "rx-age", title: age.label === "13+" ? "Your account is 13 or older" : "Your account is under 13" }, age.label));
}

// ── game lists (Home, Charts) ────────────────────────────────────────────────
const LIST_PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:home|charts|discover)(?:\/|$)/i;
// a game in a row: logged-in SDUI items (Home, Charts) and the logged-out classic cards; never the friends row
const ITEM = '[id="collection-carousel-item"],li.game-card,.sdui-game-tile-wrapper';
const seenRows = new WeakSet<Element>();
function scanRows(): void {
  const size = s?.["list.cardSize"], zoom = size === "compact" || size === "large", lock = on("list.lockScroll");
  if (!zoom && !lock) return;
  for (const item of document.querySelectorAll(ITEM)) {
    // a SDUI tile wrapper sits inside its carousel item: its row is the item's parent
    const it = item.matches(".sdui-game-tile-wrapper") ? item.closest('[id="collection-carousel-item"]') ?? item : item;
    const row = it.parentElement;
    if (!row || seenRows.has(row)) continue;
    seenRows.add(row);
    row.setAttribute("data-rx-gl", "");
    // the row's horizontal scroller: the row itself or one of its next 3 parents (one style read each, once per row)
    let n: Element | null = row;
    for (let d = 0; n && d < 4; d++, n = n.parentElement) {
      if (n.matches("body,#HomeContainer,.game-home-page-container")) break;
      const ox = getComputedStyle(n).overflowX;
      if (ox === "auto" || ox === "scroll") { n.setAttribute("data-rx-lock", ""); break; }
    }
  }
}
let listTimer = 0, listHooked = false;
function startLists(): void {
  if (!LIST_PAGE.test(location.pathname)) return;
  const size = s?.["list.cardSize"];
  injectStyle("rx-lists", listCss({ size: typeof size === "string" ? size : "", lock: on("list.lockScroll") }));
  void waitFor(ITEM, 20000).then(() => scanRows());
  if (listHooked) return;
  listHooked = true;
  // Roblox adds rows as the page grows: look again after load settles and whenever a scroll ends (cheap: a row is checked once)
  for (const ms of [1500, 4000, 8000]) setTimeout(scanRows, ms);
  addEventListener("scrollend", () => { clearTimeout(listTimer); listTimer = window.setTimeout(scanRows, 200); }, { passive: true });
}

// ── apply ────────────────────────────────────────────────────────────────────
// top-bar buttons, community funds, age theme and badge (RoValra ports, content/rvNav.ts): loaded once one of them is set
let nav: Promise<typeof import("./rvNav")> | null = null;
const navOn = () => ["friendsButton", "messagesButton", "privacy", "betaPrograms", "groupFunds", "ageTheme", "ageBadge"].some((k) => s?.[`bar.${k}`]);
function applyNav(next: Settings): void {
  if (!nav && !navOn()) return;
  nav ??= import(chrome.runtime.getURL("content/rvnav-ui.js"));
  void nav.then((m) => m.apply(next)).catch(() => { nav = null; });
}

function apply(next: Settings): void {
  s = next;
  applyNav(next);
  const o = opts();
  injectStyle("rx-bars", sidebarCss(o));
  if (on("bar.voiceBan") || on("bar.ageGroup")) injectStyle("rx-bars-ui", CSS);
  if (o.toggle) hookClick();
  syncButton();
  const ready = () => {
    void decorateMenu();
    void placeAge();
    webClientLink(on("bar.webClient"));
    startLists();
    syncButton();
    if (o.toggle && !menuButton()) void waitFor(MENU_BTN, 15000).then(syncButton);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true }); else ready();
  // the menu list renders after the page: decorate it once it is there (only when something needs it)
  if ((on("bar.sidebarTiny") || on("bar.voiceBan") || on("bar.hidePlus")) && !document.querySelector(MENU_UL)) void waitFor(MENU_UL, 20000).then((ul) => { if (ul) void decorateMenu(); });
}

void loadSettings().then(apply);
watchSettings(apply);
