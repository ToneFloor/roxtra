// Layout editor panel (drag-free: up/down buttons, show/hide checkboxes, add link). An ES module (content/layout-ui.js)
// that the always-on layout part (content/layout.ts, in core) pulls in with import() on the first "Layout" click.
// It never applies anything itself: it saves, and the core part re-applies from chrome.storage.onChanged.
import { saveSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import {
  LAYOUT_KEY, addLink, cssStr, emptyList, exportLayout, fromEntries, importLayout, mergeLive, moveItem, normalizeLayout,
  removeLink, toggleHidden, type Entry, type LayoutCfg, type ListCfg, type LiveItem, type Region,
} from "../shared/layout";
import type { EditorHost, Editor } from "./layout";

const PANEL_CSS = `
#rx-lay .rx-lay-panel{width:min(380px,calc(100vw - 24px));max-height:78vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;margin-bottom:8px}
#rx-lay h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;color:var(--rx-text-strong)}
#rx-lay .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-lay .rx-tabs{display:flex;flex-wrap:wrap;gap:2px;margin-bottom:8px;border-bottom:1px solid var(--rx-line)}
#rx-lay .rx-tab{cursor:pointer;border:0;background:none;color:inherit;padding:6px 8px;white-space:nowrap;font:inherit;font-weight:600;opacity:.65;border-bottom:2px solid transparent}
#rx-lay .rx-tab[aria-selected=true]{opacity:1;border-bottom-color:var(--rx-emph)}
#rx-lay .rx-row{display:flex;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--rx-line)}
#rx-lay .rx-row.rx-off .rx-lbl{opacity:.45;text-decoration:line-through}
#rx-lay .rx-lbl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-lay .rx-sm{cursor:pointer;font:inherit;min-width:26px;padding:2px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit}
#rx-lay .rx-sm:disabled{opacity:.35;cursor:default}
#rx-lay input[type=text],#rx-lay textarea{font:inherit;width:100%;box-sizing:border-box;padding:5px 7px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;margin:3px 0}
#rx-lay .rx-err{color:var(--rx-neg);min-height:1em;font-size:12px}
#rx-lay .rx-note{font-size:12px;color:var(--rx-text-muted);margin:6px 0}
#rx-lay .rx-bar{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#rx-lay label.rx-chk{display:flex;gap:6px;align-items:center;padding:3px 0;cursor:pointer}`;

export function createEditor(host: EditorHost): Editor {
  injectStyle("roxtra-layout-panel", PANEL_CSS);
  let panel: HTMLElement | null = null;
  let tab: Region | "retro" | "share" = "sidebar";

  const saveLayout = (next: LayoutCfg) => chrome.storage.local.set({ [LAYOUT_KEY]: normalizeLayout(next) });

  function commit(region: Region, list: ListCfg, live: LiveItem[]): Promise<void> {
    // Re-merge so removed Roblox items are forgotten and new ones are placed.
    const merged = fromEntries(mergeLive(list, live), list.links);
    return saveLayout({ ...host.cfg(), [region]: merged });
  }

  function renderRegion(region: Region): HTMLElement {
    const { live } = host.collect(region);
    const list = host.cfg()[region];
    const label = host.label(region);
    const box = h("div", null);
    if (!live.length) {
      box.append(h("p", { class: "rx-note" }, region === "home"
        ? "Open the Home page to arrange its sections."
        : `No ${label.toLowerCase()} on this page (it may need you to be logged in). Your saved layout is kept.`));
      return box;
    }
    const entries: Entry[] = mergeLive(list, live);
    const order = entries.map((e) => e.key);
    entries.forEach((e, i) => {
      const move = (d: number) => commit(region, { ...list, order: moveItem(order, e.key, d) }, live);
      box.append(h("div", { class: "rx-row" + (e.hidden ? " rx-off" : "") },
        h("label", { class: "rx-chk", title: "Show" },
          h("input", { type: "checkbox", checked: !e.hidden, "aria-label": `Show ${e.label}`,
            onchange: (ev: Event) => commit(region, toggleHidden({ ...list, order }, e.key, !(ev.target as HTMLInputElement).checked), live) })),
        h("span", { class: "rx-lbl", title: e.url ?? e.key }, e.label, e.url ? [" ", icon("external", 12)] : ""),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} up`, disabled: i === 0, onclick: () => move(-1) }, icon("chevron-up", 14)),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} down`, disabled: i === entries.length - 1, onclick: () => move(1) }, icon("chevron-down", 14)),
        e.url ? h("button", { class: "rx-sm", type: "button", "aria-label": `Remove ${e.label}`, onclick: () => commit(region, removeLink({ ...list, order }, e.key), live) }, icon("close", 14)) : null,
      ));
    });
    if (region !== "home") {
      const name = h("input", { type: "text", placeholder: "Link name", maxlength: "40", "aria-label": "Link name" });
      const url = h("input", { type: "text", placeholder: "/trades or https://create.roblox.com/", "aria-label": "Link address" });
      const err = h("div", { class: "rx-err", role: "status" });
      const add = () => {
        const r = addLink({ ...list, order }, name.value, url.value);
        if (r.error) { err.textContent = r.error; return; }
        commit(region, r.list, live);
      };
      box.append(h("form", { onsubmit: (ev: Event) => { ev.preventDefault(); add(); } },
        h("p", { class: "rx-note" }, "Add your own link (roblox.com only):"), name, url, err,
        h("button", { class: "rx-sm", type: "submit" }, "Add link")));
    }
    box.append(h("div", { class: "rx-bar" },
      h("button", { class: "rx-sm", type: "button", onclick: () => saveLayout({ ...host.cfg(), [region]: emptyList() }) }, `Reset ${label.toLowerCase()}`)));
    return box;
  }

  function renderRetro(): HTMLElement {
    const box = h("div", null, h("p", { class: "rx-note" }, "Each touch is independent; off leaves Roblox's look untouched. Square corners and the Verdana font are in Settings → Appearance."));
    const names: Record<string, string> = { header: "Classic blue top bar", flat: "Flat bordered buttons", compact: "Tighter spacing" };
    for (const k of host.retroKeys) {
      const label = k.replace("retro.", "");
      box.append(h("label", { class: "rx-chk" },
        h("input", { type: "checkbox", checked: host.settings()?.[k] === true, onchange: (ev: Event) => saveSettings({ [k]: (ev.target as HTMLInputElement).checked }) }),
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
    const body = tab === "retro" ? renderRetro() : tab === "share" ? renderShare() : renderRegion(tab);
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

  function toggle(open: boolean): void {
    const root = host.root();
    if (!panel?.isConnected) panel = null;
    if (!root) return;
    if (open && !panel) {
      panel = h("div", { class: "rx-lay-panel", role: "dialog", "aria-label": "Edit layout" });
      panel.addEventListener("keydown", (e) => { if (e.key === "Escape") toggle(false); });
      root.prepend(panel);
      render();
    } else if (!open && panel) {
      closeAnimated(panel, { remove: true }); panel = null;
      (root.querySelector(".rx-lay-btn") as HTMLElement | null)?.focus();
    }
  }

  return { toggle, render, isOpen: () => !!panel, retroTab: () => tab === "retro" };
}
