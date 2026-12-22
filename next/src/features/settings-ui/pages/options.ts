// ROXTRA's own settings page. The address says where you are: #topic, or ?q=words. Back and Forward work.
import { ownPage } from "../../../ui/own-page";
import { iSliders } from "../view/icons";
import { button, emptyState, h, mount, searchField } from "../view/kit";
import { themes } from "../../look/public";
import { logo } from "../logo";
import * as friends from "../friends";
import { askRoblox } from "../previews/ask";
import { settingsStore } from "../store";
import { mountApp, type App } from "../view/app";
import CSS from "../view/app-css";
import { loadSettings } from "../view/parts";

ownPage();
// view/app-css.ts has the sizes of Roblox's settings page, for the panel beside it. This page stands alone: the sizes of docs/rewrite/DESIGN.md.
const HEAD = `.rx{font-size:14px;line-height:20px}.grp{height:26px}.grp h2,.part h2,#site-results h2{font-size:20px;line-height:26px}#nav :is(h2,small),.more .small{font-size:12px;line-height:16px}
.wordmark{display:flex;align-items:center;gap:10px;margin:0 8px 20px;font-size:20px;line-height:26px;font-weight:700;color:var(--rx-text-strong)}
.find{position:relative;margin-bottom:16px}.find kbd{position:absolute;right:12px;top:10px;pointer-events:none}.find:has(input:is(:focus,:not(:placeholder-shown))) kbd{display:none}
.skip{position:absolute;left:12px;top:-60px;z-index:9;padding:10px 14px;border-radius:var(--rx-r2);background:var(--rx-primary);color:var(--rx-on-primary)}.skip:focus{top:10px}
#browse{display:none}
@container rx (max-width:850px){.top-line{display:flex;justify-content:space-between;align-items:start}.wordmark{margin:4px 0 12px}.find{margin-bottom:0}#browse{display:inline-flex}}`;
const host = h("div");
document.body.append(host);
const { box, signal } = mount(host, { css: CSS + HEAD });

const words = () => new URLSearchParams(location.search).get("q") ?? "", place = () => decode(location.hash.slice(1)) || "quick";
function decode(s: string): string { try { return decodeURIComponent(s); } catch { return ""; } }
let app: App | null = null;
const find = searchField({ label: "Search all settings", value: words(), onSearch: () => app?.search() });
find.input.id = "q";
const browse = button({ label: "Categories", icon: iSliders, size: "s", onPress: () => { app?.menu(browse.el.getAttribute("aria-expanded") !== "true"); } });
browse.el.id = "browse"; browse.el.setAttribute("aria-controls", "nav"); browse.el.setAttribute("aria-expanded", "false");
const rail = h("div", { class: "rail-top" }, h("div", { class: "top-line" }, h("div", { class: "wordmark" }, logo(32), "ROXTRA"), browse.el), h("div", { class: "find", role: "search" }, find.el, h("kbd", { "aria-hidden": "true" }, "/")));

async function start(): Promise<void> {
  try {
    const all = await loadSettings();
    app = await mountApp({
      box, signal, inRoblox: false, all, store: settingsStore(all.map((o) => o.id), () => {}), ask: askRoblox({ signal }), rail,
      friends, themes,
      search: { get: () => find.input.value, set: (value) => find.set({ value }), focus: () => find.input.focus() },
      start: place(),
      went(key) { if (location.hash !== `#${key}` || location.search) history.pushState(null, "", `${location.pathname}#${key}`); },
      menu: (open) => browse.el.setAttribute("aria-expanded", String(open)),
    });
    box.prepend(h("a", { class: "skip", href: "#root", onclick: (e: Event) => { e.preventDefault(); box.querySelector<HTMLElement>("#root")?.focus(); } }, "Skip to settings"));
  } catch {
    box.replaceChildren(emptyState({ title: "Settings could not be loaded", text: "Nothing was changed.", action: button({ label: "Try again", kind: "primary", onPress: () => { box.replaceChildren(); void start(); } }).el }));
  }
}
void start();

addEventListener("popstate", () => { if (!app) return; app.go(place(), true); find.set({ value: words() }); if (words()) app.search(); });
addEventListener("keydown", (e) => {
  const at = e.composedPath()[0];
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || (at instanceof HTMLElement && at.matches("input,textarea,select,[contenteditable]")) || document.querySelector("dialog[open]")) return;
  e.preventDefault(); find.input.focus(); find.input.select();
});
