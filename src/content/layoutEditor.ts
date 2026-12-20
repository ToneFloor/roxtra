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
import type { EditorHost, Editor } from "./layout";

const PANEL_CSS = `
#rx-lay .rx-lay-panel{width:min(380px,calc(100vw - 32px));max-height:78vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px}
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
#rx-lay label.rx-chk{display:flex;gap:6px;align-items:center;padding:3px 0;cursor:pointer}
#rx-lay input[type=checkbox]{accent-color:var(--rx-emph)}
#rx-lay .rx-hl .rx-row{border-radius:var(--rx-r1);transition:background-color var(--rx-dur-1) var(--rx-ease),box-shadow var(--rx-dur-1) var(--rx-ease)}
#rx-lay .rx-hl .rx-row[draggable=true]{cursor:grab}
#rx-lay .rx-hl .rx-row.rx-drag{opacity:.5}
#rx-lay .rx-hl .rx-row.rx-drop{box-shadow:inset 0 2px 0 var(--rx-emph)}
#rx-lay .rx-grip{width:3px;height:14px;flex:none;opacity:.45;border-left:2px dotted currentColor;border-right:2px dotted currentColor}
#rx-lay .rx-hl .rx-row:hover .rx-grip{opacity:.8}`;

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
    let dragKey: string | undefined;
    const dropBefore = (target?: string) => {
      const key = dragKey;
      if (!key || key === target) return;
      // A queued reset can change both positions before we get the lock.
      void edit(home => {
        const order = home.order.filter(id => id !== key);
        const index = target === undefined ? order.length : order.indexOf(target);
        if (index < 0 || order.length === home.order.length) return;
        order.splice(index, 0, key);
        home.order = order;
      });
    };
    box.append(h("p", { class: "rx-note" }, "Drag a row or use the arrows; untick to hide. Sections Roblox adds later appear below the ones you placed."));
    entries.forEach((e, i) => {
      const move = (delta: number) => edit(home => { home.order = moveItem(home.order, e.key, delta); });
      const row = h("div", { class: "rx-row" + (e.hidden ? " rx-off" : ""), draggable: "true", "data-key": e.key },
        h("span", { class: "rx-grip", "aria-hidden": "true" }),
        h("label", { class: "rx-chk", title: "Show" },
          h("input", { type: "checkbox", checked: !e.hidden, "aria-label": `Show ${e.label}`, onchange: async (ev: Event) => {
            const input = ev.target as HTMLInputElement, show = input.checked;
            if (e.key === "event") {
              void saveSiteSettings({ "home.hideEvent": !show }).catch(() => {
                input.checked = host.settings()?.["home.hideEvent"] === false;
                siteSaveError();
              });
              return;
            }
            const saved = await edit(home => {
              home.hidden = home.hidden.filter(key => key !== e.key);
              if (!show) home.hidden.push(e.key);
            });
            if (!saved) input.checked = !e.hidden;
          } })),
        h("span", { class: "rx-lbl", title: e.label }, e.label),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} up`, disabled: i === 0, onclick: () => move(-1) }, icon("chevron-up", 14)),
        h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} down`, disabled: i === entries.length - 1, onclick: () => move(1) }, icon("chevron-down", 14)));
      row.addEventListener("dragstart", (ev) => { dragKey = e.key; row.classList.add("rx-drag"); ev.dataTransfer?.setData("text/plain", e.key); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move"; });
      row.addEventListener("dragend", () => { dragKey = undefined; row.classList.remove("rx-drag"); box.querySelectorAll(".rx-drop").forEach((n) => n.classList.remove("rx-drop")); });
      row.addEventListener("dragover", (ev) => { if (!dragKey) return; ev.preventDefault(); row.classList.add("rx-drop"); });
      row.addEventListener("dragleave", () => row.classList.remove("rx-drop"));
      row.addEventListener("drop", (ev) => { ev.preventDefault(); row.classList.remove("rx-drop"); dropBefore(e.key); });
      box.append(row);
    });
    // a drop below the last row puts the section last
    const end = h("div", { class: "rx-row", style: { minHeight: "10px", borderTop: "0" } });
    end.addEventListener("dragover", (ev) => { if (!dragKey) return; ev.preventDefault(); end.classList.add("rx-drop"); });
    end.addEventListener("dragleave", () => end.classList.remove("rx-drop"));
    end.addEventListener("drop", (ev) => { ev.preventDefault(); end.classList.remove("rx-drop"); dropBefore(); });
    box.append(end, resetBar);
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
