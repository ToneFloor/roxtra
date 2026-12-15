// "ROXTRA settings" item in the top-bar gear menu, right after Roblox's "Settings" item. The menu is a Radix popover that
// exists in the DOM only while open, so there is nothing to observe: two delegated listeners on the gear button (click,
// and the keys that open a button menu) start one short wait for the menu element (the shared waitFor, bounded), then the
// Settings item is cloned so classes, hover layer and focus styling match. Folded into the always-on coreidle bundle.
// Does nothing when the menu is not shaped like test/specs notes say (live-selectors.md "Gear menu").
import { waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";
import { OPEN_EVENT, TAB_URL, nextMenuIndex } from "../shared/accountTab";

const TRIGGER = "#navbar-settings button";
const MARK = "data-rx-gear";
let busy = false;

async function onOpen(btn: HTMLElement) {
  if (busy || btn.getAttribute("data-state") === "open") return; // an open menu: this click closes it
  const id = btn.getAttribute("aria-controls");
  if (!id) return;
  busy = true;
  try {
    const s = await loadSettings(); // read when the gear is used, never at page load
    if (s["settings.inRoblox"] !== true || s["settings.gearItem"] !== true) return;
    let dlg = await waitFor<HTMLElement>("#" + CSS.escape(id), 1500);
    if (!dlg) { const id2 = btn.getAttribute("aria-controls"); dlg = id2 && id2 !== id ? document.getElementById(id2) : null; }
    if (dlg) insert(dlg, btn);
  } finally { busy = false; }
}

function insert(dlg: HTMLElement, btn: HTMLElement) {
  const menu = dlg.querySelector<HTMLElement>("[role=menu]");
  if (!menu || menu.querySelector(`[${MARK}]`)) return;
  const settings = [...menu.querySelectorAll<HTMLAnchorElement>("a[role=menuitem]")].find((a) => {
    try { const u = new URL(a.href, location.href); return u.pathname.replace(/\/+$/, "") === "/my/account" && !u.hash; } catch { return false; }
  });
  if (!settings) return;
  const item = settings.cloneNode(true) as HTMLAnchorElement;
  const texts: Text[] = [];
  for (const w = document.createTreeWalker(item, NodeFilter.SHOW_TEXT); w.nextNode();) if (w.currentNode.nodeValue?.trim()) texts.push(w.currentNode as Text);
  if (!texts.length) return;
  texts[0].nodeValue = "ROXTRA settings";
  for (const t of texts.slice(1)) t.nodeValue = "";
  for (const a of ["id", "data-state", "data-highlighted", "aria-labelledby"]) item.removeAttribute(a);
  item.href = TAB_URL;
  item.setAttribute(MARK, "1");
  item.addEventListener("click", (e) => {
    // already on /my/account: open the tab in place (the page's script cancels the event); anywhere else the link loads the page
    if (location.pathname.replace(/\/+$/, "") === "/my/account" && !document.dispatchEvent(new CustomEvent(OPEN_EVENT, { cancelable: true }))) e.preventDefault();
    setTimeout(() => { if (btn.getAttribute("data-state") === "open") btn.click(); }, 0); // an in-place open leaves the menu open otherwise
  });
  settings.after(item);
  // Radix only knows the items it rendered, so arrow keys over a list that includes ours are handled here
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const cur = items.findIndex((x) => x === document.activeElement || x.contains(document.activeElement));
    if (e.key === " " && cur >= 0 && items[cur] === item) { e.preventDefault(); e.stopPropagation(); item.click(); return; }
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
