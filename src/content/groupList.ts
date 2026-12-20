// Communities list (Roblox's fixed sidebar on /communities pages): lazy ES module, built as content/grouplist-ui.js and imported by
// content/groupextras.ts only when one of its options is on. Moved here unchanged from groupextras.ts (folders, drag order and the
// pending join requests, built by foodcel) and extended with the list tools (option `groups.listTools`): search as you type, sort
// (name / members / your role), owned first, pinned communities, role and member badges, funds of owned communities, quick links to Configure / Revenue / Members / Audit log, and a compact mode. Everything is local and read-only.
// Roblox draws this list itself, so nothing of it is moved, re-parented or re-created: folders, pins and sorting only set `order`
// (the list becomes a one-column flex box), `display` and data-attributes on Roblox's own rows, and Roxtra's rows and badges are
// added. The sidebar is `position: fixed`: nothing here puts transform/filter/contain/content-visibility on it or an ancestor.
import type { Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { readMine, writeMine } from "../shared/userData";
import { groupIdFromPath } from "../shared/groupextras";
import {
  K_ORG, MAX_NAME, addFolder, emptyOrg, layoutOf, newFolderId, normalizeOrg, parsePending, placeFolder, placeItem, removeFolder, renameFolder, toggleFolder,
  type Org, type Pending, type Row,
} from "../shared/groupfolders";
import { K_LIST, arrange, keepsOrder, matches, normalizePrefs, parseMyGroups, quickLinks, shortCount, togglePin, type ListGroup, type Placed, type Prefs, type Sort } from "../shared/grouplist";

const CSS = `
[data-rx-flex]{display:flex!important;flex-direction:column}
.rx-gx-folder,.rx-gx-add{cursor:pointer;align-items:center;user-select:none}
.rx-gx-folder .rx-gx-fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.rx-gx-folder .rx-gx-chev{flex:none;width:0;height:0;border:5px solid transparent;border-right-width:0;border-left-color:currentColor;margin:0 8px 0 4px;transition:transform var(--rx-dur-1) var(--rx-ease)}
.rx-gx-folder[data-open] .rx-gx-chev{transform:rotate(90deg)}
.rx-gx-folder .rx-gx-count{margin:0 6px}
.rx-gx-x2{visibility:hidden;border:0;background:none;color:inherit;cursor:pointer;font-size:18px;line-height:1;padding:4px 8px;opacity:.7}
.rx-gx-folder:hover .rx-gx-x2{visibility:visible}
.rx-gx-add .rx-gx-fname{flex:1;font-size:13px}
.rx-gx-add .rx-gx-hint{font-size:11px;opacity:.75;white-space:nowrap}
.groups-list-item[draggable=true]:not(.rx-gx-add):hover{cursor:grab}
.rx-gx-edit{width:100%;font:inherit;padding:2px 6px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit}
/* members: the row itself (the .groups-list-item anchor) is moved with a margin, which no padding utility of Roblox's can undo; the line shows membership at a glance */
.groups-list-item[data-rx-fold]{margin-left:18px!important;border-left:2px solid var(--rx-line)}
.rx-gx-pend.groups-list-heading{margin-top:16px;border-top:1px solid var(--rx-line);padding-top:12px}
[data-rx-drop=before]{box-shadow:inset 0 2px 0 var(--rx-primary)}
[data-rx-drop=after]{box-shadow:inset 0 -2px 0 var(--rx-primary)}
[data-rx-drop=into]{box-shadow:inset 0 0 0 2px var(--rx-primary)}
/* list tools */
#rx-gl-bar{position:sticky;top:0;z-index:2;display:flex;flex-direction:column;gap:6px;padding:8px 8px 10px;background:var(--rx-surface-0);border-bottom:1px solid var(--rx-line);font:13px/1.3 var(--rx-font);color:var(--rx-text)}
#rx-gl-bar *{box-sizing:border-box}
#rx-gl-bar input{width:100%;height:32px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-1);color:var(--rx-text-strong);font:inherit}
#rx-gl-bar .rx-gl-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#rx-gl-bar select{height:28px;padding:0 6px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-1);color:var(--rx-text-strong);font:inherit;min-width:0;flex:1 1 auto}
#rx-gl-bar .rx-gl-tog{height:28px;padding:0 10px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);background:transparent;color:var(--rx-text);font:600 12px/1 var(--rx-font);cursor:pointer;white-space:nowrap}
#rx-gl-bar .rx-gl-tog:hover{background:var(--rx-hover)}
#rx-gl-bar .rx-gl-tog[aria-pressed=true]{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
#rx-gl-bar .rx-gl-count{font-size:12px;color:var(--rx-text-muted)}
.groups-list-item[data-rx-gl]{position:relative}
.rx-gl-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:2px;font:12px/1.2 var(--rx-font);color:var(--rx-text-muted)}
.rx-gl-meta .rx-chip{height:18px;min-height:18px;padding:0 6px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);font-size:11px;color:var(--rx-text)}
.rx-gl-meta .rx-chip.rx-gl-own{border-color:transparent;background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-gl-links{display:none;flex-wrap:wrap;gap:2px 10px;margin-top:4px;font:600 12px/1.2 var(--rx-font)}
.groups-list-item:hover .rx-gl-links,.groups-list-item:focus-within .rx-gl-links{display:flex}
.rx-gl-links span{color:var(--rx-text-strong);cursor:pointer;text-decoration:none}
.rx-gl-links span:hover,.rx-gl-links span:focus-visible{text-decoration:underline}
.rx-gl-pin{position:absolute;top:6px;right:6px;width:26px;height:26px;display:none;align-items:center;justify-content:center;border:0;border-radius:50%;background:var(--rx-surface-1);color:var(--rx-text-muted);cursor:pointer;font-size:14px;line-height:1;padding:0}
.rx-gl-pin:hover{color:var(--rx-text-strong);background:var(--rx-hover)}
.groups-list-item:hover .rx-gl-pin,.groups-list-item:focus-within .rx-gl-pin,.rx-gl-pin[aria-pressed=true]{display:inline-flex}
.rx-gl-pin[aria-pressed=true]{color:var(--rx-text-strong);background:transparent}
.groups-list-item[data-rx-pin]{box-shadow:inset 2px 0 0 var(--rx-text-strong)}
.groups-list-sidebar[data-rx-compact] .groups-list-item{padding-top:4px!important;padding-bottom:4px!important;min-height:0!important}
.groups-list-sidebar[data-rx-compact] .groups-list-item-thumbnail,.groups-list-sidebar[data-rx-compact] .groups-list-item-thumbnail img{width:32px!important;height:32px!important;min-width:32px!important}
`;

const ITEM = ".groups-list-item";
const LAST = 100000;   // `order` of the rows that always come last: the "New folder" row, then the pending section
const FUNDS_MAX = 8;   // owned communities whose funds are read (one cached GET each)

/** The community id of one of Roblox's list rows, from its link. null when the row has no community link. */
function itemId(el: Element): number | null {
  const a = el.matches("a[href]") ? el : el.querySelector("a[href]");
  const href = a?.getAttribute("href");
  if (!href) return null;
  try { return groupIdFromPath(new URL(href, location.origin).pathname); } catch { return null; }
}
const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };

export async function listExtras(s: Settings) {
  const wantFolders = !!s["groups.folders"], wantPending = !!s["groups.pendingRequests"], wantTools = s["groups.listTools"] !== false;
  if (!wantFolders && !wantPending && !wantTools) return;
  const uid = await viewerId();
  if (!uid) return;
  const sidebar = await waitFor<HTMLElement>(".groups-list-sidebar", 15000);
  if (!sidebar || sidebar.dataset.rxList) return;
  sidebar.dataset.rxList = "1";
  injectStyle("roxtra-grouplist", CSS);

  let org = wantFolders ? normalizeOrg(await readMine(K_ORG).catch(() => undefined)) : emptyOrg();
  let prefs: Prefs = wantTools ? normalizePrefs(await readMine(K_LIST).catch(() => undefined)) : normalizePrefs(null);
  let pending: Pending[] = [];
  let rows: Row[] = [];
  let info = new Map<number, ListGroup>();
  const funds = new Map<number, number>();
  let query = "";
  const folderEls = new Map<string, HTMLElement>();
  const save = () => { void writeMine(K_ORG, org); apply(); };
  const savePrefs = () => { void writeMine(K_LIST, prefs); apply(); };

  // ── pending join requests: one call, drawn only when there is at least one ──
  if (wantPending) {
    void rbx<unknown>("https://groups.roblox.com/v1/user/groups/pending", { ttl: 120_000, private: true }).then(parsePending, () => []).then((p) => { pending = p; apply(); });
  }
  const drawPending = (listEl: HTMLElement) => {
    // Roblox can move the real rows into a nested list after the first draw.
    sidebar.querySelectorAll(".rx-gx-pend").forEach((n) => n.remove());
    if (!pending.length) return;
    let n = LAST + 1;
    const head = h("div", { class: "groups-list-heading rx-gx-pend", "data-rx-row": "1", style: { order: String(n++) } }, "Pending requests");
    listEl.append(head, ...pending.map((p) => h("a", { class: "groups-list-item rx-gx-pend", "data-rx-row": "1", href: `/communities/${p.id}/`, style: { order: String(n++) } },
      h("span", { class: "groups-list-item-thumbnail" }),
      h("div", { class: "group-list-item-info" }, p.name))));
  };

  // ── list tools: facts about each community (one cached call), funds of owned ones ──
  if (wantTools) {
    void rbx<unknown>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 120_000, private: true })
      .then((r) => { info = parseMyGroups(r, uid); apply(); loadFunds(); }, () => {});
  }
  function loadFunds() {
    const owned = [...info.values()].filter((g) => g.owned).slice(0, FUNDS_MAX);
    void Promise.all(owned.map((g) => rbx<{ robux?: number }>(`https://economy.roblox.com/v1/groups/${g.id}/currency`, { private: true, ttl: 300_000, retry429: false })
      .then((r) => { if (typeof r?.robux === "number" && Number.isFinite(r.robux)) funds.set(g.id, r.robux); }).catch(() => {}))).then(() => { if (funds.size) apply(); });
  }

  const search = h("input", { type: "search", placeholder: "Search communities", "aria-label": "Search communities", autocomplete: "off" });
  search.addEventListener("input", () => { query = search.value; apply(); });
  search.addEventListener("keydown", (e) => e.stopPropagation());
  const sortSel = h("select", { "aria-label": "Sort communities" },
    ...([["default", "Your order"], ["name", "Name"], ["members", "Members"], ["role", "Your role"]] as const).map(([v, l]) => h("option", { value: v }, l)));
  sortSel.addEventListener("change", () => { prefs = { ...prefs, sort: sortSel.value as Sort }; savePrefs(); });
  const tog = (label: string, title: string, key: "ownedFirst" | "compact") => {
    const b = h("button", { type: "button", class: "rx-gl-tog", title, "aria-pressed": "false" }, label);
    b.addEventListener("click", () => { prefs = { ...prefs, [key]: !prefs[key] }; savePrefs(); });
    return b;
  };
  const ownedBtn = tog("Owned first", "Show the communities you own first", "ownedFirst");
  const compactBtn = tog("Compact", "Smaller rows", "compact");
  const count = h("span", { class: "rx-gl-count", "aria-live": "polite" });
  const bar = h("div", { id: "rx-gl-bar", "data-rx-row": "1" }, search, h("div", { class: "rx-gl-row" }, sortSel, ownedBtn, compactBtn), count);
  function placeBar() {
    if (!wantTools) return;
    // Roblox's list (2026-12-20): .groups-list-new > heading row, .groups-list-search (its own search box), .groups-list-items-container
    // (the scrolling part). The bar goes right above the scrolling part, so it is always in view; Roblox's search box makes ours redundant.
    const items = sidebar!.querySelector<HTMLElement>(".groups-list-items-container");
    const own = !!sidebar!.querySelector(".groups-list-search");
    search.hidden = own;
    if (items?.parentElement && items.parentElement !== sidebar) {
      if (bar.nextElementSibling !== items) items.before(bar);
      bar.style.position = "static";
      return;
    }
    if (bar.isConnected) return;
    const first = sidebar!.firstElementChild;
    if (first && first.id !== "rx-gx-leave" && !first.matches(ITEM) && !first.querySelector(ITEM)) first.after(bar); else sidebar!.prepend(bar);
  }

  function decorate(el: HTMLElement, id: number) {
    const g = info.get(id);
    el.dataset.rxGl = "1";
    let pin = el.querySelector<HTMLButtonElement>(":scope > .rx-gl-pin");
    if (!pin) {
      pin = h("button", { type: "button", class: "rx-gl-pin", "data-gid": String(id) }, "★");
      pin.addEventListener("click", (e) => { stop(e); prefs = togglePin(prefs, id); savePrefs(); });
      // keep focus where it is: moving it would close another row's quick links (:focus-within) and shift this row under the pointer
      // before mouseup, so the click would land on the row's link and open the community instead (found 2026-12-20)
      pin.addEventListener("mousedown", (e) => e.preventDefault());
      el.append(pin);
    }
    const on = prefs.pins.includes(id);
    pin.setAttribute("aria-pressed", String(on));
    pin.title = on ? "Unpin" : "Pin to the top";
    pin.setAttribute("aria-label", `${on ? "Unpin" : "Pin"} ${g?.name ?? "community"}`);
    if (!g) return;
    const host = el.querySelector<HTMLElement>(".group-list-item-info") ?? el;
    let meta = host.querySelector<HTMLElement>(":scope > .rx-gl-meta");
    if (!meta) {
      meta = h("span", { class: "rx-gl-meta" });
      // Roblox may already print the member count and "• Owned" ("16 members • Owned"): only add what the row lacks
      const txt = host.textContent ?? "";
      meta.dataset.members = /member/i.test(txt) ? "0" : "1";
      meta.dataset.owned = /\bOwned\b/i.test(txt) ? "1" : "0";
      host.append(meta);
    }
    const f = funds.get(id);
    const ownChip = g.owned && meta.dataset.owned !== "1"; // no "Owner" chip next to Roblox's own "Owned"
    const want = [g.owned ? (ownChip ? "Owner" : "") : g.role, meta.dataset.members === "1" ? `${shortCount(g.members)} members` : "", f != null ? `R$ ${f.toLocaleString("en-US")}` : ""].join("|");
    if (meta.dataset.v !== want) {
      meta.dataset.v = want;
      meta.replaceChildren(
        g.owned ? (ownChip ? h("span", { class: "rx-chip rx-gl-own", title: "You own this community" }, "Owner") : "") : g.role ? h("span", { class: "rx-chip", title: `Your role: ${g.role} (rank ${g.rank})` }, g.role) : "",
        meta.dataset.members === "1" ? h("span", { title: `${g.members.toLocaleString("en-US")} members` }, `${shortCount(g.members)} members`) : "",
        f != null ? h("span", { class: "rx-chip rx-gl-funds", title: "Community funds (only you see this)" }, `R$ ${f.toLocaleString("en-US")}`) : "");
    }
    if (g.owned && !host.querySelector(":scope > .rx-gl-links")) {
      host.append(h("div", { class: "rx-gl-links" }, ...quickLinks(id).map(([label, href]) => {
        const go = (e: Event) => { stop(e); location.assign(href); };
        return h("span", { role: "link", tabindex: "0", "data-href": href, onclick: go, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") go(e); } }, label);
      })));
    }
  }

  // ── folders + tools: one pass over Roblox's rows ──
  function folderRow(listEl: HTMLElement, r: Extract<Row, { kind: "folder" }>): HTMLElement {
    let el = folderEls.get(r.folder.id);
    if (!el) {
      el = h("div", { class: "groups-list-item rx-gx-folder", "data-rx-row": "1", "data-rx-folder": r.folder.id, draggable: "true", title: "Click to open or close. Double-click the name to rename." },
        h("span", { class: "rx-gx-chev" }), h("span", { class: "rx-gx-fname" }), h("span", { class: "content-muted text-caption-medium rx-gx-count" }),
        h("button", { type: "button", class: "rx-gx-x2", title: "Delete folder (communities stay in your list)" }, "×"));
      folderEls.set(r.folder.id, el);
    }
    if (el.parentElement !== listEl) listEl.append(el);
    const name = el.querySelector<HTMLElement>(".rx-gx-fname")!;
    if (!name.querySelector("input")) name.textContent = r.folder.name;
    el.querySelector<HTMLElement>(".rx-gx-count")!.textContent = String(r.count);
    el.toggleAttribute("data-open", r.folder.open);
    return el;
  }
  function addRow(listEl: HTMLElement): HTMLElement {
    let el = sidebar!.querySelector<HTMLElement>(".rx-gx-add");
    if (!el) el = h("div", { class: "groups-list-item rx-gx-add content-muted", "data-rx-row": "1", "data-rx-add": "1" }, h("span", { class: "rx-gx-fname" }, "+ New folder"), h("span", { class: "rx-gx-hint" }, "drag to reorder · ★ to pin"));
    if (el.parentElement !== listEl) listEl.append(el);
    const label = el.querySelector<HTMLElement>(".rx-gx-fname")!;
    if (!label.querySelector("input")) label.textContent = "+ New folder";
    el.style.order = "-1"; // first row of the list, so folders and ordering are easy to find (was last, under 40+ communities)
    return el;
  }
  function drawRows(listEl: HTMLElement, items: HTMLElement[]) {
    const byId = new Map<number, HTMLElement>();
    for (const el of items) { const id = itemId(el); if (id !== null && !byId.has(id)) byId.set(id, el); }
    const base = layoutOf(org, [...byId.keys()]);
    const drawn: Placed[] = wantTools ? arrange(base, info, prefs) : base;
    rows = drawn.map((r) => (r.kind === "item" ? { kind: "item", id: r.id, folder: r.folder } : r));
    const custom = wantFolders || (wantTools && !keepsOrder(prefs));   // only then is Roblox's own order changed
    if (custom) listEl.dataset.rxFlex = "1"; else delete listEl.dataset.rxFlex;
    const q = wantTools ? query.trim() : "";
    const hit = (id: number) => !q || matches(info.get(id)?.name ?? byId.get(id)?.textContent ?? "", q);
    const closed = new Set(org.folders.filter((f) => !f.open).map((f) => f.id));
    const live = new Set<string>();
    let shown = 0;
    drawn.forEach((r, i) => {
      if (r.kind === "folder") {
        live.add(r.folder.id);
        const el = folderRow(listEl, r);
        el.style.order = String(i);
        el.style.display = q && !r.folder.ids.some((id) => byId.has(id) && hit(id)) ? "none" : "";
        return;
      }
      const el = byId.get(r.id)!;
      el.style.order = custom ? String(i) : "";
      if (r.folder) el.dataset.rxFold = r.folder; else delete el.dataset.rxFold;
      if (r.pinned) el.dataset.rxPin = "1"; else delete el.dataset.rxPin;
      const visible = q ? hit(r.id) : !(r.folder && closed.has(r.folder));
      el.style.display = visible ? "" : "none";
      if (visible) shown++;
      if (wantFolders) { el.setAttribute("draggable", "true"); el.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown"); }
      if (wantTools) decorate(el, r.id);
    });
    for (const [id, el] of folderEls) if (!live.has(id)) { el.remove(); folderEls.delete(id); }
    if (wantFolders) addRow(listEl).style.display = q ? "none" : "";
    if (wantTools) {
      placeBar();
      if (document.activeElement !== search && search.value !== query) search.value = query;
      sortSel.value = prefs.sort;
      ownedBtn.setAttribute("aria-pressed", String(prefs.ownedFirst));
      compactBtn.setAttribute("aria-pressed", String(prefs.compact));
      sidebar!.toggleAttribute("data-rx-compact", prefs.compact);
      count.textContent = q ? `${shown} of ${byId.size} match` : "";
    }
  }

  // one observer on the sidebar only; it is paused while Roxtra edits the list, so it never reacts to its own changes
  let timer = 0;
  const obs = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(apply, 60); });
  function apply() {
    obs.disconnect();
    try {
      const all = [...sidebar!.querySelectorAll<HTMLElement>(ITEM)].filter((el) => !el.dataset.rxRow && !el.closest("[data-rx-row]"));
      // Roblox (2026-12-20) draws a one-row "Primary" list above "My Communities": arrange only the list holding the most rows
      // (a flex `order` only works among siblings), and leave the Primary row where Roblox put it.
      const count = new Map<HTMLElement, number>();
      for (const el of all) if (el.parentElement) count.set(el.parentElement, (count.get(el.parentElement) ?? 0) + 1);
      let listEl: HTMLElement | null = null;
      for (const [p, n] of count) if (!listEl || n >= count.get(listEl)!) listEl = p;
      listEl ??= sidebar!.querySelector<HTMLElement>(".groups-list-items-container");
      const items = all.filter((el) => el.parentElement === listEl);
      if (!listEl) return;
      if (wantFolders || wantTools) drawRows(listEl, items);
      if (wantPending) drawPending(listEl);
    } finally { obs.observe(sidebar!, { childList: true, subtree: true }); }
  }

  if (wantFolders) wireFolders();
  apply();

  function editName(host: HTMLElement, initial: string, done: (name: string | null) => void) {
    const box = host.querySelector<HTMLElement>(".rx-gx-fname")!;
    const input = h("input", { type: "text", class: "rx-gx-edit", maxlength: String(MAX_NAME), value: initial, placeholder: "Folder name" });
    let over = false;
    const end = (ok: boolean) => { if (over) return; over = true; const v = input.value; box.textContent = ""; done(ok ? v : null); };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); });
    input.addEventListener("blur", () => end(true));
    input.addEventListener("click", (e) => e.stopPropagation());
    box.textContent = "";
    box.append(input);
    input.focus(); input.select();
  }

  function wireFolders() {
    let drag: { kind: "item"; id: number } | { kind: "folder"; id: string } | null = null;
    let marked: HTMLElement | null = null;
    const mark = (el: HTMLElement | null, mode = "") => { if (marked && marked !== el) delete marked.dataset.rxDrop; marked = el; if (el) { if (mode) el.dataset.rxDrop = mode; else delete el.dataset.rxDrop; } };
    const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(`${ITEM}`) : null);
    type Info = { k: "folder"; folder: string } | { k: "add" } | { k: "item"; id: number | null };
    const info = (el: HTMLElement): Info => el.dataset.rxFolder ? { k: "folder", folder: el.dataset.rxFolder } : el.dataset.rxAdd ? { k: "add" } : { k: "item", id: itemId(el) };

    /** What dropping on `el` (at pointer height `y`) would do: the new Org and how to mark the row. null = not a drop target. */
    function planDrop(el: HTMLElement, y: number): { next: Org; mode: string } | null {
      if (!drag || !sidebar!.contains(el)) return null;
      const cur = rows.flatMap((x) => (x.kind === "item" ? [x.id] : []));   // what is drawn now, so unplaced rows are in the order
      const r = el.getBoundingClientRect();
      const upper = y < r.top + r.height / 2;
      const i = info(el);
      if (i.k === "add") return drag.kind === "item" ? { next: placeItem(org, drag.id, { folder: null }, cur), mode: "into" } : { next: placeFolder(org, drag.id, null, cur), mode: "into" };
      if (i.k === "folder") {
        if (drag.kind === "item") return { next: placeItem(org, drag.id, { folder: i.folder }, cur), mode: "into" };
        return { next: placeFolder(org, drag.id, i.folder, cur), mode: "before" };
      }
      const at = rows.findIndex((x) => x.kind === "item" && x.id === i.id);
      if (at < 0 || i.id === null) return null;
      const me = rows[at] as Extract<Row, { kind: "item" }>;
      if (drag.kind === "folder") return { next: placeFolder(org, drag.id, me.folder ?? me.id, cur), mode: "before" };
      if (upper) return { next: placeItem(org, drag.id, { folder: me.folder, before: me.id }, cur), mode: "before" };
      const nx = rows[at + 1];
      const before = !nx ? null : nx.kind === "folder" ? (me.folder ? null : nx.folder.id) : nx.folder === me.folder ? nx.id : null;
      return { next: placeItem(org, drag.id, { folder: me.folder, before }, cur), mode: "after" };
    }

    sidebar!.addEventListener("dragstart", (e) => {
      const el = rowOf(e.target);
      if (!el || el.dataset.rxAdd || !el.hasAttribute("draggable")) return;
      const i = info(el);
      drag = i.k === "folder" ? { kind: "folder", id: i.folder } : i.k === "item" && i.id !== null ? { kind: "item", id: i.id } : null;
      if (!drag) return;
      e.dataTransfer?.setData("text/plain", "roxtra-community-list");
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    });
    sidebar!.addEventListener("dragover", (e) => {
      const el = rowOf(e.target);
      const p = el ? planDrop(el, e.clientY) : null;
      if (!p) { mark(null); return; }
      e.preventDefault();
      mark(el, p.mode);
    });
    sidebar!.addEventListener("dragleave", (e) => { if (!sidebar!.contains(e.relatedTarget as Node | null)) mark(null); });
    sidebar!.addEventListener("dragend", () => { drag = null; mark(null); });
    sidebar!.addEventListener("drop", (e) => {
      const el = rowOf(e.target);
      const p = el ? planDrop(el, e.clientY) : null;
      mark(null);
      if (!p) { drag = null; return; }
      e.preventDefault();
      drag = null;
      org = p.next;
      save();
    });

    // Keyboard: Alt+Up / Alt+Down on a focused community moves it one place within its level (its folder, or the top level).
    sidebar!.addEventListener("keydown", (e) => {
      if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      const el = rowOf(e.target);
      const i = el ? info(el) : null;
      if (!el || !i || i.k !== "item" || i.id === null || !el.hasAttribute("draggable")) return;
      const me = rows.find((x): x is Extract<Row, { kind: "item" }> => x.kind === "item" && x.id === i.id);
      const pins = new Set(prefs.pins);
      if (!me || pins.has(me.id)) return;
      e.preventDefault();
      const level: (number | string)[] = rows.flatMap((x): (number | string)[] => (x.kind === "folder" ? (me.folder ? [] : [x.folder.id]) : x.folder === me.folder && !pins.has(x.id) ? [x.id] : []));
      const at = level.indexOf(me.id), to = at + (e.key === "ArrowUp" ? -1 : 1);
      if (at < 0 || to < 0 || to >= level.length) return;
      const before = e.key === "ArrowUp" ? level[to] : level[to + 1] ?? null;
      const cur = rows.flatMap((x) => (x.kind === "item" ? [x.id] : []));
      org = placeItem(org, me.id, { folder: me.folder, before }, cur);
      save();
      el.focus();
    });

    sidebar!.addEventListener("click", (e) => {
      const t = e.target as Element;
      const el = rowOf(t);
      if (!el) return;
      if (el.dataset.rxAdd) {
        if (el.querySelector("input")) return;
        editName(el, "", (name) => { if (name) { org = addFolder(org, name, newFolderId(org)); save(); } else { el.querySelector<HTMLElement>(".rx-gx-fname")!.textContent = "+ New folder"; } });
        return;
      }
      const fid = el.dataset.rxFolder;
      if (!fid) return;
      if (t.closest(".rx-gx-x2")) { org = removeFolder(org, fid); save(); return; }
      if (t.closest("input")) return;
      org = toggleFolder(org, fid); save();
    });
    sidebar!.addEventListener("dblclick", (e) => {
      const t = e.target as Element;
      const el = rowOf(t);
      const fid = el?.dataset.rxFolder;
      if (!el || !fid || !t.closest(".rx-gx-fname") || t.closest("input")) return;
      const cur = org.folders.find((f) => f.id === fid)?.name ?? "";
      editName(el, cur, (name) => { if (name) org = renameFolder(org, fid, name); save(); });
    });
  }
}
