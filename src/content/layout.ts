// Page layout + retro touches. Part of the always-on core bundle (document_start, every www.roblox.com page): only the
// apply step and the "Layout" button live here; the editor panel is layoutEditor.ts, imported on the first click.
// Roblox's own nodes are never moved or rebuilt: order/visibility is pure CSS (`order`, `display:none`)
// keyed on each link's href via :has(). Our custom links are our own <li>s appended to the list.
// No page-wide observers: one short `waitFor` per region (only when that region is customised),
// re-applied only when the stored layout or settings change.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import {
  LAYOUT_KEY, cssStr, keyLinks, linkItemSel, isDefaultList, mergeLive, normalizeLayout, regionCss, safeUrl,
  type LayoutCfg, type LiveItem, type Region,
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
  "retro.flat": `${B} :is(${BTN}){box-shadow:none!important;background-image:none!important;border:1px solid rgba(0,0,0,.35)!important;text-shadow:none!important}`,
  "retro.compact": `${B} #left-navigation-container nav>ul{gap:0!important}
${B} #left-navigation-container nav>ul>li>a{padding-top:3px!important;padding-bottom:3px!important;min-height:0!important}
${B} .container-header{margin-bottom:4px!important}
${B} .game-carousel,${B} .game-grid{gap:6px!important}
${B} #header .rbx-navbar>li>a{padding-left:8px!important;padding-right:8px!important}`,
};

const retroCss = (s: Settings) => Object.keys(RETRO).filter((k) => s[k] === true).map((k) => RETRO[k]).join("\n");

// ── "Layout" button. The editor panel is content/layout-ui.js (layoutEditor.ts), imported on the first click ──
const BTN_CSS = `
#rx-lay{position:fixed;left:12px;bottom:12px;z-index:9998;font:13px var(--rx-font);color:var(--rx-text)}
#rx-lay .rx-lay-btn{cursor:pointer;font:inherit;font-weight:700;padding:6px 12px;border-radius:99px;border:1px solid var(--rx-line);background:var(--rx-surface-1);color:inherit;opacity:.8;box-shadow:0 2px 8px rgba(0,0,0,.15)}
#rx-lay .rx-lay-btn:hover,#rx-lay .rx-lay-btn:focus-visible{opacity:1}`;

/** What the lazy editor reads from this part (live getters: the editor outlives layout and settings changes). */
export type EditorHost = {
  root: () => HTMLElement | null; cfg: () => LayoutCfg; settings: () => Settings | null;
  collect: (r: Region) => { live: LiveItem[] }; label: (r: Region) => string; retroKeys: string[];
};
export type Editor = { toggle: (open: boolean) => void; render: () => void; isOpen: () => boolean; retroTab: () => boolean };

let root: HTMLElement | null = null;
let editor: Promise<Editor | null> | null = null;
const host: EditorHost = {
  root: () => root, cfg: () => cfg, settings: () => settings, collect, label: (r) => REG[r].label, retroKeys: Object.keys(RETRO),
};

function loadEditor(): Promise<Editor | null> {
  editor ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/layout-ui.js")) as Promise<{ createEditor: (h: EditorHost) => Editor }>)
    .then((m) => m.createEditor(host))
    .catch((e) => { console.warn("[Roxtra] layout editor failed to load", e); editor = null; return null; });
  return editor;
}
const withEditor = (fn: (e: Editor) => void) => { if (editor) void editor.then((e) => e && fn(e)); }; // only once it was opened

function syncEditorButton(): void {
  const want = settings?.["layout.editor"] !== false;
  if (!want) { root?.remove(); root = null; return; }
  if (root || !document.body) return;
  injectStyle("roxtra-layout-editor", BTN_CSS);
  root = h("div", { id: "rx-lay" },
    h("button", { class: "rx-lay-btn", type: "button", title: "Roxtra: edit layout",
      onclick: () => void loadEditor().then((e) => e?.toggle(!e.isOpen())) }, icon("layout", 14), " Layout"));
  document.body.append(root);
}

// ── Boot ───────────────────────────────────────────────────
// Home sections exist only on /home (also /de/home, /pt-br/home): elsewhere a customised Home must not wait 15 s for them.
const ON_HOME = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home\/?$/i.test(location.pathname);
function applyAll(): void {
  for (const r of (ON_HOME ? ["sidebar", "topbar", "home"] : ["sidebar", "topbar"]) as Region[]) scheduleRegion(r);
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
  withEditor((e) => e.render());
});

watchSettings((s) => {
  settings = s;
  injectStyle("roxtra-retro", retroCss(s));
  if (document.readyState !== "loading") syncEditorButton();
  withEditor((e) => { if (e.retroTab()) e.render(); });
});
