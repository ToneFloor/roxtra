// The ROXTRA side of Roblox's own settings page: a header above Roblox's menu with a switch and one search for both. The panel itself loads
// when it is opened. Roblox's links, routes and forms stay as they are: its view is hidden, never removed, so half-typed text survives.
import { h, type Feature, type Start } from "../../core";
import { iBell, iChart, iDown, iLayers, iLock, iPalette, iPeople, iPerson, iSearch, iShield, iStar } from "../../ui/icons";
import { onGear } from "../accounts/public";
import { isTabHash, wantsTab, withoutTab } from "./account-url";
import { iBox, iSliders } from "./view/icons";
import { logo } from "./logo";
import ACCOUNT from "./panel/account-css";
import CSS from "./panel/header-css";
import type { App } from "./view/app";

const LIST = "#settings-container ul.menu-vertical[role=tablist]", LINK = "a.menu-option-content";
export const feature: Feature = { on: "settings.inRoblox", pages: ["account"], when: { appears: LIST } };

const NS = "http://www.w3.org/2000/svg";
function svg(d: string, size: number, cls: string | null = null, box = "0 0 24 24"): SVGSVGElement {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: box, width: size, height: size, "aria-hidden": "true", class: cls })) if (v !== null) s.setAttribute(k, String(v));
  p.setAttribute("d", d); p.setAttribute("fill-rule", "evenodd"); s.append(p);
  return s;
}
// Roblox's own mark, the exact path of the site's .icon-logo-r
const mark = () => svg("M11.676 0 0 44.166 43.577 56l11.676-44.166zm20.409 35.827-12.177-3.308 3.264-12.342 12.182 3.308z", 18, "rb", "0 0 56 56");
const ICONS: Readonly<Record<string, string>> = { info: iPerson, security: iShield, privacy: iLock, notifications: iBell, billing: iChart, robux: iBox, subscriptions: iStar, "parental-controls": iPeople, "app-permissions": iLayers, "browser-preferences": iPalette };
const GROUPS: Readonly<Record<string, string>> = { billing: "Billing", robux: "Billing", subscriptions: "Billing", "parental-controls": "Preferences", "app-permissions": "Preferences", "browser-preferences": "Preferences" };

export const start: Start = (ctx) => {
  const host = h("div", { id: "roxtra-panel" }), shadow = host.attachShadow({ mode: "open" }), label = "Search Roblox and Roxtra";
  const button = (id: string, press: () => void, ...inside: (Node | string)[]) => h("button", { type: "button", id, onclick: (e: MouseEvent) => { if (e.isTrusted) press(); } }, ...inside);
  const roblox = button("roblox", () => choose(false), mark(), "Roblox"), roxtra = button("roxtra", () => choose(true), logo(20), "Roxtra");
  const q = h("input", { type: "search", id: "q", placeholder: label, "aria-label": label, autocomplete: "off", spellcheck: "false" });
  const browse = button("browse", () => menu(browse.ariaExpanded !== "true"), "Browse", svg(iDown, 16));
  browse.ariaExpanded = "false";
  const view = h("div", { id: "view", hidden: true });
  const frame = h("div", null, h("div", { id: "bar" }, h("h1", null, mark(), "Settings"), h("div", { role: "group", "aria-label": "Settings for" }, h("i", { id: "pill" }), roblox, roxtra), h("label", { role: "search" }, svg(iSearch, 18), q), browse), view);
  shadow.append(h("style", null, CSS), frame);
  // Page scripts are hostile: nothing they make up gets past here, in the header or in the panel. (The panel opens its file picker itself.)
  for (const type of ["click", "change", "input", "submit", "keydown", "dblclick", "auxclick"]) ctx.on(frame, type, (e) => {
    if (e.isTrusted || (type === "click" && e.composedPath()[0] instanceof HTMLInputElement && (e.composedPath()[0] as HTMLInputElement).type === "file")) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, { capture: true });

  let active = wantsTab(location.search) || isTabHash(location.hash), app: App | null = null, state: "" | "loading" | "failed" = "";
  if (wantsTab(location.search)) history.replaceState(history.state, "", location.pathname + withoutTab(location.search) + location.hash);
  const list = () => document.querySelector<HTMLElement>(LIST), layout = () => list()?.parentElement ?? null;

  /** The list of sections, behind a button on narrow screens: Roblox's, or the panel's topics. */
  function menu(open: boolean): void {
    if (!view.hidden) app?.menu(open);
    browse.ariaExpanded = String(open);
    layout()?.toggleAttribute("data-rx-browse", open && !!view.hidden);
  }
  function render(): void {
    const results = /[\p{L}\p{N}]/u.test(q.value), hide = !results && !active;
    if (view.hidden !== hide) menu(false);
    view.hidden = hide;
    browse.disabled = !hide && !app;
    layout()?.toggleAttribute("data-rx-view", !hide);
    roblox.ariaPressed = String(!results && !active);
    roxtra.ariaPressed = String(!results && active);
    if (!hide && !app && !state) void load();
  }
  function choose(on: boolean): void {
    active = on; q.value = "";
    if (on && state === "failed") state = "";
    menu(false); render(); app?.search();
    scrollTo(0, 0);
  }
  const ready = () => import("./panel/panel"); // the core keeps it, and fetches again after a failure
  async function load(): Promise<void> {
    state = "loading";
    view.replaceChildren(h("p", { class: "msg", role: "status" }, "Loading Roxtra settings…"));
    try {
      app = await (await ready()).mountPanel(view, {
        signal: ctx.signal,
        search: { get: () => q.value, set: (v) => { q.value = v; }, focus: () => q.focus() },
        menu: () => { let group = ""; return [...list()?.querySelectorAll<HTMLAnchorElement>(LINK) ?? []].map((link) => ({ link, group: group = link.parentElement?.dataset["rxGroup"] ?? group })); },
        open(link) { if (!list()?.contains(link)) return; choose(false); link.click(); (link.offsetWidth ? link : browse).focus({ preventScroll: true }); },
        chosen() { active = true; render(); },
        topics: (open) => { browse.ariaExpanded = String(open); },
      });
      state = "";
      if (!ctx.signal.aborted) render();
    } catch {
      if (ctx.signal.aborted) return;
      state = "failed";
      view.replaceChildren(h("p", { class: "msg", role: "alert" }, "Could not load Roxtra settings.", button("again", () => { state = ""; render(); }, "Try again")));
    }
  }

  // Roblox changed its menu under a search: look again there, without a jump to the top
  let late = () => {};
  const refresh = () => { late(); late = ctx.after(60, () => { if (q.value) app?.redraw(); }); };

  ctx.style(ACCOUNT);
  // React may replace the menu, or everything around it: the header moves along with its state, and the new menu gets its groups and icons.
  ctx.each<HTMLElement>(LIST, (tabs) => {
    const box = tabs.parentElement!;
    box.dataset["rxAccount"] = "";
    render();
    return () => { for (const k of ["rxAccount", "rxBrowse", "rxView"]) delete box.dataset[k]; for (const el of box.querySelectorAll<HTMLElement>("[data-rx-group]")) delete el.dataset["rxGroup"]; };
  });
  ctx.each<HTMLAnchorElement>(`${LIST} ${LINK}`, (a) => {
    const icon = svg(ICONS[a.parentElement?.id ?? ""] ?? iSliders, 20, "rx-section-icon");
    a.prepend(icon);
    let group = "";
    for (const li of a.closest(LIST)?.children ?? []) if (li instanceof HTMLElement && li.querySelector(LINK)) {
      const g = GROUPS[li.id] ?? (group || "Account");
      if (g !== group) li.dataset["rxGroup"] = g; else delete li.dataset["rxGroup"];
      group = g;
    }
    refresh();
    return () => { icon.remove(); refresh(); };
  });
  ctx.place(host, { at: layout, where: "first" });

  let wait = () => {};
  const find = () => { render(); app?.search(); };
  ctx.on(q, "input", () => { menu(false); wait(); if (q.value) wait = ctx.after(120, find); else find(); });
  for (const type of ["pointerenter", "focus"]) ctx.on(roxtra, type, () => { void ready().catch(() => {}); }, { once: true });
  ctx.on(document, "click", (e) => { if (e.target instanceof Element && e.target.closest(`${LIST} ${LINK}`)) menu(false); }, { capture: true });
  ctx.on(document, "keydown", (e) => {
    if (!e.isTrusted || e.key !== "Escape") return;
    if (q.value && shadow.activeElement === q) { q.value = ""; wait(); find(); } // Firefox doesn't do it by itself
    if (browse.ariaExpanded !== "true") return;
    menu(false);
    if (e.target instanceof Node && layout()?.contains(e.target)) browse.focus();
  });
  ctx.url((u) => { if (isTabHash(u.hash)) choose(true); });
  // Back and Forward move between Roblox's own sections: show them. Roblox rewriting a hash it doesn't know is no reason to close.
  if (window.navigation) ctx.on(window.navigation, "currententrychange", (e) => { if ((e as NavigationCurrentEntryChangeEvent).navigationType === "traverse" && !isTabHash(location.hash) && !view.hidden) choose(false); });
  ctx.undo(onGear("settings", () => choose(true)));
};
