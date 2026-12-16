// Store tools on /games/*: a "Store tools" tab with every game pass (price, owned, on sale, with-Plus price, sort, search, sale filter),
// the developer products list (with created / updated dates) and "total you spent in this game" (logged in, on click).
// The viewer's own private servers (renewal, invite link, Regenerate) live in the server browser now (content/servers.ts).
// Everything is lazy: nothing is requested until the tab is opened, and spending / developer products only when their button is clicked.
// No page-wide observers, no polling.
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/storeSaleFilter.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/DeveloperProductsSection.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, getTransactions, thumb, ApiError } from "../shared/api";
import { resolveTier, type ShowFor, type Tier, type TierSetting } from "../shared/plus";
import { hasPlus, metaViewerId } from "../shared/session";
import { positiveId, placeIdFromPath } from "../shared/gameextras";
import * as S from "../shared/gamestore";

const CSS = `
#rx-store{padding:6px 0}
.rx-gs h3{margin:30px 0 6px;font-size:20px;font-weight:700;color:var(--rx-text-strong)}
.rx-gs h3:first-child{margin-top:4px}
.rx-gs .rx-gs-sub{font-size:12px;color:var(--rx-text-muted);margin:0 0 8px}
.rx-gs .rx-gs-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.rx-gs input[type=search],.rx-gs select{font:13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 8px}
.rx-gs input[type=search]{min-width:200px}
.rx-gs-btn{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
.rx-gs-btn:hover{border-color:var(--rx-emph)}
.rx-gs-btn.danger{color:var(--rx-neg)}
.rx-gs-btn:disabled{opacity:.5;cursor:default}
.rx-gs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.rx-gs-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-2);text-decoration:none!important;color:inherit;min-width:0}
a.rx-gs-card{transition:box-shadow var(--rx-dur-1) var(--rx-ease)}a.rx-gs-card:hover{box-shadow:inset 0 0 0 1px var(--rx-emph)}
.rx-gs-card .ico{width:60px;height:60px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-gs-card .nm{font-weight:700;color:var(--rx-text-strong);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.rx-gs-card .pr{font-variant-numeric:tabular-nums;margin-top:2px;font-size:14px}
.rx-gs-card .pr s{color:var(--rx-text-muted);margin-right:4px;font-size:12px}
.rx-gs-card .pl{font-size:12px;font-weight:600;color:var(--rx-pos);font-variant-numeric:tabular-nums}
.rx-gs-chip{display:inline-block;font-size:12px;font-weight:600;padding:1px 7px;margin:3px 4px 0 0;border-radius:999px;border:1px solid var(--rx-line-strong)}
.rx-gs-chip.own{color:var(--rx-pos);border-color:var(--rx-pos)}
.rx-gs-card .pr.off{opacity:.65}
.rx-gs-chip.sale{color:var(--rx-warn);border-color:var(--rx-warn)}
.rx-gs-dates{margin-top:3px;font-size:12px;color:var(--rx-text-muted)}
.rx-gs-msg{padding:10px 0;font-size:13px;opacity:.75}
.rx-gs-msg.err{color:var(--rx-neg);opacity:1}
.rx-gs-more{text-align:center;margin:10px 0}
.rx-gs-box{padding:10px 12px;border-radius:var(--rx-r3);background:var(--rx-surface-2);margin:6px 0;font-size:14px}
.rx-gs-box b{font-variant-numeric:tabular-nums}
.rx-gs-items{margin:6px 0 0;padding:0;list-style:none;font-size:13px}
.rx-gs-items li{display:flex;justify-content:space-between;gap:10px;padding:2px 0;border-top:1px solid var(--rx-line-strong)}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

const placeId = placeIdFromPath(location.pathname) ?? 0;
type Ctx = { universeId: number; placeId: number; rootPlaceId: number };
function readCtx(): Ctx | null {
  const m = document.getElementById("game-detail-meta-data");
  const universeId = positiveId(m?.dataset.universeId);
  if (!m || !universeId) return null;
  return { universeId, placeId, rootPlaceId: positiveId(m.dataset.rootPlaceId) ?? placeId };
}

/** Signed-in user id from the page's own meta tag (no request); null when logged out. hasPlus: shared/session.ts. */
const viewerId = metaViewerId;

async function resolveViewerTier(s: Settings, uid: number | null): Promise<Tier | null> {
  const setting = (["auto", "off", "10", "20"].includes(String(s["plus.tier"])) ? String(s["plus.tier"]) : "auto") as TierSetting;
  const showFor: ShowFor = s["plus.showFor"] === "always" ? "always" : "member";
  if (setting === "off") return null;
  const plus = uid ? await hasPlus(uid) : null;
  return resolveTier({ setting, hasPlus: plus, showFor, detected: null });
}

// ── endpoints (apis.roblox.com answers CORS for https://www.roblox.com with credentials; verified 2026-12-15) ──
const MAX_PASS_PAGES = 20, PRODUCT_CHUNK = 400, MAX_PRODUCT_PAGES = 10;
async function fetchPasses(universeId: number): Promise<S.StoreItem[]> {
  const all: unknown[] = [];
  let token = "";
  for (let i = 0; i < MAX_PASS_PAGES; i++) {
    // passView=Full is what makes price / isOwned / userBasePriceInRobux / priceDiscountDetails appear
    const r = await rbx<{ gamePasses?: unknown[]; nextPageToken?: string | null }>(
      `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?pageSize=50&passView=Full${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, { ttl: 120_000, retry429: false });
    all.push(...(r.gamePasses ?? []));
    token = r.nextPageToken ?? "";
    if (!token) break;
  }
  return S.normalizePasses(all);
}
async function fetchProductsPage(universeId: number, cursor: string): Promise<{ items: S.StoreItem[]; next: string }> {
  const r = await rbx<{ developerProducts?: unknown[]; nextPageCursor?: string | null }>(
    `https://apis.roblox.com/developer-products/v2/universes/${universeId}/developerproducts?limit=${PRODUCT_CHUNK}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 120_000, retry429: false });
  return { items: S.normalizeProducts(r.developerProducts ?? []), next: r.nextPageCursor ?? "" };
}

const errText = (e: unknown) => e instanceof ApiError ? (e.status === 429 ? "Roblox is rate limiting this request. Try again in a minute." : e.status === 401 || e.status === 403 ? "Roblox says you are not allowed to read this (are you signed in?)." : `Roblox returned an error (${e.status}).`) : "Could not reach Roblox.";

// ── the item list (used for passes and for developer products) ───────────────
type ListOpts = { dates?: boolean; title: string; sub: string; items: S.StoreItem[]; tier: Tier | null; saleFilter: boolean; loggedIn: boolean; defaultMode: S.SaleMode; link: boolean; loadMore?: () => Promise<{ items: S.StoreItem[]; done: boolean }> };
const PAGE = 24;

function itemList(o: ListOpts): HTMLElement {
  let items = o.items;
  let mode: S.SaleMode = o.saleFilter ? o.defaultMode : "all", sort: S.StoreSort = "default", term = "", shown = 0, view: S.StoreItem[] = [];
  const counts = h("div", { class: "rx-gs-sub" });
  const grid = h("div", { class: "rx-gs-grid" });
  const more = h("button", { class: "rx-gs-btn", type: "button", onclick: () => draw() }, "Show more");
  const moreWrap = h("div", { class: "rx-gs-more" }, more);
  const empty = h("div", { class: "rx-gs-msg" });
  const loadErr = h("div", { class: "rx-gs-msg err", role: "alert" });
  const sel = (aria: string, opts: [string, string][], val: string, on: (v: string) => void) =>
    h("select", { "aria-label": aria, onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, opts.map(([v, l]) => h("option", { value: v, selected: v === val }, l)));
  const modeLabel: Record<S.SaleMode, string> = { all: "All", onSale: "On sale", offSale: "Off sale", discounted: "Discounted for you", owned: "Owned" };
  const modes = S.SALE_MODES.filter((m) => m !== "owned" || o.loggedIn);
  const bar = h("div", { class: "rx-gs-bar" },
    h("input", { type: "search", placeholder: `Search ${o.title.toLowerCase()}`, "aria-label": `Search ${o.title.toLowerCase()}`, oninput: (e: Event) => { term = (e.target as HTMLInputElement).value; reset(); } }),
    sel("Sort", [["default", "Roblox order"], ["priceAsc", "Price: low to high"], ["priceDesc", "Price: high to low"], ["nameAsc", "Name: A to Z"], ["nameDesc", "Name: Z to A"]], sort, (v) => { sort = v as S.StoreSort; reset(); }),
    o.saleFilter ? sel("Sale filter", modes.map((m) => [m, modeLabel[m]] as [string, string]), mode, (v) => { mode = v as S.SaleMode; reset(); }) : null);
  // developer products: "Show created and updated dates" asks Roblox for the details of each product listed, only after the click
  const dates = new Map<number, { created: number | null; updated: number | null } | null>();
  let datesOn = false;
  const fillDates = async (it: S.StoreItem, el: HTMLElement) => {
    const line = h("div", { class: "rx-gs-dates" }, "Loading dates…");
    (el.lastElementChild ?? el).append(line);
    if (!dates.has(it.id)) dates.set(it.id, S.normalizeProductDates(await rbx<unknown>(`https://apis.roblox.com/developer-products/v1/developer-products/${it.id}/details`, { ttl: 600_000, retry429: false }).catch(() => null)));
    const d = dates.get(it.id);
    line.textContent = d ? [d.created !== null ? `Created ${fmtDate(d.created)}` : "", d.updated !== null ? `Updated ${fmtDate(d.updated)}` : ""].filter(Boolean).join(" · ") : "Dates unavailable";
  };
  const datesBtn = o.dates ? h("button", { class: "rx-gs-btn", type: "button", "data-act": "dates", onclick: () => {
    datesOn = true; datesBtn!.disabled = true; datesBtn!.textContent = "Dates shown";
    for (const el of grid.querySelectorAll<HTMLElement>(".rx-gs-card")) { const it = items.find((x) => String(x.id) === el.dataset.id); if (it) void fillDates(it, el); }
  } }, "Show created and updated dates") : null;
  let loadMoreBtn: HTMLButtonElement | null = null;
  if (o.loadMore) {
    loadMoreBtn = h("button", { class: "rx-gs-btn", type: "button", onclick: async () => {
      loadMoreBtn!.disabled = true; loadErr.textContent = "";
      try {
        const next = await o.loadMore!();
        items = S.mergeItems(items, next.items);
        if (next.done) loadMoreBtn!.style.display = "none";
        reset();
      } catch (e) { loadErr.textContent = errText(e); }
      loadMoreBtn!.disabled = false;
    } }, "Load more from Roblox");
  }
  const root = h("section", { class: "rx-gs-list" }, h("h3", null, o.title), counts, bar, datesBtn ? h("div", { class: "rx-gs-bar" }, datesBtn) : null, grid, empty, moreWrap, loadErr, loadMoreBtn ? h("div", { class: "rx-gs-more" }, loadMoreBtn) : null);

  function reset() {
    view = S.sortItems(S.filterItems(items, mode, term), sort);
    shown = 0; grid.replaceChildren();
    const c = S.countItems(items);
    counts.textContent = `${o.sub}${c.total} loaded: ${c.onSale} on sale, ${c.offSale} off sale${c.discounted ? `, ${c.discounted} discounted` : ""}${o.loggedIn && o.link ? `, ${c.owned} owned` : ""}. Showing ${view.length}.`;
    empty.textContent = view.length ? "" : items.length ? "Nothing matches the search and filter." : `No ${o.title.toLowerCase()} found for this experience.`;
    draw();
  }
  function draw() {
    const slice = view.slice(shown, shown + PAGE);
    shown += slice.length;
    moreWrap.style.display = shown < view.length ? "" : "none";
    for (const it of slice) { const el = card(it, o); grid.append(el); if (datesOn) void fillDates(it, el); }
  }
  reset();
  return root;
}

function card(it: S.StoreItem, o: ListOpts): HTMLElement {
  const ico = h("div", { class: "ico" });
  if (it.iconId) void thumb("assets", it.iconId, "150x150").then((u) => { if (u) ico.replaceWith(h("img", { class: "ico", src: u, alt: "", loading: "lazy" })); });
  const price = it.forSale && it.price !== null
    ? h("div", { class: "pr" }, it.discountPct !== null && it.base !== null && it.base > (it.price ?? 0) ? h("s", null, R(it.base)) : null, it.price === 0 ? "Free" : R(it.price))
    : h("div", { class: "pr off" }, "Off sale");
  const q = S.plusFor(it, o.tier);
  const plus = q && !q.applied ? h("div", { class: "pl", title: `${o.tier!.label}: save ${R(q.save)} (${q.pct}%)` }, `${o.tier!.assumed ? "With Plus ~" : "With Plus "}${R(q.plus)}`)
    : q ? h("div", { class: "pl", title: "Roblox already shows a discounted price for you; no further Plus discount is added." }, `Already ${q.pct}% off for you`) : null;
  const chips = h("div", null,
    it.owned ? h("span", { class: "rx-gs-chip own" }, "Owned") : null,
    it.forSale && it.discountPct !== null ? h("span", { class: "rx-gs-chip sale" }, `${it.discountPct}% off`) : null);
  const body = h("div", { style: { minWidth: "0" } }, h("div", { class: "nm", title: it.description || it.name }, it.name), price, plus, chips);
  return o.link
    ? h("a", { class: "rx-gs-card", href: `https://www.roblox.com/game-pass/${it.id}/-`, "data-id": it.id }, ico, body)
    : h("div", { class: "rx-gs-card", "data-id": it.id }, ico, body);
}

// ── developer products (lazy: one click) ─────────────────────────────────────
function productsSection(ctx: Ctx, tier: Tier | null, saleFilter: boolean, loggedIn: boolean): HTMLElement {
  const host = h("div", null);
  const go = h("button", { class: "rx-gs-btn", type: "button", onclick: () => void load() }, "Load developer products");
  host.append(h("h3", null, "Developer products"), h("div", { class: "rx-gs-sub" }, "In-game purchases (Robux packs, boosts, ...). Loaded only when you click; up to 400 per request."), go);
  async function load() {
    go.disabled = true; go.textContent = "Loading…";
    try {
      let cursor = "", pages = 1;
      const first = await fetchProductsPage(ctx.universeId, "");
      cursor = first.next;
      const loadMore = async () => {
        const r = await fetchProductsPage(ctx.universeId, cursor);
        cursor = r.next; pages++;
        return { items: r.items, done: !cursor || pages >= MAX_PRODUCT_PAGES };
      };
      host.replaceChildren(itemList({ title: "Developer products", sub: "", items: first.items, tier, saleFilter, loggedIn, defaultMode: "onSale", link: false, dates: true, loadMore: cursor ? loadMore : undefined }));
    } catch (e) {
      go.disabled = false; go.textContent = "Load developer products";
      host.append(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e)));
    }
  }
  return host;
}

// ── total spent in this game (logged in; click; capped) ──────────────────────
const SPENT_CHUNK_PAGES = 5, SPENT_MAX_PAGES = 20;
function spentSection(ctx: Ctx, uid: number): HTMLElement {
  const out = h("div", null);
  let rows: import("../shared/transactions").RawTx[] = [], cursor = "", pages = 0, running = false;
  const btn = h("button", { class: "rx-gs-btn", type: "button", onclick: () => void scan() }, "Total I spent in this game");
  async function scan() {
    if (running) return;
    running = true; btn.disabled = true;
    const msg = h("div", { class: "rx-gs-msg" }, "Reading your purchase history…");
    out.replaceChildren(msg);
    try {
      for (let i = 0; i < SPENT_CHUNK_PAGES && pages < SPENT_MAX_PAGES; i++) {
        const r = await getTransactions(uid, "Purchase", cursor, 100);
        rows = rows.concat(r.data ?? []); pages++;
        cursor = r.nextPageCursor ?? "";
        msg.textContent = `Reading your purchase history… ${rows.length} purchases so far`;
        if (!cursor) break;
      }
      render();
    } catch (e) { out.replaceChildren(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e))); }
    running = false; btn.disabled = false;
  }
  function render() {
    const t = S.spentInGame(rows, { universeId: ctx.universeId, placeIds: [ctx.placeId, ctx.rootPlaceId] });
    const more = cursor && pages < SPENT_MAX_PAGES;
    const since = t.oldest !== null ? ` back to ${fmtDate(t.oldest)}` : "";
    out.replaceChildren(h("div", { class: "rx-gs-box", id: "rx-gs-spent-box" },
      t.count ? h("div", null, "You spent ", h("b", { id: "rx-gs-spent-total" }, R(t.total)), ` on ${t.count} purchase${t.count === 1 ? "" : "s"} in this game${t.pending ? ` (${t.pending} still pending)` : ""}.`)
        : h("div", null, "No purchases for this game found in what was read."),
      h("div", { class: "rx-gs-sub", style: { margin: "4px 0 0" } }, `Read ${t.scanned.toLocaleString()} of your purchases${since}${more ? ". Older purchases are not included yet." : cursor ? ". Stopped at the limit of 2,000 purchases." : ". That is your whole history."}`),
      t.byItem.length ? h("ul", { class: "rx-gs-items" }, t.byItem.slice(0, 8).map((x) => h("li", null, h("span", null, `${x.name}${x.count > 1 ? ` ×${x.count}` : ""}`), h("b", null, R(x.total))))) : null,
      more ? h("div", { style: { marginTop: "8px" } }, h("button", { class: "rx-gs-btn", type: "button", onclick: () => void scan() }, "Read older purchases")) : null));
  }
  return h("section", null, h("h3", null, "Your spending here"),
    h("div", { class: "rx-gs-sub" }, "Adds up the Robux you paid for this experience's passes and products, from your purchase history. Read only; loaded when you click, 5 pages (500 purchases) at a time."),
    btn, out);
}

// ── tab ──────────────────────────────────────────────────────────────────────
async function setup(s: Settings) {
  const ctx = readCtx();
  if (!ctx) return;
  const tabs = await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  const content = await waitFor<HTMLElement>(".tab-content.rbx-tab-content", 20000);
  if (!tabs || !content || document.getElementById("tab-rx-store")) return;
  injectStyle("rx-gs-css", CSS);
  const li = h("li", { id: "tab-rx-store", class: "rbx-tab tab-rx-store" },
    h("a", { class: "rbx-tab-heading", href: "#!/store-tools" }, h("span", { class: "text-lead" }, "Store tools")));
  const pane = h("div", { id: "rx-store", class: "tab-pane rx-store" });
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
  li.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); activate(); if (location.hash !== "#!/store-tools") location.hash = "#!/store-tools"; });
  tabs.addEventListener("click", (e) => {
    const t = (e.target as Element).closest("li");
    if (t && t !== li) { li.classList.remove("active"); pane.classList.remove("active"); }
  });
  window.addEventListener("hashchange", () => { if (location.hash === "#!/store-tools") activate(); });
  if (location.hash === "#!/store-tools") setTimeout(activate, 300);

  async function load() {
    if (loaded) return;
    loaded = true;
    pane.replaceChildren(h("div", { class: "rx-gs-msg" }, "Loading passes…"));
    try {
      const uid = viewerId();
      const [passes, tier] = await Promise.all([fetchPasses(ctx!.universeId), resolveViewerTier(s, uid)]);
      const parts: HTMLElement[] = [];
      if (s["store.passes"] !== false) {
        parts.push(itemList({ title: "Game passes", sub: "", items: passes, tier, saleFilter: s["store.saleFilter"] !== false, loggedIn: !!uid, defaultMode: "onSale", link: true }));
        parts.push(productsSection(ctx!, tier, s["store.saleFilter"] !== false, !!uid));
      }
      if (uid && s["store.spent"] !== false) parts.push(spentSection(ctx!, uid));
      pane.replaceChildren(h("div", { class: "rx-gs" }, parts));
    } catch (e) {
      loaded = false;
      pane.replaceChildren(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e), " ", h("button", { class: "rx-gs-btn", type: "button", onclick: () => void load() }, "Retry")));
    }
  }
}

(async () => {
  if (!placeId) return;
  const s = await loadSettings();
  if (s["store.passes"] === false && s["store.spent"] === false) return;
  await setup(s);
})();
