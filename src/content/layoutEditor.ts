// Layout editor panel (drag-free: up/down buttons, show/hide checkboxes, add link). An ES module (content/layout-ui.js)
// that the always-on layout part (content/layout.ts, in core) pulls in with import() on the first "Layout" click.
// It never applies anything itself: it saves, and the core part re-applies from chrome.storage.onChanged.
import { SETTINGS_KEY, saveSiteSettings, siteSaveError, type Settings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { dock } from "../shared/dock";
import { icon } from "../shared/icons";
import {
  LAYOUT_KEY, addLink, cssStr, emptyList, exportLayout, fromEntries, importLayout, mergeLive, moveItem, normalizeLayout,
  removeLink, toggleHidden, type Entry, type LayoutCfg, type ListCfg, type Region,
} from "../shared/layout";
import { homeEntries, homeFrom, homePlan, liveLabeled, sectionWrap, toSaved, type HomeSection } from "../shared/homeLayout";
import { panelCss, sortableRows } from "../shared/layoutPanel";
import type { EditorHost, Editor } from "./layout";

const PANEL_CSS = panelCss("#rx-lay");

export function createEditor(host: EditorHost): Editor {
  injectStyle("roxtra-layout-panel", PANEL_CSS);
  let panel: HTMLElement | null = null;
  let tab: Region | "retro" | "share" = "sidebar";

  // A Home reset must finish before a later move, even in another Roblox tab.
  type Change = (current: LayoutCfg, settings: Settings) => Partial<LayoutCfg> | null;
  const saveLayout = (patch: Partial<LayoutCfg> | Change, homeOrder?: boolean) => navigator.locks.request(LAYOUT_KEY, async () => {
    if (homeOrder !== undefined) await saveSiteSettings({ "home.order": homeOrder });
    const data = await chrome.storage.local.get(typeof patch === "function" ? [LAYOUT_KEY, SETTINGS_KEY] : LAYOUT_KEY);
    const current = normalizeLayout(data[LAYOUT_KEY]);
    const next = typeof patch === "function" ? patch(current, (data[SETTINGS_KEY] ?? {}) as Settings) : patch;
    if (!next) return false;
    await chrome.storage.local.set({ [LAYOUT_KEY]: normalizeLayout({ ...current, ...next }) });
    return true;
  }).catch(() => { siteSaveError(); return false; });

  // ── Home: real sections (shared/homeLayout.ts keys), applied by the Home bundle from roxtra.layout `home` ──
  function renderHome(): HTMLElement {
    const box = h("div", { class: "rx-hl" });
    const wrap = document.querySelector<HTMLElement>("[data-rx-ho]") ?? sectionWrap(document.querySelector(".game-home-page-container .friend-carousel-container"));
    const live: HomeSection[] = wrap ? liveLabeled(wrap) : [];
    const reset = (order: boolean) => saveLayout({ home: emptyList() }, order);
    const resetBar = h("div", { class: "rx-bar" },
      h("button", { class: "rx-sm", type: "button", onclick: () => reset(false) }, "Reset to Roblox's order"),
      h("button", { class: "rx-sm", type: "button", title: "Friends, Continue and Favorites first, the rest in Roblox's order", onclick: () => reset(true) }, "ROXTRA default"));
    if (!live.length) {
      box.append(h("p", { class: "rx-note" }, "Open the Home page to arrange its sections. Your saved Home layout is kept."), resetBar);
      return box;
    }
    const rows = (cfg: LayoutCfg, s: Settings | null) =>
      homeEntries(homePlan(homeFrom(cfg), s?.["home.order"] !== false, s?.["home.hideEvent"] !== false), live);
    const entries = rows(host.cfg(), host.settings());
    const edit = (change: (list: ListCfg) => void) => saveLayout((cfg, settings) => {
      const home = toSaved(rows(cfg, settings));
      change(home);
      return { home };
    });
    box.append(h("p", { class: "rx-note" }, "Drag a row or use the arrows; untick to hide. Sections Roblox adds later appear below the ones you placed."));
    const rowsEl = sortableRows(entries, {
      move: (key, delta) => edit(home => { home.order = moveItem(home.order, key, delta); }),
      // A queued reset can change both positions before we get the lock.
      drop: (key, target) => edit(home => {
        const order = home.order.filter(id => id !== key);
        const index = target === undefined ? order.length : order.indexOf(target);
        if (index < 0 || order.length === home.order.length) return;
        order.splice(index, 0, key);
        home.order = order;
      }),
      show: async (key, show) => {
        if (key === "event") {
          return saveSiteSettings({ "home.hideEvent": !show }).then(() => true, () => { siteSaveError(); return false; });
        }
        return edit(home => {
          home.hidden = home.hidden.filter(k => k !== key);
          if (!show) home.hidden.push(key);
        });
      },
    });
    box.append(rowsEl);
    box.append(resetBar);
    return box;
  }

  function renderRegion(region: Exclude<Region, "home">): HTMLElement {
    const { live } = host.collect(region);
    const list = host.cfg()[region];
    const label = host.label(region);
    const box = h("div", null);
    if (!live.length) {
      box.append(h("p", { class: "rx-note" }, `No ${label.toLowerCase()} on this page (it may need you to be logged in). Your saved layout is kept.`));
      return box;
    }
    const entries: Entry[] = mergeLive(list, live);
    const edit = (change: (list: ListCfg) => ListCfg | null) => saveLayout(cfg => {
      const current = cfg[region];
      const next = change(fromEntries(mergeLive(current, live), current.links));
      return next && { [region]: next };
    });
    entries.forEach((e, i) => {
      const move = (d: number) => edit(list => ({ ...list, order: moveItem(list.order, e.key, d) }));
      box.append(h("div", { class: "rx-row" + (e.hidden ? " rx-off" : "") },
        h("label", { class: "rx-chk", title: "Show" },
          h("input", { type: "checkbox", checked: !e.hidden, "aria-label": `Show ${e.label}`,
            onchange: async (ev: Event) => {
              const input = ev.target as HTMLInputElement, hide = !input.checked;
              if (!await edit(list => toggleHidden(list, e.key, hide))) input.checked = !e.hidden;
            } })),
        h("span", { class: "rx-lbl", title: e.url ?? e.key }, e.label, e.url ? [" ", icon("external", 12)] : ""),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} up`, disabled: i === 0, onclick: () => move(-1) }, icon("chevron-up", 14)),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} down`, disabled: i === entries.length - 1, onclick: () => move(1) }, icon("chevron-down", 14)),
        e.url ? h("button", { class: "rx-sm", type: "button", "aria-label": `Remove ${e.label}`, onclick: () => edit(list => removeLink(list, e.key)) }, icon("close", 14)) : null,
      ));
    });
    {
      const name = h("input", { type: "text", placeholder: "Link name", maxlength: "40", "aria-label": "Link name" });
      const url = h("input", { type: "text", placeholder: "/trades or https://create.roblox.com/", "aria-label": "Link address" });
      const err = h("div", { class: "rx-err", role: "status" });
      const add = () => {
        const title = name.value, address = url.value;
        void edit(list => {
          const r = addLink(list, title, address);
          if (r.error) { err.textContent = r.error; return null; }
          return r.list;
        });
      };
      box.append(h("form", { onsubmit: (ev: Event) => { ev.preventDefault(); add(); } },
        h("p", { class: "rx-note" }, "Add your own link (roblox.com only):"), name, url, err,
        h("button", { class: "rx-sm", type: "submit" }, "Add link")));
    }
    box.append(h("div", { class: "rx-bar" },
      h("button", { class: "rx-sm", type: "button", onclick: () => saveLayout({ [region]: emptyList() }) }, `Reset ${label.toLowerCase()}`)));
    return box;
  }

  function renderRetro(): HTMLElement {
    const box = h("div", null, h("p", { class: "rx-note" }, "Each touch is independent; off leaves Roblox's look untouched. Square corners and the Verdana font are in Settings → Appearance."));
    const names: Record<string, string> = { header: "Classic blue top bar", flat: "Flat bordered buttons", compact: "Tighter spacing" };
    for (const k of host.retroKeys) {
      const label = k.replace("retro.", "");
      box.append(h("label", { class: "rx-chk" },
        h("input", { type: "checkbox", checked: host.settings()?.[k] === true, onchange: (ev: Event) => {
          const box = ev.target as HTMLInputElement;
          void saveSiteSettings({ [k]: box.checked }).catch(() => { box.checked = host.settings()?.[k] === true; siteSaveError(); });
        } }),
        names[label] ?? label));
    }
    return box;
  }

  function renderShare(): HTMLElement {
    const ta = h("textarea", { rows: "8", spellcheck: "false", "aria-label": "Layout JSON" });
    ta.value = exportLayout(host.cfg());
    const err = h("div", { class: "rx-err", role: "status" });
    return h("div", null,
      h("p", { class: "rx-note" }, "Copy this to back up or share your layout, or paste one and press Import."), ta, err,
      h("div", { class: "rx-bar" },
        h("button", { class: "rx-sm", type: "button", onclick: () => { ta.select(); navigator.clipboard?.writeText(ta.value).catch(() => {}); } }, "Copy"),
        h("button", { class: "rx-sm", type: "button", onclick: () => {
          const r = importLayout(ta.value);
          if (r.error || !r.cfg) { err.textContent = r.error ?? "Import failed."; return; }
          saveLayout(r.cfg);
        } }, "Import"),
        h("button", { class: "rx-sm", type: "button", onclick: () => { if (confirm("Reset the whole layout to Roblox's default?")) saveLayout(normalizeLayout(null)); } }, "Reset all")));
  }

  function render(): void {
    if (!panel?.isConnected) { panel = null; return; } // the button (and its panel) went away with the setting
    const tabs: [typeof tab, string][] = [["sidebar", "Sidebar"], ["topbar", "Top bar"], ["home", "Home"], ["retro", "Retro"], ["share", "Share"]];
    const body = tab === "retro" ? renderRetro() : tab === "share" ? renderShare() : tab === "home" ? renderHome() : renderRegion(tab);
    const focused = document.activeElement?.getAttribute("aria-label");
    panel.replaceChildren(
      h("h3", null, "Edit layout", h("button", { class: "rx-x", type: "button", "aria-label": "Close", onclick: () => toggle(false) }, icon("close", 18))),
      h("div", { class: "rx-tabs", role: "tablist" }, tabs.map(([id, name]) =>
        h("button", { class: "rx-tab", type: "button", role: "tab", "aria-selected": String(tab === id), onclick: () => { tab = id; render(); } }, name))),
      body);
    // Keep keyboard focus on the same control after a re-render (up/down pressed repeatedly).
    // If it became disabled (moved to the top/bottom), focus the opposite arrow instead.
    if (focused) {
      const find = (l: string) => panel!.querySelector(`[aria-label=${cssStr(l)}]:not(:disabled)`) as HTMLElement | null;
      const flip = focused.replace(/ (up|down)$/, (_, d) => (d === "up" ? " down" : " up"));
      (find(focused) ?? find(flip))?.focus();
    }
  }

  function toggle(open: boolean, to?: string): void {
    const root = host.root();
    if (to === "sidebar" || to === "topbar" || to === "home") { tab = to; if (open && panel?.isConnected) render(); }
    if (!panel?.isConnected) panel = null;
    if (!root) return;
    if (open && !panel) {
      panel = h("div", { class: "rx-lay-panel", role: "dialog", "aria-label": "Edit layout" });
      panel.addEventListener("keydown", (e) => { if (e.key === "Escape") toggle(false); });
      root.prepend(panel);
      dock(root, "left"); // bottom left, clear of Roblox's chat, the left menu and other ROXTRA cards (shared/dock.ts)
      render();
    } else if (!open && panel) {
      closeAnimated(panel, { remove: true }); panel = null;
    }
  }

  return { toggle, render, isOpen: () => !!panel, onSettings: () => { if (tab === "retro" || tab === "home") render(); } };
}
