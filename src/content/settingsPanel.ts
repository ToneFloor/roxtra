// This module is loaded only on opening Roxtra or searching from Roblox.
import template from "../options/options.html";
import styles from "../options/options.css";
import { mountOptions } from "../options/options";
import { h } from "../shared/dom";
import { icon } from "../shared/icons";
import { matches, norm } from "../shared/optionsearch";
import { PANEL_CSS } from "../shared/settingsUiCss";

const keywords: Record<string, string> = {
  info: "username display name password email phone birthday language",
  security: "2 step two factor 2fa verification passkey sessions log out",
  privacy: "blocked users chat messages visibility join",
  billing: "credit card debit",
  subscriptions: "premium membership",
  "browser-preferences": "theme dark light",
};

type Site = {
  list(): HTMLElement | null;
  select(): void;
  render(): void;
  open(link: HTMLAnchorElement): void;
};

export async function mountPanel(frame: HTMLElement, body: HTMLElement, site: Site) {
  // Only our bundled, static markup. Never run an extension page script on the site.
  const doc = new DOMParser().parseFromString(template, "text/html");
  const shell = doc.getElementById("shell")!;
  shell.querySelector(".rail-top")!.remove();
  doc.querySelector("#manage h2")!.remove();
  doc.querySelector("#manage .tools")!.remove();
  for (const [name, description] of Object.entries({
    recommended: "Use the recommended choices for settings available here.",
    minimal: "Keep outfit previews, Power Search, ad hiding and faster pages.",
  })) {
    const preset = doc.getElementById("preset-" + name)!;
    preset.closest(".action")!.querySelector("p")!.textContent = description + " Account actions stay unchanged.";
  }
  doc.querySelector("#reset")!.previousElementSibling!.textContent = "Restore defaults for settings shown here";
  doc.querySelector("#reset")!.textContent = "Reset settings";
  const results = h("section", { id: "site-results", "aria-label": "Roblox settings", hidden: true });
  doc.querySelector("#tabs")!.before(results);
  const css = styles.replace("settings-assets/Inter.woff2", chrome.runtime.getURL("options/settings-assets/Inter.woff2"));
  body.replaceChildren(h("style", null, css), h("style", null, PANEL_CSS),
    shell, doc.getElementById("imp")!, doc.getElementById("toast")!);

  const ui = await mountOptions(frame, {
    select: site.select,
    search(query, roxtraCount) {
      site.render();
      if (!query) { results.hidden = true; return 0; }
      const focused = results.querySelector<HTMLButtonElement>("button:focus")?.dataset.route;
      const links = site.list()?.querySelectorAll<HTMLAnchorElement>("a.menu-option-content") ?? [];
      const items = [];
      let group = "";
      for (const a of links) {
        group = a.parentElement?.dataset.rxGroup ?? group;
        const href = a.getAttribute("href") ?? "";
        if (!/^#!\/[\w-]+$/.test(href)) continue;
        const route = href.slice(3);
        if (!matches(" " + norm([a.textContent, group, route, keywords[route]].join(" ")), query)) continue;
        items.push(h("button", { type: "button", "data-route": href, onclick: (e: Event) => {
          if (e.isTrusted && site.list()?.contains(a) && a.getAttribute("href") === href) site.open(a);
        } }, a.textContent, icon("chevron-right", 16)));
      }
      results.hidden = !items.length;
      results.replaceChildren();
      if (items.length) {
        results.append(h("h2", null, "Roblox"), ...items);
        if (roxtraCount) results.append(h("h2", null, "Roxtra"));
      }
      if (focused) (items.find(item => item.dataset.route === focused) ?? frame.querySelector<HTMLInputElement>("#q"))?.focus({ preventScroll: true });
      return items.length;
    },
  });
  const full = h("button", { type: "button", id: "full-options", onclick: (e: Event) => {
    if (e.isTrusted) void chrome.runtime.sendMessage({ type: "rx-open-page", page: "options" }).catch(() => {});
  } }, "Full Roxtra settings", icon("external", 14));
  body.querySelector("#nav")!.append(full, h("p", null, "Account actions and custom CSS are only in full Roxtra settings."));
  return ui;
}
