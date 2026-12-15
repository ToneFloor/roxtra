// Top-bar "Accounts" button: opens Roxtra's own Accounts page (the account switcher lives there, never on roblox.com).
// Folded into the always-on coreidle bundle, so it must stay cheap: with the setting off (the default) it costs one
// settings read and nothing else. It holds no session data and never touches cookies: the click only sends
// "rx-acct-open", and the worker opens the extension page. Page scripts cannot trigger it (isTrusted check).
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings } from "../shared/settingsCore";

const ID = "rx-accounts-launcher";
const CSS = `#${ID} .rx-acct-btn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:8px;
background:none;cursor:pointer;color:var(--color-content-default,#494d5a)}
#${ID} .rx-acct-btn:hover{background:var(--color-state-hover,rgba(128,128,128,.16))}
#${ID} .rx-acct-btn:focus-visible{outline:2px solid var(--color-content-default,#494d5a);outline-offset:-2px}
#${ID} svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}`;

function icon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
  const add = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); };
  add("circle", { cx: "9", cy: "8", r: "3.2" }); add("path", { d: "M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6" });
  add("circle", { cx: "17.2", cy: "9.2", r: "2.3" }); add("path", { d: "M16.2 14.3c2.7.3 4.8 2.3 4.8 4.7" });
  return svg;
}

async function init() {
  const s = await loadSettings();
  if (s["accounts.enabled"] !== true || s["accounts.button"] !== true) return;
  if (!document.querySelector('meta[name="user-data"]')) return; // logged out: no gear in the top bar
  const gear = await waitFor<HTMLElement>("#navbar-settings", 8000); // shared observer, bounded, disconnects when done
  if (!gear || document.getElementById(ID)) return;
  injectStyle("rx-accounts-launcher-style", CSS);
  const btn = h("button", {
    type: "button", class: "rx-acct-btn", title: "Roxtra accounts", "aria-label": "Roxtra accounts",
    onclick: (e: Event) => { if (e.isTrusted) void chrome.runtime.sendMessage({ type: "rx-acct-open" }); },
  }, icon());
  gear.before(h("li", { id: ID, class: gear.className }, btn));
}

void init();
