// /my/account: adds a ROXTRA tab to Roblox's own settings tab list. Tiny on purpose: the settings UI itself (the whole
// registry, ~45 KB) is a lazy module that is import()ed only when the tab is first opened (same pattern as
// shared/view3dLoader.ts; built as content/settings-ui.js).
//
// Roblox's React owns the tab list and `div.tab-content.rbx-tab-content`. We never remove or empty either: the tab is an
// extra <li> in the list, Roblox's content is hidden with a data attribute (not a class: React rewrites className), and
// our panel is a sibling of it. Roblox's own active tab (class `active` + aria-current on its <a>) is stripped while
// ROXTRA is open and put back when any Roblox tab is chosen. Observers are scoped to the tab list and its parent only.
// Roblox's router rewrites any unknown hash (including `#!/roxtra`) to its first tab, so the hash is never written: the tab
// opens from a click or from the deep link `/my/account?roxtra=settings`, and stays open by internal state.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { TAB_HASH, isRoxtraHash, setOpenHook, wantsRoxtraTab, withoutRoxtraParam } from "../shared/accountTab";

const LIST = "ul.menu-vertical[role=tablist]";
const OWN = "div.tab-content.rbx-tab-content";
const TAB = "roxtra", PANEL = "roxtra-panel", HIDE = "data-rx-hide";
const CSS = `[${HIDE}]{display:none!important}#${PANEL}[hidden]{display:none!important}#${PANEL}{padding-top:8px}`;

let enabled = false, active = false, savedHref = "";
let mounted: { destroy(): void } | undefined;
let panel: HTMLElement | null = null;
let listObs: MutationObserver | null = null, parentObs: MutationObserver | null = null, watched: Element | null = null;
let waiting = false, settleT = 0;

const getList = () => document.querySelector<HTMLElement>(LIST);
const robloxContent = () => document.querySelector<HTMLElement>(`${OWN}:not(#${PANEL})`);
const robloxTabs = (list: Element) => [...list.querySelectorAll<HTMLAnchorElement>("a.menu-option-content")].filter((a) => a.parentElement?.id !== TAB);
const hasActive = (a: Element) => a.classList.contains("active") || a.hasAttribute("aria-current");
const setActive = (a: Element, on: boolean) => {
  if (on) { if (!a.classList.contains("active")) a.classList.add("active"); if (a.getAttribute("aria-current") !== "page") a.setAttribute("aria-current", "page"); }
  else { if (a.classList.contains("active")) a.classList.remove("active"); if (a.hasAttribute("aria-current")) a.removeAttribute("aria-current"); }
};

function makeTab(): HTMLLIElement {
  return h("li", { id: TAB, role: "tab", class: "menu-option" },
    h("a", { class: "menu-option-content", href: TAB_HASH }, h("span", { class: "font-caption-header" }, "ROXTRA"), h("span", { class: "rbx-tab-subtitle" })));
}

/** Add the tab (as the last item) and the panel if missing, watch the list, then show the current state. */
function ensure() {
  if (!enabled) return;
  const list = getList();
  if (!list) {
    if (!waiting) { waiting = true; void waitFor(LIST, 10000).then((l) => { waiting = false; if (l) ensure(); }); }
    return;
  }
  let tab = list.querySelector<HTMLElement>(`:scope > #${TAB}`);
  if (!tab) { tab = makeTab(); list.append(tab); }
  else if (list.lastElementChild !== tab) list.append(tab);
  const c = robloxContent();
  if (c) {
    panel ??= h("div", { id: PANEL, class: "tab-content rbx-tab-content", hidden: true });
    if (c.nextElementSibling !== panel) c.after(panel);
  }
  watch(list);
  render();
}

function watch(list: HTMLElement) {
  if (watched === list) return;
  listObs?.disconnect(); parentObs?.disconnect(); watched = list;
  // the tab list: our tab removed or pushed off the end, or Roblox re-asserting its own active tab
  listObs = new MutationObserver(() => {
    const tab = list.querySelector(`:scope > #${TAB}`);
    if (!tab || list.lastElementChild !== tab || (active && robloxTabs(list).some(hasActive))) ensure();
  });
  listObs.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-current"] });
  // its parent: the whole list replaced by a re-render
  if (list.parentElement) {
    parentObs = new MutationObserver(() => { if (!list.isConnected) { watched = null; ensure(); } else if (active && !robloxContent()?.hasAttribute(HIDE)) render(); });
    parentObs.observe(list.parentElement, { childList: true });
  }
}

/** Make the DOM match `active` (idempotent: only writes what differs). */
function render() {
  const list = getList(), a = list?.querySelector<HTMLAnchorElement>(`:scope > #${TAB} > a`);
  if (!list || !a) return;
  const c = robloxContent();
  if (active) {
    for (const o of robloxTabs(list)) if (hasActive(o)) { savedHref = o.getAttribute("href") ?? savedHref; setActive(o, false); }
    setActive(a, true);
    if (c && !c.hasAttribute(HIDE)) c.setAttribute(HIDE, "1");
    if (panel) { panel.hidden = false; if (!panel.firstChild) void mountPanel(); }
  } else {
    setActive(a, false);
    c?.removeAttribute(HIDE);
    if (panel) panel.hidden = true;
  }
}

function activate() {
  if (!enabled) return;
  active = true;
  ensure();
}

/** Back to Roblox: `href` is the Roblox tab being opened (or "" to use the hash / the tab that was active before). */
function deactivate(href = "") {
  if (!active) return;
  active = false;
  const list = getList();
  if (list) {
    const tabs = robloxTabs(list);
    const want = href || (/^#!\/[a-z0-9-]+/i.test(location.hash) && !isRoxtraHash(location.hash) ? location.hash : savedHref);
    const target = tabs.find((t) => t.getAttribute("href") === want);
    if (target) { for (const t of tabs) if (t !== target && hasActive(t)) setActive(t, false); setActive(target, true); }
  }
  render();
}

/** Re-check now and once more shortly after: Roblox may re-render the list in response to a click or a route change. */
function settle() {
  ensure();
  clearTimeout(settleT);
  settleT = window.setTimeout(() => { ensure(); }, 300);
}

/** Roblox's router rewrites any hash it does not know (`#!/roxtra`) to its first tab, immediately. So the hash is never
 *  written or restored here: ROXTRA stays open (internal state) until the user picks a Roblox tab, whatever the hash does. */
function onHash() {
  if (!enabled) return;
  if (isRoxtraHash(location.hash)) activate();
  settle();
}

function onClick(e: Event) {
  if (!enabled) return;
  const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a.menu-option-content");
  if (!a || !a.closest(LIST)) return;
  if (a.parentElement?.id === TAB) {
    const me = e as MouseEvent;
    if (me.button === 0 && !me.ctrlKey && !me.metaKey && !me.shiftKey && !me.altKey) e.preventDefault(); // no hash change: the router would only rewrite it
    activate();
  } else if (active) deactivate(a.getAttribute("href") ?? "");
  settle();
}

async function mountPanel() {
  if (!panel) return;
  const p = panel;
  p.replaceChildren(h("p", { class: "text-body-medium", role: "status" }, "Loading ROXTRA settings…"));
  try {
    const mod = (await import(/* @vite-ignore */ chrome.runtime.getURL("content/settings-ui.js"))) as { mountSettingsUi(c: HTMLElement, o: { embedded: boolean }): Promise<{ destroy(): void }> };
    if (p !== panel) return;
    const box = h("div");
    p.replaceChildren(box);
    const ui = await mod.mountSettingsUi(box, { embedded: true });
    if (p === panel) mounted = ui;
    else ui.destroy();
  } catch {
    p.replaceChildren(h("p", { class: "text-body-medium" }, "Could not load the ROXTRA settings. "),
      h("button", { type: "button", class: "btn-control-md", onclick: () => { p.replaceChildren(); render(); } }, "Try again"));
  }
}

function disable() {
  deactivate();
  listObs?.disconnect(); parentObs?.disconnect(); listObs = parentObs = watched = null;
  getList()?.querySelector(`:scope > #${TAB}`)?.remove();
  robloxContent()?.removeAttribute(HIDE);
  mounted?.destroy(); mounted = undefined;
  panel?.remove(); panel = null;
}

function begin() {
  injectStyle("roxtra-account-css", CSS);
  // deep link `?roxtra=settings` (Roblox's hash router ignores the query): open the tab, then drop the parameter so a reload does not reopen it
  if (wantsRoxtraTab(location.search)) {
    active = true;
    history.replaceState(history.state, "", location.pathname + withoutRoxtraParam(location.search) + location.hash);
  }
  ensure();
}

// delegated listeners (all guarded by `enabled`): no observer exists until the tab list does
document.addEventListener("click", onClick, true);
window.addEventListener("hashchange", onHash);
window.addEventListener("pageshow", settle);
// the gear item on this very page: open in place. A function on the isolated world's global, not a DOM event: page scripts cannot
// reach it, and it acts only on a real click (gearmenu.ts passes the click; isTrusted is checked here too).
setOpenHook((e) => { if (!enabled || !e.isTrusted) return false; activate(); settle(); return true; });

void loadSettings().then((s) => {
  enabled = s["settings.inRoblox"] === true;
  if (enabled) begin();
  watchSettings((n) => {
    const v = n["settings.inRoblox"] === true;
    if (v === enabled) return;
    enabled = v;
    if (!v) disable(); else begin();
  });
});
