// This module is loaded only on opening Roxtra or searching from Roblox.
import template from "../options/options.html";
import styles from "../options/options.css";
import { mountOptions } from "../options/options";
import { h } from "../shared/dom";
import { icon } from "../shared/icons";
import { matches, norm } from "../shared/optionsearch";
import { PANEL_CSS } from "../shared/settingsUiCss";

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
  body.replaceChildren(h("style", null, styles), h("style", null, PANEL_CSS),
    shell, doc.getElementById("imp")!, doc.getElementById("toast")!);

  const ui = await mountOptions(frame, {
    select: site.select,
    search(query) {
      site.render();
      results.hidden = !query;
      if (!query) return;
      const links = site.list()?.querySelectorAll<HTMLAnchorElement>("a.menu-option-content") ?? [];
      const items = [...links].filter(a => /^#!\/[\w-]+$/.test(a.getAttribute("href") ?? "")
        && matches(" " + norm(a.textContent ?? ""), query));
      results.replaceChildren(...(items.length ? [h("h2", null, "Roblox")] : []),
        ...items.map(a => h("button", { type: "button", onclick: () => site.open(a) }, a.textContent, icon("chevron-right", 16))),
        h("h2", null, "Roxtra"));
    },
  });
  const full = h("button", { type: "button", id: "full-options", onclick: (e: Event) => {
    if (e.isTrusted) void chrome.runtime.sendMessage({ type: "rx-open-page", page: "options" }).catch(() => {});
  } }, "Full Roxtra settings", icon("external", 14));
  body.querySelector("#nav")!.append(full, h("p", null, "Account actions and custom CSS are only in full Roxtra settings."));
  return ui;
}
