// Game-page extras on /games/*: Subplaces tab, local bookmarks, badge sort / earned date / ownership,
// bot detector chip, friends who played. Everything is lazy: nothing is fetched until its UI is used or on screen.
// Adapted from RoValra (GPL-3.0) content/features/games/tab/Subplaces.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/gameBookmarks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeEarnedDate.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeOwnership.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeSort.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/about/botDetector.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/friendsPlayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settings";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, getAuthedUserId, getServers } from "../shared/api";
import * as G from "../shared/gameextras";

const CSS = `
#rx-gx{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px;position:relative}
#rx-gx:empty{display:none}
.rx-gx-btn,.rx-gx-chip{font:600 13px system-ui,sans-serif;color:var(--color-content-default,#333);background:var(--color-surface-200,#eee);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:999px;padding:5px 12px;cursor:pointer;text-decoration:none!important;display:inline-flex;align-items:center;gap:6px;line-height:1.2}
.rx-gx-btn:hover,.rx-gx-chip:hover{border-color:var(--color-selection-start,#335fff)}
.rx-gx-btn.on{border-color:var(--color-selection-start,#335fff);color:var(--color-selection-start,#335fff)}
.rx-gx-chip.static{cursor:default}
.rx-gx-chip.warn-some{background:rgba(201,138,0,.16);border-color:#c98a00}
.rx-gx-chip.warn-lots{background:rgba(214,69,61,.16);border-color:#d6453d}
.rx-gx-chip img{width:20px;height:20px;border-radius:50%;margin-left:-6px;border:1px solid var(--color-surface-100,#fff);background:var(--color-surface-300,#ccc)}
.rx-gx-chip img:first-of-type{margin-left:0}
.rx-gx-pop{position:absolute;z-index:1000;top:100%;left:0;margin-top:6px;width:300px;max-width:92vw;padding:12px;border-radius:12px;background:var(--color-surface-100,#fff);color:var(--color-content-default,#333);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));box-shadow:0 8px 28px rgba(0,0,0,.3)}
.rx-gx-pop h4,.rx-gx-modal h3{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--color-content-emphasis,inherit)}
.rx-gx-pop label{display:flex;gap:8px;align-items:center;padding:3px 0;font-size:13px;cursor:pointer}
.rx-gx-pop label span{flex:1}
.rx-gx-pop .rx-x,.rx-gx-modal .rx-x{background:none;border:0;color:inherit;opacity:.6;cursor:pointer;font-size:15px;padding:0 4px}
.rx-gx-pop .rx-x:hover{opacity:1;color:#d6453d}
.rx-gx-pop .rx-row2{display:flex;gap:6px;margin-top:8px}
.rx-gx-pop input[type=text],.rx-gx-sub input[type=search]{flex:1;min-width:0;font:13px system-ui,sans-serif;padding:5px 8px;border-radius:8px;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));background:var(--color-surface-200,#fff);color:inherit}
.rx-gx-act{font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#eee);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:5px 12px;cursor:pointer}
.rx-gx-act.primary{background:var(--color-selection-start,#335fff);border-color:transparent;color:#fff}
.rx-gx-act.danger{color:#d6453d}
.rx-gx-act:disabled{opacity:.5;cursor:default}
.rx-gx-bg{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}
.rx-gx-modal{width:min(600px,calc(100% - 24px));max-height:82vh;overflow:auto;border-radius:14px;padding:16px;background:var(--color-surface-100,#fff);color:var(--color-content-default,#333);box-shadow:0 10px 40px rgba(0,0,0,.45)}
.rx-gx-modal .rx-top{display:flex;align-items:center;gap:8px}.rx-gx-modal .rx-top h3{flex:1;margin:0}
.rx-gx-cats{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}
.rx-gx-cats button{font:600 12px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#eee);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:999px;padding:3px 10px;cursor:pointer}
.rx-gx-cats button.on{background:var(--color-selection-start,#335fff);color:#fff;border-color:transparent}
.rx-gx-li{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.2))}
.rx-gx-li img,.rx-gx-li .ph{width:48px;height:48px;border-radius:8px;object-fit:cover;background:var(--color-surface-300,#ccc);flex:none}
.rx-gx-li .tx{flex:1;min-width:0}.rx-gx-li .tx a{font-weight:700;color:var(--color-content-emphasis,inherit);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-gx-li .tx small,.rx-gx-msg{opacity:.7;font-size:12px}
.rx-gx-msg{padding:14px 0;font-size:13px}
.rx-gx-sub{padding:6px 0}
.rx-gx-sub .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.rx-gx-sub select{font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:5px 8px}
.rx-gx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.rx-gx-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:12px;background:var(--color-surface-200,#f2f2f2);text-decoration:none!important;color:inherit}
.rx-gx-card:hover{outline:1px solid var(--color-selection-start,#335fff)}
.rx-gx-card img,.rx-gx-card .ph{width:60px;height:60px;border-radius:10px;object-fit:cover;background:var(--color-surface-300,#ccc);flex:none}
.rx-gx-card .nm{font-weight:700;color:var(--color-content-emphasis,inherit);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.rx-gx-card small{display:block;opacity:.7;font-size:12px;margin-top:2px}
.rx-gx-more{text-align:center;margin-top:12px}
.game-badges-list .container-header.rx-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.game-badges-list .rx-bsort{font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:4px 8px}
.game-badges-list.rx-sorted > :not(.container-header):not(.rx-sorted-list):not(.rx-bmore){display:none}
.game-badges-list:not(.rx-sorted) > ul.rx-sorted-list,.game-badges-list:not(.rx-sorted) > .rx-bmore{display:none}
.game-badges-list .rx-bmore{margin:10px 0;text-align:center}
.rx-badge-line{font-size:12px;margin-top:3px;opacity:.85}
.rx-badge-line b{font-weight:700}
.rx-badge-unowned .badge-image,.rx-badge-unowned .badge-data-container{opacity:.45}
.rx-badge-unowned .badge-image:hover,.rx-badge-unowned .badge-data-container:hover{opacity:.9}
`;

const placeId = G.placeIdFromPath(location.pathname) ?? 0;
type Ctx = { placeId: number; universeId: number; rootPlaceId: number; name: string };
const fmtDate = (iso: string) => {
  const t = new Date(iso);
  return Number.isFinite(t.getTime()) ? t.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
};
const fmtNum = (n: number) => n.toLocaleString();

function readCtx(): Ctx | null {
  const m = document.getElementById("game-detail-meta-data");
  const universeId = G.positiveId(m?.dataset.universeId);
  const rootPlaceId = G.positiveId(m?.dataset.rootPlaceId) ?? placeId;
  if (!m || !universeId) return null;
  return { placeId, universeId, rootPlaceId, name: m.dataset.placeName ?? "" };
}

// ── shared UI ────────────────────────────────────────────────────────────────
let stripP: Promise<HTMLElement | null> | undefined;
/** One strip above the tabs holds every chip/button this bundle adds. */
function getStrip(): Promise<HTMLElement | null> {
  stripP ??= (async () => {
    const tabs = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
    if (!tabs) return null;
    const host = tabs.closest<HTMLElement>(".rbx-tabs-horizontal") ?? tabs.parentElement;
    if (!host) return null;
    const strip = h("div", { id: "rx-gx" });
    host.before(strip);
    return strip;
  })();
  return stripP;
}
/** Insert `el` into the strip keeping `order` (lower = earlier). */
function addToStrip(strip: HTMLElement, order: number, el: HTMLElement) {
  el.dataset.rxOrder = String(order);
  const next = [...strip.children].find((c) => Number((c as HTMLElement).dataset.rxOrder ?? 0) > order);
  next ? next.before(el) : strip.append(el);
}

function openModal(title: string, body: Node): () => void {
  const close = () => { bg.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const x = h("button", { class: "rx-x", "aria-label": "Close", onclick: close }, "✕");
  const bg = h("div", { class: "rx-gx-bg", onmousedown: (e: Event) => { if (e.target === bg) close(); } },
    h("div", { class: "rx-gx-modal", role: "dialog", "aria-label": title }, h("div", { class: "rx-top" }, h("h3", null, title), x), body));
  document.addEventListener("keydown", onKey);
  document.body.append(bg);
  x.focus();
  return close;
}

type Thumbs = { data: { targetId: number; state: string; imageUrl: string | null }[] };
async function thumbMap(url: string): Promise<Map<number, string>> {
  const r = await rbx<Thumbs>(url, { ttl: 300_000 }).catch(() => ({ data: [] } as Thumbs));
  const m = new Map<number, string>();
  for (const d of r.data) if (d.state === "Completed" && d.imageUrl) m.set(d.targetId, d.imageUrl);
  return m;
}
const img = (src: string | undefined) => (src ? h("img", { src, alt: "", loading: "lazy" }) : h("div", { class: "ph" }));

let uidP: Promise<number | null> | undefined;
/** Signed-in user id: the page's own <meta name="user-data"> first, the API only if the page has no such tag. */
function userId(): Promise<number | null> {
  uidP ??= (async () => {
    const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
    if (meta) return G.positiveId(meta.dataset.userid);
    try { if (sessionStorage.getItem("rx.noUser") === "1") return null; } catch { /* ignore */ }
    try { return G.positiveId(await getAuthedUserId()); }
    catch { try { sessionStorage.setItem("rx.noUser", "1"); } catch { /* ignore */ } return null; }
  })();
  return uidP;
}

/** Run `fn` once, when `el` first becomes visible on screen. */
function whenVisible(el: Element, fn: () => void) {
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } });
  io.observe(el);
}

// ── 1. Subplaces ─────────────────────────────────────────────────────────────
const PAGE = 12;

async function fetchPlaces(universeId: number): Promise<G.Place[]> {
  const all: unknown[] = [];
  let cursor = "";
  for (let i = 0; i < 20; i++) {
    const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(
      `https://develop.roblox.com/v2/universes/${universeId}/places?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
    all.push(...(r.data ?? []));
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
  }
  return G.normalizePlaces(all);
}

async function setupSubplaces(ctx: Ctx) {
  const tabs = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  const content = await waitFor<HTMLElement>(".tab-content.rbx-tab-content", 20000);
  if (!tabs || !content || document.getElementById("tab-rx-subplaces")) return;

  const li = h("li", { id: "tab-rx-subplaces", class: "rbx-tab tab-rx-subplaces" },
    h("a", { class: "rbx-tab-heading", href: "#!/subplaces" }, h("span", { class: "text-lead" }, "Subplaces")));
  const pane = h("div", { id: "rx-subplaces", class: "tab-pane rx-subplaces" });
  // 4 tabs instead of 3: let them share the row instead of wrapping onto a second line
  tabs.style.display = "flex"; tabs.style.flexWrap = "nowrap";
  tabs.append(li);
  for (const t of tabs.querySelectorAll<HTMLElement>(":scope > li")) Object.assign(t.style, { width: "auto", flex: "1 1 auto", float: "none", minWidth: "0" });
  content.append(pane);

  let loaded = false;
  const activate = () => {
    for (const e of document.querySelectorAll("#horizontal-tabs > li.active, .tab-content.rbx-tab-content > .tab-pane.active")) e.classList.remove("active");
    li.classList.add("active"); pane.classList.add("active");
    void load();
  };
  li.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); activate(); if (location.hash !== "#!/subplaces") location.hash = "#!/subplaces"; });
  // another tab clicked: make sure ours lets go even if Roblox's handler does not know about it
  tabs.addEventListener("click", (e) => {
    const t = (e.target as Element).closest("li");
    if (t && t !== li) { li.classList.remove("active"); pane.classList.remove("active"); }
  });
  window.addEventListener("hashchange", () => { if (location.hash === "#!/subplaces") activate(); });
  if (location.hash === "#!/subplaces") setTimeout(activate, 300);

  async function load() {
    if (loaded) return;
    loaded = true;
    pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "Loading subplaces…"));
    try {
      render(await fetchPlaces(ctx.universeId));
    } catch {
      loaded = false;
      pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "Couldn't load subplaces. ", h("button", { class: "rx-gx-act", onclick: () => void load() }, "Retry")));
    }
  }

  function render(places: G.Place[]) {
    if (!places.length) { pane.replaceChildren(h("div", { class: "rx-gx-msg" }, "This experience has no places.")); return; }
    let sort: G.PlaceSort = "default", order: G.Order = "desc", shown = 0, view: G.Place[] = [], term = "";
    const grid = h("div", { class: "rx-gx-grid" });
    const status = h("span", { class: "rx-gx-msg", style: { padding: "0" } });
    const more = h("button", { class: "rx-gx-act", onclick: () => void next() }, "Load more");
    const sel = (opts: [string, string][], on: (v: string) => void) =>
      h("select", { onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, opts.map(([v, l]) => h("option", { value: v }, l)));
    const search = h("input", { type: "search", placeholder: "Search subplaces", "aria-label": "Search subplaces", oninput: (e: Event) => { term = (e.target as HTMLInputElement).value; reset(); } });
    const bar = h("div", { class: "bar" },
      sel([["default", "Main place first"], ["updated", "Last updated"], ["created", "Created"], ["name", "Name"]], (v) => { sort = v as G.PlaceSort; reset(); }),
      sel([["desc", "Descending"], ["asc", "Ascending"]], (v) => { order = v as G.Order; reset(); }),
      search, status);
    pane.replaceChildren(h("div", { class: "rx-gx-sub" }, bar, grid, h("div", { class: "rx-gx-more" }, more)));

    function reset() {
      view = G.filterPlaces(G.sortPlaces(places, sort, order), term);
      shown = 0; grid.replaceChildren();
      if (!view.length) { status.textContent = "No matching subplaces."; more.style.display = "none"; return; }
      void next();
    }
    async function next() {
      const slice = view.slice(shown, shown + PAGE);
      shown += slice.length;
      more.style.display = shown < view.length ? "" : "none";
      status.textContent = `${view.length} place${view.length === 1 ? "" : "s"}${term ? " match" : ""}`;
      const ids = slice.map((p) => p.id);
      const cards = slice.map((p) => {
        const meta = h("small", null, [p.isRootPlace ? "Main place" : "Subplace", p.updated ? ` · Updated ${fmtDate(p.updated)}` : ""].join(""));
        const icon = h("div", { class: "ph" });
        const card = h("a", { class: "rx-gx-card", href: `https://www.roblox.com/games/${p.id}` }, icon, h("div", null, h("div", { class: "nm" }, p.name), meta));
        grid.append(card);
        return { p, icon, meta };
      });
      const [icons, versions] = await Promise.all([
        thumbMap(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=false`),
        rbx<{ results?: { assetId: number; versionNumber: number }[] }>("https://develop.roblox.com/v1/assets/latest-versions",
          { method: "POST", body: { assetIds: ids, versionStatus: "Published" }, ttl: 300_000, retry429: false }).catch(() => null),
      ]);
      const ver = new Map((versions?.results ?? []).map((r) => [r.assetId, r.versionNumber]));
      for (const c of cards) {
        const src = icons.get(c.p.id);
        if (src) c.icon.replaceWith(img(src));
        const v = ver.get(c.p.id);
        if (v) c.meta.textContent += ` · v${fmtNum(v)}`;
      }
    }
    reset();
  }
}

/** On a subplace page: say so, and link to the main place. Uses only the page's own metadata (no request). */
function subplaceNotice(strip: HTMLElement, ctx: Ctx) {
  if (ctx.rootPlaceId === ctx.placeId) return;
  addToStrip(strip, 0, h("a", { class: "rx-gx-chip", id: "rx-gx-subplace", href: `https://www.roblox.com/games/${ctx.rootPlaceId}`,
    title: "This page is a subplace (not the main place) of the experience. Open the main place." }, "Subplace · open main place"));
}

// ── 2. Bookmarks (local only: chrome.storage.local, no sync, no background) ─────
let bm = G.normalizeBookmarks();
const bmListeners = new Set<() => void>();
async function bmLoad() {
  const got = await chrome.storage.local.get(G.BOOKMARKS_KEY);
  bm = G.normalizeBookmarks(got[G.BOOKMARKS_KEY]);
}
async function bmApply(op: G.BookmarkOp) {
  const got = await chrome.storage.local.get(G.BOOKMARKS_KEY);
  const next = G.applyBookmarkOp(got[G.BOOKMARKS_KEY], op);
  await chrome.storage.local.set({ [G.BOOKMARKS_KEY]: next });
  bm = next;
  bmListeners.forEach((f) => f());
}

async function setupBookmarks(strip: HTMLElement, ctx: Ctx) {
  await bmLoad();
  const saveBtn = h("button", { class: "rx-gx-btn", id: "rx-gx-bm", "aria-haspopup": "dialog" });
  const listBtn = h("button", { class: "rx-gx-btn", id: "rx-gx-bmlist", title: "Open your bookmarked games" });
  const isSaved = () => !!bm.bookmarks[ctx.universeId];
  const refresh = () => {
    saveBtn.textContent = isSaved() ? "★ Bookmarked" : "☆ Bookmark";
    saveBtn.classList.toggle("on", isSaved());
    saveBtn.setAttribute("aria-pressed", String(isSaved()));
    listBtn.textContent = `Bookmarks (${Object.keys(bm.bookmarks).length})`;
  };
  bmListeners.add(refresh); refresh();
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && c[G.BOOKMARKS_KEY]) { bm = G.normalizeBookmarks(c[G.BOOKMARKS_KEY].newValue); bmListeners.forEach((f) => f()); }
  });

  let pop: HTMLElement | null = null;
  const closePop = () => { pop?.remove(); pop = null; document.removeEventListener("mousedown", outside, true); document.removeEventListener("keydown", esc, true); };
  const outside = (e: Event) => { if (pop && !pop.contains(e.target as Node) && e.target !== saveBtn) closePop(); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") closePop(); };

  function openPicker() {
    closePop();
    const selected = new Set(bm.bookmarks[ctx.universeId]?.categoryIds ?? [G.DEFAULT_CATEGORY_ID]);
    const err = h("div", { class: "rx-gx-msg", role: "alert", style: { padding: "4px 0", color: "#d6453d" } });
    const cats = h("div");
    const newName = h("input", { type: "text", maxlength: "60", placeholder: "New category", "aria-label": "New category name" });
    const drawCats = () => cats.replaceChildren(...bm.categories.map((c) => {
      const cb = h("input", { type: "checkbox", checked: selected.has(c.id), onchange: () => (cb.checked ? selected.add(c.id) : selected.delete(c.id)) });
      const kids: (Node | string)[] = [cb, h("span", null, c.id === G.DEFAULT_CATEGORY_ID ? "Uncategorized" : c.name)];
      if (c.id !== G.DEFAULT_CATEGORY_ID) kids.push(h("button", { class: "rx-x", type: "button", title: `Delete category "${c.name}"`, "aria-label": `Delete category ${c.name}`, onclick: async (e: Event) => {
        e.preventDefault();
        if (!confirm(`Delete the category "${c.name}"? Games in it move to Uncategorized (they are not removed).`)) return;
        try { await bmApply({ type: "deleteCategory", categoryId: c.id }); selected.delete(c.id); drawCats(); } catch { err.textContent = "Couldn't delete the category."; }
      } }, "✕"));
      return h("label", null, ...kids);
    }));
    const base = { universeId: ctx.universeId, rootPlaceId: ctx.rootPlaceId, name: ctx.name };
    const run = async (op: G.BookmarkOp, close = true) => { try { await bmApply(op); if (close) closePop(); else drawCats(); } catch { err.textContent = "Couldn't save the bookmark."; } };
    drawCats();
    const addCat = h("button", { class: "rx-gx-act", type: "button", onclick: () => {
      const name = newName.value.trim();
      if (!name) return;
      run({ type: "save", ...base, categoryIds: [...selected], newCategory: name }, false).then(() => {
        const made = bm.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
        if (made) selected.add(made.id);
        newName.value = ""; drawCats();
      });
    } }, "Add");
    pop = h("div", { class: "rx-gx-pop", role: "dialog", "aria-label": "Bookmark this game" },
      h("h4", null, "Bookmark this game"), cats, h("div", { class: "rx-row2" }, newName, addCat), err,
      h("div", { class: "rx-row2" },
        h("button", { class: "rx-gx-act primary", onclick: () => void run({ type: "save", ...base, categoryIds: [...selected] }) }, "Save"),
        isSaved() ? h("button", { class: "rx-gx-act danger", onclick: () => void run({ type: "remove", universeId: ctx.universeId }) }, "Remove") : null,
        h("button", { class: "rx-gx-act", onclick: closePop }, "Cancel")));
    strip.append(pop);
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("keydown", esc, true);
    pop.querySelector<HTMLElement>("button.primary")?.focus();
  }
  saveBtn.addEventListener("click", () => (pop ? closePop() : openPicker()));
  listBtn.addEventListener("click", () => openBookmarkList(ctx));
  addToStrip(strip, 10, saveBtn);
  addToStrip(strip, 11, listBtn);
}

function openBookmarkList(ctx: Ctx) {
  let cat: string | null = null;
  const body = h("div");
  const names = new Map<number, string>();
  const icons = new Map<number, string>();
  const draw = () => {
    const items = G.listBookmarks(bm, cat);
    const chips = h("div", { class: "rx-gx-cats" }, [{ id: null as string | null, name: "All" }, ...bm.categories].map((c) =>
      h("button", { class: c.id === cat ? "on" : "", onclick: () => { cat = c.id; draw(); } }, c.id === G.DEFAULT_CATEGORY_ID ? "Uncategorized" : c.name)));
    const rows = items.map((b) => {
      const label = (b.name || names.get(b.universeId) || `Game ${b.universeId}`);
      const cn = b.categoryIds.map((id) => bm.categories.find((c) => c.id === id)?.name).filter((n) => n && n !== "Uncategorized").join(", ");
      return h("div", { class: "rx-gx-li", "data-universe": b.universeId },
        img(icons.get(b.universeId)),
        h("div", { class: "tx" }, h("a", { href: `https://www.roblox.com/games/${b.rootPlaceId}` }, label),
          h("small", null, [b.universeId === ctx.universeId ? "This game" : "", cn, b.addedAt ? `Saved ${fmtDate(new Date(b.addedAt).toISOString())}` : ""].filter(Boolean).join(" · "))),
        h("button", { class: "rx-gx-act danger", onclick: async () => { await bmApply({ type: "remove", universeId: b.universeId }).catch(() => {}); draw(); } }, "Remove"));
    });
    body.replaceChildren(chips, ...(rows.length ? rows : [h("div", { class: "rx-gx-msg" }, Object.keys(bm.bookmarks).length ? "Nothing in this category." : "No bookmarks yet. Use “Bookmark” on a game page.")]));
  };
  draw();
  openModal("Bookmarked games", body);
  // fill in icons (and names saved before names were stored) with one request each, only for what is listed
  const ids = Object.keys(bm.bookmarks).map(Number).slice(0, 100);
  if (!ids.length) return;
  void thumbMap(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=false`).then((m) => { m.forEach((v, k) => icons.set(k, v)); draw(); });
  if (ids.some((id) => !bm.bookmarks[id].name)) {
    void rbx<{ data?: { id: number; name: string }[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 300_000 })
      .then((r) => { for (const g of r.data ?? []) names.set(g.id, g.name); draw(); }).catch(() => {});
  }
}

// ── 3. Badges: sort, earned date, ownership ───────────────────────────────────
const awarded = new Map<number, string | null>(); // badgeId -> date, null = confirmed not owned
async function fetchAwarded(uid: number, ids: number[]) {
  const need = ids.filter((id) => !awarded.has(id));
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const r = await rbx<unknown>(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${chunk.join(",")}`, { ttl: 300_000, retry429: false }).catch(() => null);
    const map = G.parseAwardedDates(r);
    if (!map) continue; // failed or unexpected shape: leave unknown, never claim "not owned"
    for (const id of chunk) awarded.set(id, map.get(id) ?? null);
  }
}

async function setupBadges(s: Settings, ctx: Ctx) {
  const first = await waitFor(".game-badges-list .stack-row.badge-row", 20000);
  const found = first?.closest<HTMLElement>(".game-badges-list");
  if (!found) return;
  const box: HTMLElement = found;

  const decorate = async () => {
    const rows = [...box.querySelectorAll<HTMLElement>(".stack-row.badge-row")].filter((r) => !r.dataset.rxDec);
    if (!rows.length || (!s["games.badgeDate"] && !s["games.badgeOwnership"])) return;
    const uid = await userId();
    if (!uid) return;
    const idOf = (r: HTMLElement) => G.badgeIdFromHref(r.querySelector<HTMLAnchorElement>('a[href*="/badges/"]')?.href ?? "");
    await fetchAwarded(uid, [...new Set(rows.map(idOf).filter((x): x is number => !!x))]);
    for (const r of rows) {
      const id = idOf(r);
      if (!id || !awarded.has(id)) continue;
      r.dataset.rxDec = "1";
      const date = awarded.get(id);
      if (s["games.badgeOwnership"]) r.classList.toggle("rx-badge-unowned", date === null);
      if (s["games.badgeDate"] && date) {
        r.querySelector(".rx-badge-earned")?.remove();
        r.querySelector(".badge-data-container")?.append(h("div", { class: "rx-badge-line rx-badge-earned", title: new Date(date).toLocaleString() }, "You earned this: ", h("b", null, fmtDate(date))));
      }
    }
  };
  // Roblox appends rows when "show more" is used: decorate those too (one observer on this list only, debounced)
  let t = 0;
  const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => void decorate(), 250); });
  mo.observe(box, { childList: true, subtree: true });
  void decorate();

  if (!s["games.badgeSort"]) return;
  const header = box.querySelector<HTMLElement>(".container-header");
  if (!header) return;
  header.classList.add("rx-hdr");
  const list = h("ul", { class: "stack-list rx-sorted-list" });
  const more = h("button", { class: "rx-gx-act", style: { display: "none" } }, "Show more");
  box.append(list, h("div", { class: "rx-bmore" }, more));
  let sort: G.BadgeSort = "default";
  try { const v = localStorage.getItem("rx.badgeSort") as G.BadgeSort | null; if (v && G.BADGE_SORTS.some((x) => x.value === v)) sort = v; } catch { /* ignore */ }
  let all: G.BadgeInfo[] | null = null, sorted: G.BadgeInfo[] = [], shown = 0, token = 0;

  const sel = h("select", { class: "rx-bsort", "aria-label": "Sort badges", title: "Sort badges (Roxtra)", onchange: () => {
    sort = sel.value as G.BadgeSort;
    try { localStorage.setItem("rx.badgeSort", sort); } catch { /* ignore */ }
    void apply();
  } }, G.BADGE_SORTS.map((o) => h("option", { value: o.value, selected: o.value === sort }, o.label)));
  header.append(sel);

  async function apply() {
    const my = ++token;
    if (sort === "default") { box.classList.remove("rx-sorted"); return; }
    try {
      if (!all) {
        const rows: unknown[] = [];
        let cursor = "";
        for (let i = 0; i < 10; i++) {
          const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(
            `https://badges.roblox.com/v1/universes/${ctx.universeId}/badges?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
          rows.push(...(r.data ?? []));
          cursor = r.nextPageCursor ?? "";
          if (!cursor) break;
        }
        all = G.normalizeBadges(rows);
      }
    } catch { return; }
    if (my !== token) return;
    sorted = G.sortBadges(all, sort);
    shown = 0; list.replaceChildren();
    box.classList.add("rx-sorted");
    await page(my);
  }
  async function page(my: number) {
    const slice = sorted.slice(shown, shown + 15);
    shown += slice.length;
    more.style.display = shown < sorted.length ? "" : "none";
    const icons = await thumbMap(`https://thumbnails.roblox.com/v1/badges/icons?badgeIds=${slice.map((b) => b.id).join(",")}&size=150x150&format=Webp&isCircular=false`);
    if (my !== token) return;
    const dateField = sort === "updated" ? "updated" : sort === "newest" || sort === "oldest" ? "created" : null;
    for (const b of slice) {
      const stat = (label: string, v: string) => h("li", null, h("div", { class: "text-label" }, label), h("div", { class: "font-header-2 badge-stats-info" }, v));
      list.append(h("li", { class: "stack-row badge-row" },
        h("div", { class: "badge-image" }, h("a", { href: `https://www.roblox.com/badges/${b.id}` }, h("span", { class: "thumbnail-2d-container badge-image-container" }, img(icons.get(b.id))))),
        h("div", { class: "badge-content" },
          h("div", { class: "badge-data-container" }, h("div", { class: "font-header-2 badge-name" }, b.name), h("p", { class: "para-overflow" }, b.description),
            dateField && b[dateField] ? h("div", { class: "rx-badge-line" }, `${dateField === "updated" ? "Updated" : "Created"}: `, h("b", null, fmtDate(b[dateField]))) : null),
          h("ul", { class: "badge-stats-container" }, stat("Rarity", `${b.winRate.toFixed(1)}%`), stat("Won Yesterday", fmtNum(b.pastDay)), stat("Won Ever", fmtNum(b.awarded))))));
    }
  }
  more.addEventListener("click", () => void page(token));
  if (sort !== "default") void apply();
}

// ── 4. Bot / ghost game detector ──────────────────────────────────────────────
const BOT_CACHE_MS = 30 * 60_000;

async function headshots(tokens: string[]): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(tokens.length).fill(null);
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const r = await rbx<{ data?: { requestId?: string; state?: string; imageUrl?: string | null }[] }>("https://thumbnails.roblox.com/v1/batch", {
      method: "POST", ttl: 0, retry429: false,
      body: chunk.map((token, k) => ({ requestId: String(i + k), token, type: "AvatarHeadshot", size: "48x48", format: "Png", isCircular: false })),
    }).catch(() => null);
    for (const d of r?.data ?? []) {
      const idx = Number(d.requestId);
      if (Number.isInteger(idx) && d.state === "Completed" && d.imageUrl) out[idx] = d.imageUrl;
    }
  }
  return out;
}

let canvas: CanvasRenderingContext2D | null = null;
function hashImage(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const im = new Image();
    const timer = setTimeout(() => resolve(null), 8000);
    im.crossOrigin = "anonymous";
    im.onload = () => {
      clearTimeout(timer);
      try {
        if (!canvas) { const c = document.createElement("canvas"); c.width = c.height = 8; canvas = c.getContext("2d", { willReadFrequently: true }); }
        canvas!.drawImage(im, 0, 0, 8, 8);
        const d = canvas!.getImageData(0, 0, 8, 8).data;
        const gray: number[] = [];
        for (let i = 0; i < d.length; i += 4) gray.push((d[i] + d[i + 1] + d[i + 2]) / 3);
        resolve(G.aHash(gray));
      } catch { resolve(null); }
    };
    im.onerror = () => { clearTimeout(timer); resolve(null); };
    im.src = url;
  });
}

async function scanBots(): Promise<G.BotScore> {
  const key = `rx.bot.${placeId}`;
  try {
    const hit = JSON.parse(localStorage.getItem(key) ?? "null") as { t: number; s: G.BotScore } | null;
    // "no verdict" (e.g. signed out: no player tokens) is only remembered briefly so signing in is picked up quickly
    if (hit && Date.now() - hit.t < (hit.s.level === "unknown" ? 5 * 60_000 : BOT_CACHE_MS)) return hit.s;
  } catch { /* ignore */ }
  // same URL as the server browser's "most players" call, so api.ts serves both from one request
  const r = (await getServers(placeId, "Desc")) as unknown as { data?: { playerTokens?: string[] }[] };
  const tokens: string[] = [];
  for (const sv of (r.data ?? []).slice(0, 50)) tokens.push(...(sv.playerTokens ?? []).slice(0, 5));
  if (tokens.length < G.BOT_MIN_SAMPLE) return remember(key, { sampled: tokens.length, bots: 0, pct: 0, level: "unknown" });
  const urls = await headshots(tokens);
  const hashes: (string | null)[] = new Array(urls.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < urls.length) { const i = next++; if (urls[i]) hashes[i] = await hashImage(urls[i]!); }
  }));
  return remember(key, G.scoreBots(hashes));
}
function remember(key: string, s: G.BotScore): G.BotScore {
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), s })); } catch { /* ignore */ }
  return s;
}

function setupBotChip(strip: HTMLElement) {
  whenVisible(document.getElementById("horizontal-tabs") ?? strip, async () => {
    let s: G.BotScore;
    try { s = await scanBots(); } catch { strip.dataset.rxBot = "error"; return; }
    strip.dataset.rxBot = `${s.level}:${s.sampled}:${Math.round(s.pct)}`;
    if (s.level !== "some" && s.level !== "lots") return;
    addToStrip(strip, 30, h("span", { class: `rx-gx-chip static warn-${s.level}`, id: "rx-gx-bots",
      title: `Roxtra looked at ${s.sampled} players in the fullest servers and ${s.bots} (${Math.round(s.pct)}%) have an almost identical avatar headshot to another player in the same group. That is a common sign of bots or fake players, but it is only a guess.` },
      s.level === "lots" ? `Lots of possible bots (${Math.round(s.pct)}%)` : `Some possible bots (${Math.round(s.pct)}%)`));
  });
}

// ── 5. Friends who played ─────────────────────────────────────────────────────
function setupFriendsPlayed(strip: HTMLElement, ctx: Ctx) {
  whenVisible(document.getElementById("horizontal-tabs") ?? strip, async () => {
    const uid = await userId();
    if (!uid) return;
    let rows: G.FriendPlayed[];
    try {
      const res = await fetch(`https://friends.roblox.com/v1/users/${uid}/friendsWhoPlayed`, { credentials: "include", headers: { "Roblox-Universe-Id": String(ctx.universeId) } });
      if (!res.ok) return;
      rows = G.normalizeFriendsPlayed(await res.json());
    } catch { return; }
    if (!rows.length) return;
    const ids = rows.slice(0, 100).map((r) => r.id);
    const [heads, users] = await Promise.all([
      thumbMap(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=true`),
      rbx<{ data?: { id: number; name: string; displayName: string }[] }>("https://users.roblox.com/v1/users", { method: "POST", body: { userIds: ids, excludeBannedUsers: false }, ttl: 300_000 }).catch(() => null),
    ]);
    const names = new Map((users?.data ?? []).map((u) => [u.id, u]));
    const chip = h("button", { class: "rx-gx-chip", id: "rx-gx-friends", title: "Friends of yours who have played this experience" },
      ...rows.slice(0, 3).map((r) => (heads.get(r.id) ? h("img", { src: heads.get(r.id)!, alt: "" }) : null)),
      `${rows.length} friend${rows.length === 1 ? "" : "s"} played`);
    chip.addEventListener("click", () => {
      openModal(`${rows.length} friend${rows.length === 1 ? "" : "s"} played this`, h("div", null, rows.map((r) => {
        const u = names.get(r.id);
        return h("div", { class: "rx-gx-li" }, img(heads.get(r.id)),
          h("div", { class: "tx" }, h("a", { href: `https://www.roblox.com/users/${r.id}/profile` }, u?.displayName || u?.name || `User ${r.id}`),
            h("small", null, [u ? `@${u.name}` : "", r.lastPlayed ? `Last played ${fmtDate(r.lastPlayed)}` : ""].filter(Boolean).join(" · "))));
      })));
    });
    addToStrip(strip, 20, chip);
  });
}

// ── boot ──────────────────────────────────────────────────────────────────────
loadSettings().then(async (s) => {
  if (!placeId) return;
  const any = ["games.subplaces", "games.bookmarks", "games.badgeSort", "games.badgeDate", "games.badgeOwnership", "games.botDetector", "games.friendsPlayed"].some((k) => s[k]);
  if (!any) return;
  injectStyle("roxtra-gameextras", CSS);
  const meta = await waitFor("#game-detail-meta-data", 20000);
  if (!meta) return;
  const ctx = readCtx();
  if (!ctx) return;

  if (s["games.subplaces"]) void setupSubplaces(ctx);
  if (s["games.badgeSort"] || s["games.badgeDate"] || s["games.badgeOwnership"]) void setupBadges(s, ctx);
  if (s["games.subplaces"] || s["games.bookmarks"] || s["games.botDetector"] || s["games.friendsPlayed"]) {
    const strip = await getStrip();
    if (!strip) return;
    if (s["games.subplaces"]) subplaceNotice(strip, ctx);
    if (s["games.bookmarks"]) void setupBookmarks(strip, ctx);
    if (s["games.friendsPlayed"]) setupFriendsPlayed(strip, ctx);
    if (s["games.botDetector"]) setupBotChip(strip);
  }
});
