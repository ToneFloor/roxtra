// Community page layout editor (setting groups.layout): lazy ES module content/grouplayout-ui.js, imported by content/groupextras.ts
// on /communities/<id> pages. It adds an "Edit layout" button to Roblox's own header action row (left of the "..." menu) and,
// on click, a panel that looks and works like the Home layout editor (shared/layoutPanel.ts rows: drag, up/down, show/hide).
// It never moves Roblox's nodes: it only saves roxtra.communityLayout, and content/communityEarly.ts (core, document_start)
// turns that into CSS. One layout for every community, or "Only for this community" (its own copy, capped, oldest dropped).
import { h, injectStyle, closeAnimated, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { siteSaveError } from "../shared/settingsCore";
import { panelCss, sortableRows, type SortRow } from "../shared/layoutPanel";
import { cssStr, moveItem } from "../shared/layout";
import {
  CL_KEY, HEAD_KEYS, clEntries, clSave, emptyCList, isAboutHash, listFor, normalizeCL, setOwn, type CLayout, type CList,
} from "../shared/communityLayout";

const ROOT = "rx-cl-lay", BTN = "rx-cl-btn";
const ICON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M4 7h10M18 7h2M4 17h2M10 17h10'/%3E%3Ccircle cx='16' cy='7' r='2'/%3E%3Ccircle cx='8' cy='17' r='2'/%3E%3C/svg%3E")`;
const CSS = panelCss("#" + ROOT) + `
#${ROOT}{font:13px var(--rx-font);color:var(--rx-text)}
#${ROOT} h4{margin:10px 0 2px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--rx-text-muted)}
#${ROOT} .rx-own{display:flex;gap:6px;align-items:center;padding:6px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2);cursor:pointer}
#${BTN}{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 14px;box-sizing:border-box;cursor:pointer;white-space:nowrap;
font:600 14px/1 var(--rx-font);color:var(--rx-text-strong);background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);
transition:background-color var(--rx-dur-1) var(--rx-ease),border-color var(--rx-dur-1) var(--rx-ease)}
#${BTN}::before{content:"";width:16px;height:16px;flex:none;background:currentColor;opacity:.8;-webkit-mask:${ICON} center/contain no-repeat;mask:${ICON} center/contain no-repeat}
#${BTN}:hover{background:var(--rx-hover);border-color:var(--rx-line-strong)}
#${BTN}:active{background:var(--rx-press)}
#${BTN}:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
#${BTN}[aria-expanded=true]{border-color:var(--rx-brand)}`;

/** Names for Roblox's Home-tab sections (custom element names); anything else uses its own heading. */
const NAMES: Record<string, string> = {
  "group-announcements": "Announcements", "group-events": "Events", "group-games": "Experiences",
  "group-experience-servers": "Experience servers", "group-forums-discovery": "Top Community Posts",
  "group-videos": "Videos", "group-payouts": "Payouts", "community-tiers-disclosure-banner": "Community tier notice",
};
const HEAD_NAMES: Record<string, string> = { cover: "Cover photo", stats: "Stats and tool pills", about: "Description", cards: "Owner cards" };
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
const gidNow = () => /\/(?:communities|groups)\/(\d+)/i.exec(location.pathname)?.[1] ?? "";

type Live = SortRow & { key: string };
/** The Home tab's sections on the page now (custom elements directly in the tab content or in its ng-containers). */
function liveMain(): Live[] {
  if (!isAboutHash(location.hash)) return [];
  const tc = document.querySelector(".group-details .tab-content");
  if (!tc) return [];
  const out: Live[] = [];
  for (const c of tc.children) {
    const el = c.tagName === "NG-CONTAINER" ? c.firstElementChild : c;
    const key = el?.tagName.toLowerCase() ?? "";
    if (!el || !key.includes("-") || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(key) || out.some((o) => o.key === key)) continue;
    const empty = !(el as HTMLElement).offsetHeight && getComputedStyle(el).display !== "none";
    if (key === "community-tiers-disclosure-banner" && empty) continue; // an empty notice is not a section
    const label = NAMES[key] ?? (clean(el.querySelector("h2,h3")?.textContent) || key.replace(/^group-/, "").replace(/-/g, " "));
    out.push({ key, label, hidden: false, note: empty ? "(nothing to show now)" : undefined });
  }
  return out;
}
/** The top of the page: cover (hide only), then the header parts that exist. */
function liveHead(): Live[] {
  const head = document.querySelector(".group-profile-header");
  const has: Record<string, boolean> = {
    cover: !!document.querySelector(".group-cover-photo-fullwidth"),
    stats: !!head?.querySelector(":scope>.profile-insights-container"),
    about: !!head?.querySelector(":scope>.description-container"),
    cards: !!head?.querySelector(":scope>div:not([class])"),
  };
  const cards = head?.querySelector(":scope>div:not([class]) [data-testid=section-header]")?.textContent;
  return HEAD_KEYS.filter((k) => has[k]).map((k) => ({
    key: k, hidden: false, fixed: k === "cover",
    label: k === "cards" && clean(cards) ? `Owner card: ${clean(cards)}` : HEAD_NAMES[k],
  }));
}

let panel: HTMLElement | null = null;
let root: HTMLElement | null = null;
let cfg: CLayout = normalizeCL(null);

const save = (change: (c: CLayout) => CLayout | null) => navigator.locks.request(CL_KEY, async () => {
  const cur = normalizeCL((await chrome.storage.local.get(CL_KEY))[CL_KEY]);
  const next = change(cur);
  if (!next) return false;
  await chrome.storage.local.set({ [CL_KEY]: normalizeCL(next) });
  return true;
}).catch(() => { siteSaveError(); return false; });

/** Edit the list this community uses now (its own, or the global one). */
const editList = (gid: string, fn: (l: CList) => CList | null) => save((c) => {
  const own = Object.prototype.hasOwnProperty.call(c.per, gid);
  const next = fn(listFor(c, gid));
  if (!next) return null;
  return own ? setOwn(c, gid, next) : { ...c, global: next };
});

function render(): void {
  if (!panel?.isConnected) { panel = null; return; }
  const gid = gidNow();
  const own = !!gid && Object.prototype.hasOwnProperty.call(cfg.per, gid);
  const list = listFor(cfg, gid);
  const headLive = liveHead(), mainLive = liveMain();
  const head = clEntries(list, headLive), main = clEntries(list, mainLive);
  const focused = panel.contains(document.activeElement) ? document.activeElement?.getAttribute("aria-label") : null;

  const group = (rows: (Live & { hidden: boolean })[], mine: Live[], other: Live[]) => {
    const mutate = (fn: (cur: (Live & { hidden: boolean })[]) => { key: string; hidden: boolean }[] | null) =>
      editList(gid, (l) => {
        const cur = clEntries(l, mine);
        const next = fn(cur);
        return next ? clSave(l, next, clEntries(l, other)) : null;
      });
    return sortableRows(rows, {
      move: (key, d) => mutate((cur) => {
        const movable = cur.filter((r) => !r.fixed).map((r) => r.key), moved = moveItem(movable, key, d);
        const fixed = cur.filter((r) => r.fixed);
        return [...fixed, ...moved.map((k) => cur.find((r) => r.key === k)!)].map((r) => ({ key: r.key, hidden: r.hidden }));
      }),
      drop: (key, target) => mutate((cur) => {
        const keyRows = cur.map((r) => ({ key: r.key, hidden: r.hidden }));
        const me = keyRows.find((r) => r.key === key);
        if (!me) return null;
        const rest = keyRows.filter((r) => r.key !== key);
        const at = target === undefined ? rest.length : rest.findIndex((r) => r.key === target);
        rest.splice(at < 0 ? rest.length : at, 0, me);
        return rest;
      }),
      show: (key, show) => mutate((cur) => cur.map((r) => ({ key: r.key, hidden: r.key === key ? !show : r.hidden }))),
    });
  };

  panel.replaceChildren(
    h("h3", null, "Community layout", h("button", { class: "rx-x", type: "button", "aria-label": "Close", onclick: () => toggle(false) }, icon("close", 18))),
    h("label", { class: "rx-own" },
      h("input", { type: "checkbox", checked: own, disabled: !gid, "aria-label": "Only for this community", onchange: (ev: Event) => {
        const on = (ev.target as HTMLInputElement).checked;
        void save((c) => setOwn(c, gid, on ? listFor(c, gid) : null));
      } }),
      "Only for this community"),
    h("p", { class: "rx-note" }, own ? "This community has its own layout. Untick to use the layout of every other community." : "Changes apply to every community page. Tick above to give this one its own."),
    head.length ? h("h4", null, "Top of the page") : "",
    head.length ? group(head, headLive, mainLive) : "",
    h("h4", null, "Home tab"),
    main.length ? group(main, mainLive, headLive) : h("p", { class: "rx-note" }, "Open the community's Home tab to arrange its sections. Your saved layout is kept."),
    h("p", { class: "rx-note" }, "Drag a row or use the arrows; untick to hide. Sections Roblox adds later appear below the ones you placed."),
    h("div", { class: "rx-bar" },
      h("button", { class: "rx-sm", type: "button", onclick: () => editList(gid, () => emptyCList()) }, own ? "Reset this community" : "Reset to Roblox's layout")));
  const p = panel;
  if (focused) {
    const find = (l: string) => p.querySelector<HTMLElement>(`[aria-label=${cssStr(l)}]:not(:disabled)`);
    const flip = focused.replace(/ (up|down)$/, (_, d) => (d === "up" ? " down" : " up"));
    (find(focused) ?? find(flip))?.focus();
  }
  place();
}

/** Anchors the panel under the "Edit layout" button (page coordinates, so it scrolls with the page). */
function place(): void {
  const btn = document.getElementById(BTN);
  if (!root || !btn) return;
  const r = btn.getBoundingClientRect(), w = Math.min(360, innerWidth - 16);
  Object.assign(root.style, { position: "absolute", zIndex: "1001", width: `${w}px`, top: `${Math.round(r.bottom + scrollY + 8)}px`,
    left: `${Math.round(Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + scrollX)}px`, bottom: "", right: "" });
  if (panel) Object.assign(panel.style, { maxHeight: `${Math.max(200, innerHeight - (r.bottom + 8) - 64)}px`, overflowY: "auto" }); // stop above the chat bar
}
addEventListener("resize", () => { if (panel) place(); }, { passive: true });

function toggle(open: boolean): void {
  if (!panel?.isConnected) panel = null;
  const btn = document.getElementById(BTN);
  if (open && !panel) {
    if (!root?.isConnected) { root = h("div", { id: ROOT }); document.body.append(root); }
    panel = h("div", { class: "rx-lay-panel", role: "dialog", "aria-label": "Community layout" });
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { toggle(false); document.getElementById(BTN)?.focus(); } });
    root.prepend(panel);
    render();
    place(); // under the "Edit layout" button, right-aligned to it: never over the communities list or the chat bar
    panel.querySelector<HTMLElement>("input,button.rx-sm")?.focus();
  } else if (!open && panel) {
    closeAnimated(panel, { remove: true }); panel = null;
  }
  btn?.setAttribute("aria-expanded", String(!!panel));
}

let guard: MutationObserver | null = null, remounts = 0, wired = false;
async function ensureButton(): Promise<void> {
  const row = await waitFor<HTMLElement>(".group-profile-header-info .actions-container", 20000);
  if (!row || !gidNow() || document.getElementById(BTN)) return;
  const btn = h("button", { id: BTN, type: "button", title: "Arrange or hide this page's sections", "aria-haspopup": "dialog", "aria-expanded": "false",
    onclick: () => toggle(!panel?.isConnected) }, "Edit layout");
  row.prepend(btn);
  guard?.disconnect();
  guard = new MutationObserver(() => {
    if (btn.isConnected) return;
    guard?.disconnect(); guard = null;
    if (++remounts <= 5) void ensureButton();
  });
  const host = row.closest("group-react-profile-header") ?? row.parentElement ?? row;
  const deep = host !== row.parentElement && host !== row;
  guard.observe(host, { childList: true, subtree: deep });
  if (!deep && host !== row) guard.observe(row, { childList: true });
}

/** Puts "Edit layout" into Roblox's header action row (left of the "..." menu). Re-adds it, up to 5 times per route, if Roblox redraws the row. */
export async function mountLayout(): Promise<void> {
  injectStyle("rx-cl-style", CSS);
  remounts = 0;
  toggle(false); // close any panel left open from a previous community on SPA navigation
  if (!wired) {
    wired = true;
    cfg = normalizeCL((await chrome.storage.local.get(CL_KEY))[CL_KEY]);
    chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c[CL_KEY]) { cfg = normalizeCL(c[CL_KEY].newValue); render(); } });
    addEventListener("hashchange", () => setTimeout(render, 300)); // the Home tab's sections come and go with the tab
  }
  await ensureButton();
}

/** Setting turned off or the page left: remove the button and panel. */
export function unmountLayout(): void {
  guard?.disconnect(); guard = null;
  toggle(false);
  document.getElementById(BTN)?.remove();
}
