import { h } from "../shared/dom";
import { icon, type IconName } from "../shared/icons";
import { presetPatch } from "../shared/presets";
import { mountSettingsUi, type SettingsPage } from "../shared/settingsUi";
import { quick, sectionOf, sections, topics } from "./topics";
import { actions, choiceNames, copy } from "./labels";
import { examples } from "./examples";

type Site = { select(): void; search(query: string, roxtraCount: number): number };

const page = (container: HTMLElement, site?: Site): SettingsPage => (rows, refresh, signal) => {
  const root = container.querySelector<HTMLElement>("#root")!;
  const nav = container.querySelector<HTMLElement>("#nav")!;
  const tabs = container.querySelector<HTMLElement>("#tabs")!;
  const browse = container.querySelector<HTMLButtonElement>("#browse")!;
  const search = container.querySelector<HTMLInputElement>("#q")!;
  const title = root.querySelector("h1")!;
  const manage = container.querySelector<HTMLElement>("#manage")!;
  const count = h("span", { class: "ct" });
  const packs = container.querySelector<HTMLElement>("#rx-themepacks")!;
  const themePacks = h("details", { id: "theme-packs" }, h("summary", null, "Theme packs and creator"));
  // Keep the interactive theme editor above both the settings list and its example column.
  tabs.after(themePacks);
  themePacks.append(packs);
  manage.append(container.querySelector<HTMLElement>("#about")!);
  container.querySelector<HTMLElement>("#saved")!.prepend(icon("check", 17));
  if (!site) browse.append(icon("chevron-down", 16));

  const offered = [...rows.values()].map(row => row.o);
  const groupsHere = new Set(offered.map(o => o.group));
  const sectionsHere = new Set(offered.map(sectionOf));
  const expanded = new Set<string>();
  const children = new Map<string, string[]>();
  const disclosures = new Map<string, HTMLButtonElement>();
  for (const { o } of rows.values()) {
    if (o.parent) {
      if (!children.has(o.parent)) children.set(o.parent, []);
      children.get(o.parent)!.push(o.id);
    }
  }

  // Order the actual controls, including keyboard focus. No second copy of a switch.
  for (const id of [...quick].reverse()) root.insertBefore(rows.get(id)!.group.section, root.querySelector(":scope > .grp"));
  const preview = examples(root, rows, signal);

  const routes = new Map<string, { tab: string; category: HTMLButtonElement; tabButton: HTMLButtonElement }>();
  const quickButton = link("quick", "sliders", "Quick settings");
  const changedButton = link("changed", "history", "Your changes");
  changedButton.append(count);
  nav.append(h("h2", null, "All categories"));
  for (const { title: heading, hint, icon: name, groups } of topics) {
    const available = groups.filter(group => groupsHere.has(group));
    if (!available.length) continue;
    const category = link("g-" + available[0], name, heading, site ? undefined : hint);
    for (const group of available) {
      for (const [i, tab] of (sections[group] ?? [group]).entries()) {
        if (!sectionsHere.has(tab)) continue;
        const key = "g-" + group.replaceAll(" ", "-") + (i ? "-" + i : "");
        const tabButton = h("button", { type: "button", onclick: () => go(key) }, tab);
        routes.set(key, { tab, category, tabButton });
      }
    }
  }
  const manageButton = link("manage-settings", "layout", "Manage settings");
  manageButton.append(icon("chevron-right", 16));

  function link(key: string, name: IconName, label: string, hint?: string) {
    const button = h("button", { type: "button", id: "nav-" + key, onclick: () => go(key) },
      icon(name, 19), h("span", null, label, hint ? h("small", null, hint) : null));
    button.dataset.title = label;
    nav.append(button);
    return button;
  }

  function menu(open: boolean) {
    browse.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
  }
  if (!site) browse.addEventListener("click", () => menu(!nav.classList.contains("open")), { signal });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && nav.classList.contains("open")) { menu(false); browse.focus(); }
  }, { signal });
  search.addEventListener("input", () => {
    menu(false);
    window.scrollTo(0, 0);
  }, { signal });

  let current = site ? "quick" : location.hash.slice(1) || "quick";
  function go(key: string) {
    const hash = "#" + key;
    if (site) site.select();
    else if (location.hash !== hash || location.search) history.pushState(null, "", location.pathname + hash);
    navigate(key, "");
  }
  function navigate(key: string, query: string) {
    current = key;
    const mobile = nav.classList.contains("open");
    menu(false);
    search.value = query;
    refresh();
    if (mobile) root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  if (!site) window.addEventListener("popstate", () => navigate(location.hash.slice(1) || "quick", query()), { signal });
  if (!site) container.querySelector(".skip")!.addEventListener("click", event => {
    event.preventDefault();
    menu(false);
    root.focus();
  }, { signal });

  // Quick settings starts compact. Topic pages show every related control, including disabled ones.
  function disclosure(id: string, n: number) {
    const { lbl, el, o } = rows.get(id)!;
    const open = expanded.has(current + "/" + id);
    let button = disclosures.get(id);
    if (!button) {
      button = h("button", { type: "button", class: "disclosure", onclick: () => {
        const k = current + "/" + id;
        if (!expanded.delete(k)) expanded.add(k);
        refresh();
      } });
      disclosures.set(id, button);
    }
    if (!button.isConnected) {
      lbl.replaceWith(button);
      button.append(lbl, icon("chevron-down", 17));
    }
    button.title = `${open ? "Hide" : "Show"} ${n} more option${n === 1 ? "" : "s"}`;
    button.setAttribute("aria-label", o.label + ". " + button.title);
    button.setAttribute("aria-expanded", String(open));
    el.classList.toggle("expanded", open);
    return open;
  }

  const presets = (["recommended", "minimal"] as const).map(name => {
    const button = container.querySelector<HTMLButtonElement>("#preset-" + name)!;
    const list = h("ul");
    const details = h("details", { class: "preset-list" }, h("summary", null, "Review changes"), list);
    button.previousElementSibling!.append(details);
    return { name, button, details, list };
  });

  let changed = false;
  const power = rows.get("search.enabled")!;
  const shortcut = rows.get("search.shortcut")!;
  function updateShortcut() {
    const keys = shortcut.ctl.value;
    if (shortcut.ctl.disabled || keys === "off") { power.short.textContent = copy[power.o.id][1]; return; }
    const [mod, key] = keys.split("+");
    const mac = navigator.platform.startsWith("Mac");
    power.short.replaceChildren("Press ", h("kbd", null, mod === "alt" ? "Alt" : mac ? "Cmd" : "Ctrl"),
      " + ", h("kbd", null, key.toUpperCase()), " to find games, players, items and groups.");
  }

  return {
    changed: () => changed,
    home: () => go("quick"),
    sync(cur, total) {
      preview.sync(cur);
      count.textContent = String(total);
      if (root.classList.contains("quick")) updateShortcut();
      for (const { name, button, details, list } of presets) {
        const patch = presetPatch(offered, name, cur);
        const ids = Object.keys(patch), n = ids.length;
        details.hidden = !n;
        if (!n) details.open = false;
        const render = () => list.replaceChildren(...ids.map(id => h("li", null,
          h("b", null, patch[id] ? "On" : "Off"), rows.get(id)!.o.label)));
        details.ontoggle = () => { if (details.open) render(); };
        if (details.open) render();
        button.disabled = !n;
        button.textContent = n ? `Change ${n} setting${n === 1 ? "" : "s"}` : "Already applied";
        button.setAttribute("aria-label", name + " preset. " + button.textContent);
      }
    },
    scope(searching) {
      const route = routes.get(current);
      changed = !searching && current === "changed";
      const managing = !searching && (current === "manage-settings" || current === "about");
      const home = !searching && !route && !changed && !managing;
      const selected = changed ? changedButton : managing ? manageButton : route?.category ?? quickButton;
      title.textContent = searching ? "Search results" : selected.dataset.title!;
      root.classList.toggle("quick", home);
      root.classList.toggle("results", searching || changed);
      root.classList.toggle("changes", changed);
      root.classList.toggle("managing", managing);
      manage.hidden = !managing;
      themePacks.hidden = searching || route?.tab !== "Appearance";
      nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
      if (!searching) selected.setAttribute("aria-current", "page");
      tabs.hidden = !route || searching;
      if (route && !searching) {
        if (!route.tabButton.isConnected) {
          tabs.replaceChildren(...[...routes.values()].filter(r => r.category === selected).map(r => r.tabButton));
        }
        tabs.querySelector("[aria-current]")?.removeAttribute("aria-current");
        route.tabButton.setAttribute("aria-current", "page");
      }

      // Highlighting restores plain descriptions after clearing a search. Add the live keycaps afterwards.
      if (home) queueMicrotask(updateShortcut);
      else power.short.textContent = copy[power.o.id][1];
      if (home) {
        const visible = new Set<string>(quick);
        for (const id of quick) {
          const descendants = new Set(children.get(id));
          for (const kid of descendants) for (const child of children.get(kid) ?? []) descendants.add(child);
          if (descendants.size && disclosure(id, descendants.size)) {
            for (const kid of descendants) visible.add(kid);
          }
        }
        return visible;
      }
      for (const [id, button] of disclosures) {
        if (!button.isConnected) continue;
        const row = rows.get(id)!;
        button.replaceWith(row.lbl);
        button.replaceChildren();
        row.el.classList.remove("expanded");
      }
      if (searching || changed) return null;
      const visible = new Set<string>();
      if (route) for (const { o } of rows.values()) if (sectionOf(o) === route.tab) visible.add(o.id);
      return visible;
    },
    search: site?.search,
    filtered: preview.filtered,
  };
};

const query = () => new URLSearchParams(location.search).get("q") ?? "";
export function mountOptions(container: HTMLElement, site?: Site) {
  return mountSettingsUi(container, { embedded: !!site, page: page(container, site), copy, actions, choiceNames, q: site ? undefined : query() });
}
