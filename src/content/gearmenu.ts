// "ROXTRA settings" (and "Creator dashboard", creator.gearItem) items in the top-bar gear menu, right after Roblox's "Settings" item. The menu is a Radix popover that
// exists in the DOM only while open, so there is nothing to observe: two delegated listeners on the gear button (click,
// and the keys that open a button menu) start one short wait for the menu element (the shared waitFor, bounded), then the
// Settings item is cloned so classes, hover layer and focus styling match. Folded into the always-on coreidle bundle.
// Does nothing when the menu is not shaped like test/specs notes say (live-selectors.md "Gear menu").
import { waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { TAB_URL, nextMenuIndex, openInPlace } from "../shared/accountTab";
import { CREATOR_EVENT, CREATOR_URL } from "../shared/creator";
import { LAYOUT_EVENT } from "../shared/layout";

const TRIGGER = "#navbar-settings button";
const MARK = "data-rx-gear";
const MARK_CREATOR = "data-rx-gear-creator"; // own marker: the settings item keeps the only data-rx-gear
const MARK_LAYOUT = "data-rx-gear-layout";
const ACCOUNT_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?my\/account\/*$/i;
let busy = false;
const OPEN_SETTINGS = "settings"; // not an event any more: see openInPlace (shared/accountTab.ts)

async function onOpen(btn: HTMLElement) {
  if (busy || btn.getAttribute("data-state") === "open") return; // an open menu: this click closes it
  const id = btn.getAttribute("aria-controls");
  if (!id) return;
  busy = true;
  try {
    const s = await loadSettings(); // read when the gear is used, never at page load
    const want = { settings: s["settings.inRoblox"] === true && s["settings.gearItem"] === true, creator: s["creator.enabled"] === true && s["creator.gearItem"] === true, layout: s["layout.editor"] !== false };
    if (!want.settings && !want.creator && !want.layout) return;
    let dlg = await waitFor<HTMLElement>("#" + CSS.escape(id), 1500);
    if (!dlg) { const id2 = btn.getAttribute("aria-controls"); dlg = id2 && id2 !== id ? document.getElementById(id2) : null; }
    if (dlg) insert(dlg, btn, want);
  } finally { busy = false; }
}

function insert(dlg: HTMLElement, btn: HTMLElement, want: { settings: boolean; creator: boolean; layout: boolean }) {
  const menu = dlg.querySelector<HTMLElement>("[role=menu]");
  if (!menu || menu.querySelector(`[${MARK}],[${MARK_CREATOR}],[${MARK_LAYOUT}]`)) return;
  const settings = [...menu.querySelectorAll<HTMLAnchorElement>("a[role=menuitem]")].find((a) => {
    try { const u = new URL(a.href, location.href); return ACCOUNT_PATH.test(u.pathname) && !u.hash; } catch { return false; }
  });
  if (!settings) return;
  const ours: HTMLAnchorElement[] = [];
  const add = (label: string, url: string | null, event: string, mark: string) => { // url null = no page: the item only sends the event
    const item = settings.cloneNode(true) as HTMLAnchorElement;
    const texts: Text[] = [];
    for (const w = document.createTreeWalker(item, NodeFilter.SHOW_TEXT); w.nextNode();) if (w.currentNode.nodeValue?.trim()) texts.push(w.currentNode as Text);
    if (!texts.length) return;
    texts[0].nodeValue = label;
    for (const t of texts.slice(1)) t.nodeValue = "";
    for (const a of ["id", "data-state", "data-highlighted", "aria-labelledby"]) item.removeAttribute(a);
    if (url) item.href = url; else item.href = "#";
    item.setAttribute(mark, "1");
    item.addEventListener("click", (e) => {
      if (!url) { e.preventDefault(); document.dispatchEvent(new CustomEvent(event)); setTimeout(() => { if (btn.getAttribute("data-state") === "open") btn.click(); }, 0); return; }
      // already on /my/account: open in place (a real click only, through accountsettings.ts's isolated-world hook); otherwise,
      // or for a script-made click, the link loads the page
      if (ACCOUNT_PATH.test(location.pathname) && (event === OPEN_SETTINGS ? openInPlace(e) : !document.dispatchEvent(new CustomEvent(event, { cancelable: true })))) e.preventDefault();
      setTimeout(() => { if (btn.getAttribute("data-state") === "open") btn.click(); }, 0); // an in-place open leaves the menu open otherwise
    });
    (ours[ours.length - 1] ?? settings).after(item);
    ours.push(item);
  };
  if (want.settings) add("ROXTRA settings", TAB_URL, OPEN_SETTINGS, MARK);
  if (want.creator) add("Creator dashboard", CREATOR_URL, CREATOR_EVENT, MARK_CREATOR);
  if (want.layout) add("Layout", null, LAYOUT_EVENT, MARK_LAYOUT);
  if (!ours.length) return;
  // Radix only knows the items it rendered, so arrow keys over a list that includes ours are handled here
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const cur = items.findIndex((x) => x === document.activeElement || x.contains(document.activeElement));
    if (e.key === " " && cur >= 0 && ours.includes(items[cur] as HTMLAnchorElement)) { e.preventDefault(); e.stopPropagation(); items[cur].click(); return; }
    const next = nextMenuIndex(items.length, cur, e.key);
    if (next == null) return;
    e.preventDefault(); e.stopPropagation();
    items[next].focus();
  }, true);
}

const gear = (t: EventTarget | null) => (t as Element | null)?.closest?.<HTMLElement>(TRIGGER) ?? null;
document.addEventListener("click", (e) => { const b = gear(e.target); if (b) void onOpen(b); }, true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " " && e.key !== "ArrowDown") return;
  const b = gear(e.target); if (b) void onOpen(b);
}, true);
