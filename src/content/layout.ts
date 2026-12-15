// Page layout + retro touches. Runs at document_start on every www.roblox.com page.
// Roblox's own nodes are never moved or rebuilt: order/visibility is pure CSS (`order`, `display:none`)
// keyed on each link's href via :has(). Our custom links are our own <li>s appended to the list.
// No page-wide observers: one short `waitFor` per region (only when that region is customised),
// re-applied only when the stored layout or settings change.
import { loadSettings, saveSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import {
  LAYOUT_KEY, addLink, cssStr, keyLinks, linkItemSel, emptyList, exportLayout, fromEntries, importLayout, isDefaultList,
  mergeLive, moveItem, normalizeLayout, regionCss, removeLink, safeUrl, toggleHidden,
  type Entry, type LayoutCfg, type ListCfg, type LiveItem, type Region,
} from "../shared/layout";

const B = "body.rbx-body";

// ── Region definitions ─────────────────────────────────────
// Selectors from docs/port/specs/live-selectors.md (owner's logged-in page, 2026-12-15) + logged-out probe:
// sidebar: #left-navigation-container nav > ul (already flex column) > li > a[href]; absolute + relative hrefs, duplicates.
// topbar:  #header ul.rbx-navbar > li > a[href] (desktop + mobile copies; verified logged-out and logged-in).
// home:    #HomeContainer > div > div.game-home-page-container, sections carry H2 headings (sections mock only).
type RegionDef = { label: string; list: string; flexColumn: boolean; items: (list: Element) => Element[] };
const REG: Record<Region, RegionDef> = {
  sidebar: { label: "Sidebar", list: "#left-navigation-container nav > ul", flexColumn: false,
    items: (l) => [...l.children].filter((c) => c.tagName === "LI" && !c.hasAttribute("data-rx-custom")) },
  topbar: { label: "Top bar", list: "#header ul.rbx-navbar", flexColumn: false,
    items: (l) => [...l.children].filter((c) => c.tagName === "LI" && !c.hasAttribute("data-rx-custom")) },
  home: { label: "Home", list: "#HomeContainer > div > div.game-home-page-container", flexColumn: true,
    items: (l) => [...l.children].filter((c) => c.querySelector("h2, h3")) },
};

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
type Live = LiveItem & { sel: string };

/**
 * Key + CSS selector for every item of a region. Links are matched by pure CSS (`:nth-child(n of :has(...))`)
 * so duplicates ("/plus" twice) stay distinct and Roblox re-renders keep working. Attribute tagging is only
 * the last resort for items with no link and no id. The sidebar's first row (own profile) is pinned on top.
 */
function collect(region: Region): { live: Live[]; pinned: string[] } {
  const live: Live[] = [];
  const pinned: string[] = [];
  const listSel = REG[region].list;
  for (const list of document.querySelectorAll(listSel)) {
    const els = REG[region].items(list);
    if (region === "home") {
      for (const el of els) {
        const label = norm(el.querySelector("h2, h3")?.textContent).slice(0, 40);
        if (!label) continue;
        const key = "text:" + label.toLowerCase();
        el.setAttribute("data-rx-key", key);
        if (!live.some((o) => o.key === key)) live.push({ key, label, sel: `#HomeContainer [data-rx-key=${cssStr(key)}]` });
      }
      continue;
    }
    const keyed = keyLinks(els.map((el) => el.querySelector(":scope > a[href]")?.getAttribute("href") ?? null));
    els.forEach((el, i) => {
      const label = norm(el.textContent).slice(0, 40) || "(icon)";
      const k = keyed[i];
      let item: Live | null = null;
      if (k) item = { key: k.key, label, sel: linkItemSel(listSel, k) };
      else if (el.id) item = { key: "#" + el.id, label, sel: `${listSel} > #${CSS.escape(el.id)}` };
      else if (label !== "(icon)") {
        const key = "text:" + label.toLowerCase();
        el.setAttribute("data-rx-key", key);
        item = { key, label, sel: `${listSel} > [data-rx-key=${cssStr(key)}]` };
      }
      if (!item) return;
      if (region === "sidebar" && i === 0 && k?.base === "/users/profile") { if (!pinned.includes(item.sel)) pinned.push(item.sel); return; }
      if (!live.some((o) => o.key === item!.key)) live.push(item);
    });
  }
  return { live, pinned };
}

// ── Applying ───────────────────────────────────────────────
let cfg: LayoutCfg = normalizeLayout(null);
let settings: Settings | null = null;

function applyRegion(region: Region): void {
  const list = cfg[region];
  const lists = [...document.querySelectorAll(REG[region].list)];
  // Our own links: drop the previous copies, then append fresh ones (never touches Roblox's <li>s).
  for (const l of lists) l.querySelectorAll(":scope > [data-rx-custom]").forEach((n) => n.remove());
  if (isDefaultList(list)) { injectStyle(`roxtra-layout-${region}`, ""); return; }
  for (const l of lists) {
    const sample = l.querySelector(":scope > li > a[class]");
    for (const link of list.links) {
      const url = safeUrl(link.url);
      if (!url) continue;
      const a = h("a", { class: sample?.className || "", href: url }, link.label);
      l.append(h("li", { "data-rx-custom": "", "data-rx-key": link.key }, a));
    }
  }
  const { live, pinned } = collect(region);
  const sel = new Map(live.map((i) => [i.key, i.sel]));
  const listSel = REG[region].list;
  const entries = mergeLive(list, live);
  const css = regionCss(listSel, entries.map((e) => ({
    sel: e.url ? `${listSel} > [data-rx-key=${cssStr(e.key)}]` : sel.get(e.key) ?? null,
    hidden: e.hidden,
  })), REG[region].flexColumn);
  // Anything we could not key (or that renders later) goes after the arranged items, not before them.
  const rest = css ? `${listSel} > *{order:999}\n` + pinned.map((p) => `${p}{order:0}\n`).join("") : "";
  injectStyle(`roxtra-layout-${region}`, rest + css);
}

function scheduleRegion(region: Region): void {
  if (document.querySelector(REG[region].list)) { applyRegion(region); return; }
  if (isDefaultList(cfg[region])) { applyRegion(region); return; } // nothing to do, don't wait
  const first = `${REG[region].list} > *`;
  waitFor(first).then((el) => { if (el) applyRegion(region); });
}

// ── Retro touches: one tiny scoped CSS string per toggle; off = empty string = Roblox untouched ──
const BTN = ".btn-primary-md,.btn-secondary-md,.btn-control-md,.btn-cta-md,.btn-growth-md,.btn-primary-lg,.btn-secondary-lg,.foundation-web-button";
const RETRO: Record<string, string> = {
  "retro.header": `${B} #header.rbx-header,${B} #header.rbx-header .container-fluid{background:#0074bd!important;border-bottom:1px solid #005a93!important}
${B} #header .rbx-navbar>li>a,${B} #header .rbx-navbar .font-header-2,${B} #header .rbx-navbar-right a,${B} #header .rbx-navbar-right .text-header{color:#fff!important}`,
  "retro.corners": `${B} :is(${BTN},.game-card-thumb-container,.thumbnail-2d-container,.card,.rbx-tab,.input-field,.form-control,input,textarea,select,.modal-content,.dropdown-menu,.popover,.navbar-search,.section-content,.game-card-thumb,img.game-card-thumb,.rx-lay-panel,[class*='radius-']){border-radius:0!important}`,
  "retro.flat": `${B} :is(${BTN}){box-shadow:none!important;background-image:none!important;border:1px solid rgba(0,0,0,.35)!important;text-shadow:none!important}`,
  "retro.font": `${B},${B} *:not(i):not([class*='icon']){font-family:Verdana,Tahoma,"Segoe UI",sans-serif!important}`,
  "retro.compact": `${B} #left-navigation-container nav>ul{gap:0!important}
${B} #left-navigation-container nav>ul>li>a{padding-top:3px!important;padding-bottom:3px!important;min-height:0!important}
${B} .container-header{margin-bottom:4px!important}
${B} .game-carousel,${B} .game-grid{gap:6px!important}
${B} #header .rbx-navbar>li>a{padding-left:8px!important;padding-right:8px!important}`,
};

const retroCss = (s: Settings) => Object.keys(RETRO).filter((k) => s[k] === true).map((k) => RETRO[k]).join("\n");

// ── Editor (drag-free: up/down buttons, show/hide checkboxes, add link) ──
const EDITOR_CSS = `
#rx-lay{position:fixed;left:12px;bottom:12px;z-index:9998;font:13px system-ui,sans-serif;color:var(--color-content-default,#333)}
#rx-lay .rx-lay-btn{cursor:pointer;font:inherit;font-weight:700;padding:6px 12px;border-radius:99px;border:1px solid var(--color-common-divider,rgba(128,128,128,.35));background:var(--color-surface-100,#fff);color:inherit;opacity:.8;box-shadow:0 2px 8px rgba(0,0,0,.15)}
#rx-lay .rx-lay-btn:hover,#rx-lay .rx-lay-btn:focus-visible{opacity:1}
#rx-lay .rx-lay-panel{width:min(380px,calc(100vw - 24px));max-height:78vh;overflow:auto;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);box-shadow:0 8px 30px rgba(0,0,0,.35);padding:12px;margin-bottom:8px}
#rx-lay h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;color:var(--color-content-emphasis,inherit)}
#rx-lay .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-lay .rx-tabs{display:flex;flex-wrap:wrap;gap:2px;margin-bottom:8px;border-bottom:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
#rx-lay .rx-tab{cursor:pointer;border:0;background:none;color:inherit;padding:6px 8px;white-space:nowrap;font:inherit;font-weight:600;opacity:.65;border-bottom:2px solid transparent}
#rx-lay .rx-tab[aria-selected=true]{opacity:1;border-bottom-color:var(--color-selection-start,#335fff)}
#rx-lay .rx-row{display:flex;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.2))}
#rx-lay .rx-row.rx-off .rx-lbl{opacity:.45;text-decoration:line-through}
#rx-lay .rx-lbl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-lay .rx-sm{cursor:pointer;font:inherit;min-width:26px;padding:2px 6px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.35));background:var(--color-surface-200,#eee);color:inherit}
#rx-lay .rx-sm:disabled{opacity:.35;cursor:default}
#rx-lay input[type=text],#rx-lay textarea{font:inherit;width:100%;box-sizing:border-box;padding:5px 7px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.35));background:var(--color-surface-0,#fff);color:inherit;margin:3px 0}
#rx-lay .rx-err{color:#d33;min-height:1em;font-size:12px}
#rx-lay .rx-note{font-size:12px;opacity:.75;margin:6px 0}
#rx-lay .rx-bar{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#rx-lay label.rx-chk{display:flex;gap:6px;align-items:center;padding:3px 0;cursor:pointer}`;

let root: HTMLElement | null = null;
let panel: HTMLElement | null = null;
let tab: Region | "retro" | "share" = "sidebar";

const saveLayout = (next: LayoutCfg) => chrome.storage.local.set({ [LAYOUT_KEY]: normalizeLayout(next) });

function commit(region: Region, list: ListCfg, live: LiveItem[]): Promise<void> {
  // Re-merge so removed Roblox items are forgotten and new ones are placed.
  const merged = fromEntries(mergeLive(list, live), list.links);
  return saveLayout({ ...cfg, [region]: merged });
}

function renderRegion(region: Region): HTMLElement {
  const { live } = collect(region);
  const list = cfg[region];
  const box = h("div", null);
  if (!live.length) {
    box.append(h("p", { class: "rx-note" }, region === "home"
      ? "Open the Home page to arrange its sections."
      : `No ${REG[region].label.toLowerCase()} on this page (it may need you to be logged in). Your saved layout is kept.`));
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
      h("span", { class: "rx-lbl", title: e.url ?? e.key }, e.label, e.url ? " ↗" : ""),
      h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} up`, disabled: i === 0, onclick: () => move(-1) }, "▲"),
      h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} down`, disabled: i === entries.length - 1, onclick: () => move(1) }, "▼"),
      e.url ? h("button", { class: "rx-sm", type: "button", "aria-label": `Remove ${e.label}`, onclick: () => commit(region, removeLink({ ...list, order }, e.key), live) }, "✕") : null,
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
    h("button", { class: "rx-sm", type: "button", onclick: () => saveLayout({ ...cfg, [region]: emptyList() }) }, `Reset ${REG[region].label.toLowerCase()}`)));
  return box;
}

function renderRetro(): HTMLElement {
  const box = h("div", null, h("p", { class: "rx-note" }, "Each touch is independent; off leaves Roblox's look untouched."));
  for (const k of Object.keys(RETRO)) {
    const label = k.replace("retro.", "");
    const names: Record<string, string> = { header: "Classic blue top bar", corners: "Square corners", flat: "Flat bordered buttons", font: "Verdana font", compact: "Tighter spacing" };
    box.append(h("label", { class: "rx-chk" },
      h("input", { type: "checkbox", checked: settings?.[k] === true, onchange: (ev: Event) => saveSettings({ [k]: (ev.target as HTMLInputElement).checked }) }),
      names[label] ?? label));
  }
  return box;
}

function renderShare(): HTMLElement {
  const ta = h("textarea", { rows: "8", spellcheck: "false", "aria-label": "Layout JSON" });
  ta.value = exportLayout(cfg);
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

function renderPanel(): void {
  if (!panel) return;
  const tabs: [typeof tab, string][] = [["sidebar", "Sidebar"], ["topbar", "Top bar"], ["home", "Home"], ["retro", "Retro"], ["share", "Share"]];
  const body = tab === "retro" ? renderRetro() : tab === "share" ? renderShare() : renderRegion(tab);
  const focused = document.activeElement?.getAttribute("aria-label");
  panel.replaceChildren(
    h("h3", null, "Edit layout", h("button", { class: "rx-x", type: "button", "aria-label": "Close", onclick: () => togglePanel(false) }, "×")),
    h("div", { class: "rx-tabs", role: "tablist" }, tabs.map(([id, name]) =>
      h("button", { class: "rx-tab", type: "button", role: "tab", "aria-selected": String(tab === id), onclick: () => { tab = id; renderPanel(); } }, name))),
    body);
  // Keep keyboard focus on the same control after a re-render (up/down pressed repeatedly).
  // If it became disabled (moved to the top/bottom), focus the opposite arrow instead.
  if (focused) {
    const find = (l: string) => panel!.querySelector(`[aria-label=${cssStr(l)}]:not(:disabled)`) as HTMLElement | null;
    const flip = focused.replace(/ (up|down)$/, (_, d) => (d === "up" ? " down" : " up"));
    (find(focused) ?? find(flip))?.focus();
  }
}

function togglePanel(open: boolean): void {
  if (!root) return;
  if (open && !panel) {
    panel = h("div", { class: "rx-lay-panel", role: "dialog", "aria-label": "Edit layout" });
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape") togglePanel(false); });
    root.prepend(panel);
    renderPanel();
  } else if (!open && panel) {
    panel.remove(); panel = null;
    (root.querySelector(".rx-lay-btn") as HTMLElement | null)?.focus();
  }
}

function syncEditorButton(): void {
  const want = settings?.["layout.editor"] !== false;
  if (!want) { root?.remove(); root = null; panel = null; return; }
  if (root || !document.body) return;
  injectStyle("roxtra-layout-editor", EDITOR_CSS);
  root = h("div", { id: "rx-lay" },
    h("button", { class: "rx-lay-btn", type: "button", title: "Roxtra: edit layout", onclick: () => togglePanel(!panel) }, "▤ Layout"));
  document.body.append(root);
}

// ── Boot ───────────────────────────────────────────────────
function applyAll(): void {
  for (const r of ["sidebar", "topbar", "home"] as Region[]) scheduleRegion(r);
}

Promise.all([chrome.storage.local.get(LAYOUT_KEY), loadSettings()]).then(([got, s]) => {
  settings = s;
  cfg = normalizeLayout(got[LAYOUT_KEY]);
  injectStyle("roxtra-retro", retroCss(s));
  const ready = () => { applyAll(); syncEditorButton(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true });
  else ready();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[LAYOUT_KEY]) return;
  cfg = normalizeLayout(changes[LAYOUT_KEY].newValue);
  if (document.readyState !== "loading") applyAll();
  renderPanel();
});

watchSettings((s) => {
  settings = s;
  injectStyle("roxtra-retro", retroCss(s));
  if (document.readyState !== "loading") syncEditorButton();
  if (tab === "retro") renderPanel();
});
