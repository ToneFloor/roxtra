// Keep Roblox's own links, routing and forms. The extension owns only the header and its lazy settings view.
import { h, injectStyle } from "../shared/dom";
import { icon, logoMark, type IconName } from "../shared/icons";
import { ACCOUNT_CSS, BAR_CSS } from "../shared/settingsUiCss";
import type { SettingsUi } from "../shared/settingsUi";

const LIST = "ul.menu-vertical[role=tablist]";
const SVG = "http://www.w3.org/2000/svg";
const ROBLOX_MARK = "M11.676 0 0 44.166 43.577 56l11.676-44.166zm20.409 35.827-12.177-3.308 3.264-12.342 12.182 3.308z";
const icons: Record<string, IconName> = {
  info: "avatar", security: "shield", privacy: "lock", notifications: "bell",
  billing: "spending", robux: "items", subscriptions: "plus",
  "parental-controls": "friends", "app-permissions": "layout", "browser-preferences": "palette",
};
const sections: Record<string, string> = {
  billing: "Billing", robux: "Billing", subscriptions: "Billing",
  "parental-controls": "Preferences", "app-permissions": "Preferences", "browser-preferences": "Preferences",
};

export function mount(list: HTMLElement, start: boolean) {
  injectStyle("roxtra-account-css", ACCOUNT_CSS);
  let layout = list.parentElement!;
  const host = h("div", { id: "roxtra-panel" });
  const shadow = host.attachShadow({ mode: "open" });
  // Roblox's own logo mark, the exact path of the site's .icon-logo-r (tilted square with the square hole), in the text colour.
  const rbMark = () => {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "rb");
    svg.setAttribute("viewBox", "0 0 56 56");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("d", ROBLOX_MARK);
    svg.append(path);
    return svg;
  };
  const logo = logoMark(19);
  logo.setAttribute("aria-hidden", "true");
  const roblox = h("button", { type: "button", id: "roblox" }, rbMark(), "Roblox");
  const roxtra = h("button", { type: "button", id: "roxtra" }, logo, "Roxtra");
  const label = "Search Roblox and Roxtra";
  const q = h("input", { type: "search", id: "q", placeholder: label, "aria-label": label, autocomplete: "off", spellcheck: "false" });
  const browse = h("button", { type: "button", id: "browse", "aria-expanded": "false" }, "Browse", icon("chevron-down", 15));
  const body = h("div", { id: "view", hidden: true });
  const frame = h("div", { class: "settings" },
    h("div", { id: "bar" },
      h("h1", null, rbMark(), "Settings"),
      h("div", { role: "group", "aria-label": "Settings for" }, roblox, roxtra),
      h("label", { role: "search" }, icon("search", 17), q), browse), body);
  shadow.append(h("style", null, BAR_CSS), frame);
  // Guard the header and all future panel contents, including the first load and retries.
  for (const type of ["click", "change", "input", "submit", "keydown", "dblclick", "auxclick"]) {
    frame.addEventListener(type, e => {
      if (e.isTrusted) return;
      if (type === "click" && e.target instanceof HTMLInputElement && e.target.type === "file") return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
  }
  let active = start, pending = false, failed = false, removed = false;
  let ui: SettingsUi | undefined;

  function menu(open: boolean) {
    browse.setAttribute("aria-expanded", String(open));
    layout.toggleAttribute("data-rx-browse", open && !!body.hidden);
    body.querySelector("#nav")?.classList.toggle("open", open && !body.hidden);
  }

  function render() {
    if (removed) return;
    const results = /[\p{L}\p{N}]/u.test(q.value);
    const hidden = !results && !active;
    if (body.hidden !== hidden) menu(false);
    body.hidden = hidden;
    browse.disabled = !body.hidden && !ui;
    layout.toggleAttribute("data-rx-view", !body.hidden);
    roblox.setAttribute("aria-pressed", String(!results && !active));
    roxtra.setAttribute("aria-pressed", String(!results && active));
    if (!body.hidden && !ui && !pending && !failed) void load();
  }

  function choose(on: boolean) {
    active = on;
    if (on) failed = false;
    q.value = "";
    menu(false);
    render();
    ui?.refresh();
    window.scrollTo(0, 0);
  }

  async function load() {
    pending = true;
    body.replaceChildren(h("p", { role: "status" }, "Loading Roxtra settings…"));
    try {
      const mod = await import(chrome.runtime.getURL("content/settings-ui.js")) as typeof import("./settingsPanel");
      if (removed) return;
      ui = await mod.mountPanel(frame, body, {
        list: () => layout.querySelector<HTMLElement>(LIST),
        select() { active = true; },
        render,
        open(link) {
          choose(false);
          link.click();
          if (link.offsetWidth) link.focus({ preventScroll: true });
          else browse.focus({ preventScroll: true });
        },
      });
      if (removed) ui.destroy();
      else render();
    } catch {
      failed = true;
      body.replaceChildren(h("p", { role: "alert" }, "Could not load Roxtra settings."),
        h("button", { type: "button", onclick: (e: Event) => {
          if (e.isTrusted) { failed = false; render(); }
        } }, "Try again"));
    } finally { pending = false; }
  }

  function decorate(tabs: HTMLElement) {
    let prev = "";
    for (const a of tabs.querySelectorAll<HTMLAnchorElement>("a.menu-option-content")) {
      const li = a.parentElement!;
      const section = sections[li.id] ?? (prev || "Account");
      if (prev !== section) li.dataset.rxGroup = section;
      else delete li.dataset.rxGroup;
      prev = section;
      if (!a.querySelector(".rx-section-icon")) a.prepend(icon(icons[li.id] ?? "sliders", 19, { cls: "rx-section-icon" }));
    }
    if (host.parentElement !== layout) layout.prepend(host);
  }
  const observer = new MutationObserver(watch);
  let menuList: HTMLElement | null;
  function watch(changes: MutationRecord[] = []) {
    if (!layout.isConnected) {
      // Keep the shadow tree and editor alive however long Roblox takes to rebuild its menu.
      const next = document.querySelector<HTMLElement>("#settings-container " + LIST);
      if (!next) {
        menuList = null;
        observer.disconnect();
        observer.observe(document.body, { childList: true, subtree: true });
        return;
      }
      detach();
      layout = next.parentElement!;
      menu(false);
      attach();
      return;
    }
    const tabs = layout.querySelector<HTMLElement>(LIST);
    if (tabs === menuList && host.parentElement === layout && !changes.some(c => tabs?.contains(c.target))) return;
    observer.disconnect();
    menuList = tabs;
    if (tabs) decorate(tabs);
    // React can replace the menu or its wrapper without changing the URL.
    for (let node: HTMLElement | null = layout; node; node = node.parentElement) {
      observer.observe(node, { childList: true });
    }
    if (tabs) observer.observe(tabs, { childList: true, subtree: true, characterData: true, attributeFilter: ["href"] });
    if (q.value) ui?.refresh();
  }
  const closeMenu = (e: Event) => { if ((e.target as Element)?.closest("a.menu-option-content")) menu(false); };
  browse.onclick = e => { if (e.isTrusted) menu(browse.getAttribute("aria-expanded") !== "true"); };
  roblox.onclick = e => { if (e.isTrusted) choose(false); };
  roxtra.onclick = e => { if (e.isTrusted) choose(true); };
  q.addEventListener("input", e => { if (e.isTrusted) { menu(false); render(); } });
  function escape(e: KeyboardEvent) {
    if (!e.isTrusted || e.key !== "Escape" || browse.getAttribute("aria-expanded") !== "true") return;
    menu(false);
    if (e.target instanceof Node && layout.contains(e.target)) browse.focus();
  }
  function detach() {
    observer.disconnect();
    layout.removeEventListener("click", closeMenu, true);
    for (const el of layout.querySelectorAll(".rx-section-icon")) el.remove();
    for (const el of layout.querySelectorAll("[data-rx-group]")) el.removeAttribute("data-rx-group");
    for (const key of ["rxAccount", "rxBrowse", "rxView"]) delete layout.dataset[key];
    menuList = null;
  }
  function attach() {
    layout.addEventListener("click", closeMenu, true);
    layout.dataset.rxAccount = "";
    watch();
    render();
  }
  attach();
  document.addEventListener("keydown", escape);
  return {
    choose,
    get visible() { return !body.hidden; },
    destroy() {
      removed = true;
      document.removeEventListener("keydown", escape);
      detach();
      ui?.destroy();
      host.remove();
    },
  };
}
