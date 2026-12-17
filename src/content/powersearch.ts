// Power Search: a keyboard-first search window for Roblox (Ctrl+K or the top-bar button).
// This always-on content script is only the hook: one keydown listener and one small button. The search window
// (styles, dialog, storage reads, requests; content/powersearchUi.ts) is an ES module in web_accessible_resources,
// pulled in with import() on the first open, the same technique as shared/view3dLoader.ts (see its notes on why not
// code splitting or chrome.scripting). The import path is a fixed extension URL: nothing from the page reaches it.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { matchesCombo } from "../shared/powersearch";
import { cfgOf, shortcutLabel, type Cfg } from "../shared/powersearchCfg";
import { gateLazy } from "./lazyfeatures";

type Ui = { openSearch(c: Cfg): void; setCfg(c: Cfg): void };

let cfg: Cfg = cfgOf({});
let ui: Promise<Ui> | null = null;
function loadUi(): Promise<Ui> {
  ui ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/powersearch-ui.js")) as Promise<Ui>).catch((e) => {
    ui = null; // allow a retry (e.g. the extension was reloaded)
    throw e;
  });
  return ui;
}
const open = () => { void loadUi().then((m) => m.openSearch(cfg)).catch(() => {}); };

const BTN_CSS = `
.rx-ps-btn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0 4px;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;cursor:pointer;vertical-align:middle;float:left}
.rx-ps-btn{transition:background-color var(--rx-dur-1) var(--rx-ease)}
.rx-ps-btn:hover{background:var(--rx-hover)}
.rx-ps-btn:focus-visible{outline:2px solid var(--rx-brand);outline-offset:1px}
.rx-ps-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}`;

const NS = "http://www.w3.org/2000/svg";
function magnifier(): SVGElement {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "11"); c.setAttribute("cy", "11"); c.setAttribute("r", "7");
  const l = document.createElementNS(NS, "path"); l.setAttribute("d", "M20 20l-4-4");
  s.append(c, l);
  return s;
}

function onGlobalKey(e: KeyboardEvent) {
  if (!cfg.on || !matchesCombo(e, cfg.combo)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  open();
}

function mountButton(tries = 0) {
  if (!cfg.on || !cfg.button) { document.getElementById("rx-ps-btn")?.remove(); return; }
  const keys = shortcutLabel(cfg.shortcut);
  const title = keys ? "Power Search (" + keys + ")" : "Power Search";
  const existing = document.getElementById("rx-ps-btn");
  if (existing) { existing.title = title; return; }
  const host = document.querySelector("#right-navigation-header");
  if (!host) { if (tries < 3) setTimeout(() => mountButton(tries + 1), 900 * (tries + 1)); return; }
  injectStyle("rx-ps-btn-css", BTN_CSS);
  const b = h("button", { id: "rx-ps-btn", class: "rx-ps-btn", type: "button", title, "aria-label": "Power Search", onclick: open }, magnifier());
  const search = host.querySelector(":scope > .navbar-search");
  if (search) search.after(b); else host.prepend(b); // right of Roblox's own search box
}

window.addEventListener("keydown", onGlobalKey, true); // the only always-on cost besides the button; ignores everything but the chosen combo
loadSettings().then((s) => {
  cfg = cfgOf(s);
  mountButton();
  gateLazy(s); // robuxconv + outfit rotator: loaded only when their setting is on (shares this read and this listener)
  watchSettings((n) => { cfg = cfgOf(n); mountButton(); gateLazy(n); void ui?.then((m) => m.setCfg(cfg)).catch(() => {}); });
});
