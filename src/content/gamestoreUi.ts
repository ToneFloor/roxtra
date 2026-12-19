// Store tools on /games/* (lazy module content/gamestore-ui.js, imported by content/gamestore.ts the first time a store view opens).
// Since 2026-12-19 the tools live INSIDE Roblox's own Store tab (#store): a compact toolbar at the top of that pane (search, sort, sale
// filter, counts, "Developer products", "Total I spent in this game"). Search / sort / filter act on Roblox's own pass cards where they
// can be matched to the API list (by /game-pass/<id> link, else by exact name), and each matched card gets a small inline line
// (with-Plus price, discount, owned). Passes Roblox does not list (off sale, or the whole list when Roblox's pane is empty) show as
// ROXTRA cards under the toolbar. Only when Roblox has no Store tab does content/gamestore.ts add the old separate "Store tools" tab
// (mountPane): same panel, ROXTRA cards only.
// The ONE observer watches #store only (childList, subtree), ignores changes inside our own panel, is paused while we apply, and is
// debounced. No page-wide observers, no polling, no :has().
// The viewer's own private servers (renewal, invite link, Regenerate) live in the server browser (content/servers.ts).
// Adapted from RoValra (GPL-3.0) content/features/games/gamePassViewer.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/storeSaleFilter.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/DeveloperProductsSection.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { rbx, getTransactions, thumb, ApiError } from "../shared/api";
import { resolveTier, type ShowFor, type Tier, type TierSetting } from "../shared/plus";
import { hasPlus, metaViewerId } from "../shared/session";
import type { GameContext as Ctx } from "./gameTab";
import * as S from "../shared/gamestore";

const CSS = `
#rx-store.rx-gs-in{margin:0 0 14px;padding:0 0 12px;border-bottom:1px solid var(--rx-line)}
#rx-store:not(.rx-gs-in){padding:6px 0}
.rx-gs h3{margin:16px 0 6px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
.rx-gs .rx-gs-sub{font-size:12px;color:var(--rx-text-muted);margin:0 0 6px}
.rx-gs .rx-gs-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
.rx-gs .rx-gs-sp{flex:1 1 auto}
.rx-gs input[type=search],.rx-gs select,.rx-gs-btn{box-sizing:border-box}
.rx-gs input[type=search],.rx-gs select{font:13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 8px;height:30px}
.rx-gs input[type=search]{min-width:180px}
.rx-gs-btn{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 12px;height:30px;cursor:pointer}
.rx-gs-btn:hover{border-color:var(--rx-emph)}
.rx-gs-btn:disabled{opacity:.5;cursor:default}
.rx-gs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.rx-gs-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-2);text-decoration:none!important;color:inherit;min-width:0}
a.rx-gs-card{transition:box-shadow var(--rx-dur-1) var(--rx-ease)}a.rx-gs-card:hover{box-shadow:inset 0 0 0 1px var(--rx-emph)}
.rx-gs-card .ico{width:60px;height:60px;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3);flex:none}
.rx-gs-card .nm{font-weight:700;color:var(--rx-text-strong);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.rx-gs-card .pr{font-variant-numeric:tabular-nums;margin-top:2px;font-size:14px}
.rx-gs-card .pr s{color:var(--rx-text-muted);margin-right:4px;font-size:12px}
.rx-gs .pl,.rx-gs-inl .pl{font-size:12px;font-weight:600;color:var(--rx-pos);font-variant-numeric:tabular-nums}
.rx-gs-inl{font-size:12px;line-height:1.4;margin-top:2px}
.rx-gs-chip{display:inline-block;font-size:12px;font-weight:600;padding:1px 7px;margin:3px 4px 0 0;border-radius:999px;border:1px solid var(--rx-line-strong)}
.rx-gs-chip.own{color:var(--rx-pos);border-color:var(--rx-pos)}
.rx-gs-card .pr.off{opacity:.65}
.rx-gs-chip.sale{color:var(--rx-warn);border-color:var(--rx-warn)}
.rx-gs-dates{margin-top:3px;font-size:12px;color:var(--rx-text-muted)}
.rx-gs-msg{padding:6px 0;font-size:13px;opacity:.75}
.rx-gs-msg:empty{display:none}
.rx-gs-msg.err{color:var(--rx-neg);opacity:1}
.rx-gs-more{text-align:center;margin:10px 0}
.rx-gs-box{padding:10px 12px;border-radius:var(--rx-r3);background:var(--rx-surface-2);margin:6px 0;font-size:14px}
.rx-gs-box b{font-variant-numeric:tabular-nums}
.rx-gs-items{margin:6px 0 0;padding:0;list-style:none;font-size:13px}
.rx-gs-items li{display:flex;justify-content:space-between;gap:10px;padding:2px 0;border-top:1px solid var(--rx-line-strong)}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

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
      `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?pageSize=50&passView=Full${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, { private: true, ttl: 120_000, retry429: false });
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

// ── Roblox's own cards in #store ─────────────────────────────────────────────
// Logged-in markup of Roblox's Store tab is NOT verified (headless runs are logged out and Roblox's pane stays empty there), so cards
// are found by content, not class names: a link to /game-pass/<id> (passes), else a leaf element whose whole text is the item's name.
// From that element we climb to the card: stop at an <li>, at a node that has a same-tag-and-class sibling (a list row), or before a
// parent that also holds another matched item.
type Native = { root: HTMLElement; skip: HTMLElement; pause: (fn: () => void) => void };
function findNative(n: Native, items: readonly S.StoreItem[], links: boolean): Map<number, HTMLElement> {
  const ids = new Set(items.map((i) => i.id)), used = new Set<number>(), hits: [HTMLElement, number][] = [];
  const add = (el: HTMLElement, id: number) => { if (ids.has(id) && !used.has(id) && !n.skip.contains(el)) { used.add(id); hits.push([el, id]); } };
  if (links) for (const a of n.root.querySelectorAll<HTMLAnchorElement>('a[href*="/game-pass/"]')) add(a, Number(/\/game-pass\/(\d+)/.exec(a.href)?.[1]));
  const byName = new Map<string, number>();
  for (const i of items) { const k = i.name.trim().toLowerCase(); byName.set(k, byName.has(k) ? 0 : i.id); } // 0 = two items share the name: skip
  if (byName.size) for (const el of n.root.querySelectorAll<HTMLElement>("div,span,p,a,h2,h3,h4,h5")) if (!el.childElementCount) add(el, byName.get((el.textContent ?? "").trim().toLowerCase()) ?? 0);
  const out = new Map<number, HTMLElement>();
  for (const [el, id] of hits) {
    let c = el;
    for (let p = c.parentElement; p && p !== n.root && c.tagName !== "LI"; c = p, p = p.parentElement) {
      if (hits.some(([o, oid]) => oid !== id && p!.contains(o))) break;
      if ([...p.children].some((x) => x !== c && x.tagName === c.tagName && x.className === c.className)) break;
    }
    out.set(id, c);
  }
  return out;
}

function inlineLine(it: S.StoreItem, tier: Tier | null): HTMLElement | null {
  const q = S.plusFor(it, tier);
  const kids = [
    it.owned ? h("span", { class: "rx-gs-chip own" }, "Owned") : null,
    it.forSale && it.discountPct !== null ? h("span", { class: "rx-gs-chip sale" }, `${it.discountPct}% off`) : null,
    q && !q.applied ? h("div", { class: "pl", title: `${tier!.label}: save ${R(q.save)} (${q.pct}%)` }, `${tier!.assumed ? "With Plus ~" : "With Plus "}${R(q.plus)}`) : null,
  ].filter(Boolean) as HTMLElement[];
  return kids.length ? h("div", { class: "rx-gs-inl", "data-rx-id": it.id }, kids) : null;
}

// ── the item list (used for passes and for developer products) ───────────────
type ListOpts = { dates?: boolean; title: string; heading: boolean; items: S.StoreItem[]; tier: Tier | null; saleFilter: boolean; loggedIn: boolean; defaultMode: S.SaleMode; link: boolean; native?: Native; tools?: HTMLElement[]; loadMore?: () => Promise<{ items: S.StoreItem[]; done: boolean }> };
type List = { el: HTMLElement; sync: () => void };
const PAGE = 24;

function itemList(o: ListOpts): List {
  let items = o.items;
  let mode: S.SaleMode = o.saleFilter ? o.defaultMode : "all", sort: S.StoreSort = "default", term = "", shown = 0, view: S.StoreItem[] = [], rest: S.StoreItem[] = [];
  let nat = new Map<number, HTMLElement>(), natKey = "";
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
    o.saleFilter ? sel("Sale filter", modes.map((m) => [m, modeLabel[m]] as [string, string]), mode, (v) => { mode = v as S.SaleMode; reset(); }) : null,
    o.tools?.length ? [h("span", { class: "rx-gs-sp" }), ...o.tools] : null);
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
  const root = h("section", { class: "rx-gs-list" }, o.heading ? h("h3", null, o.title) : null, bar, counts, datesBtn ? h("div", { class: "rx-gs-bar" }, datesBtn) : null, grid, empty, moreWrap, loadErr, loadMoreBtn ? h("div", { class: "rx-gs-more" }, loadMoreBtn) : null);

  function reset() {
    if (o.native) { nat = findNative(o.native, items, o.link); natKey = [...nat.keys()].join(); }
    view = S.sortItems(S.filterItems(items, mode, term), sort);
    rest = view.filter((i) => !nat.has(i.id)); // ROXTRA cards only for what Roblox's own list does not show
    shown = 0; grid.replaceChildren();
    const c = S.countItems(items);
    counts.textContent = `${o.heading ? "" : o.title + ": "}${c.total} loaded: ${c.onSale} on sale, ${c.offSale} off sale${c.discounted ? `, ${c.discounted} discounted` : ""}${o.loggedIn && o.link ? `, ${c.owned} owned` : ""}. Showing ${view.length}${nat.size ? ` (${view.length - rest.length} in Roblox's list)` : ""}.`;
    empty.textContent = view.length ? "" : items.length ? "Nothing matches the search and filter." : `No ${o.title.toLowerCase()} found for this experience.`;
    draw();
    if (o.native) o.native.pause(applyNative);
  }
  // Roblox's cards: hide what the filter drops, order the rest (CSS order in a flex/grid row, else move the node inside its own parent),
  // and add the inline Plus / discount / owned line once per card.
  function applyNative() {
    const pos = new Map(view.map((it, i) => [it.id, i]));
    const flex = new Map<HTMLElement, boolean>();
    for (const it of view.concat(items.filter((i) => !pos.has(i.id)))) {
      const el = nat.get(it.id), p = el?.parentElement;
      if (!el || !p) continue;
      const at = pos.get(it.id);
      if (at === undefined) el.style.setProperty("display", "none", "important"); else el.style.removeProperty("display");
      if (!flex.has(p)) flex.set(p, /flex|grid/.test(getComputedStyle(p).display));
      if (flex.get(p)) el.style.order = sort === "default" ? "" : String(at ?? 0); else if (at !== undefined) p.append(el);
      if (!el.querySelector(`.rx-gs-inl[data-rx-id="${it.id}"]`)) { const line = inlineLine(it, o.tier); if (line) el.append(line); }
    }
  }
  function draw() {
    const slice = rest.slice(shown, shown + PAGE);
    shown += slice.length;
    moreWrap.style.display = shown < rest.length ? "" : "none";
    for (const it of slice) { const el = card(it, o); grid.append(el); if (datesOn) void fillDates(it, el); }
  }
  reset();
  // called by the #store observer: a changed set of Roblox cards re-renders, the same set is only re-applied (React may have re-rendered them)
  const sync = () => { if (!o.native) return; const n = findNative(o.native, items, o.link); if ([...n.keys()].join() !== natKey) reset(); else { nat = n; applyNative(); } };
  return { el: root, sync };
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

// ── developer products (lazy: one click on the toolbar button) ───────────────
function productsSection(ctx: Ctx, tier: Tier | null, saleFilter: boolean, loggedIn: boolean, native: Native | undefined, lists: List[]): [HTMLElement, HTMLElement] {
  const host = h("div", { class: "rx-gs-prod" });
  const go = h("button", { class: "rx-gs-btn", type: "button", title: "In-game purchases (Robux packs, boosts, ...). Loaded only when you click; up to 400 per request." }, "Developer products");
  go.onclick = () => void load();
  async function load() {
    go.disabled = true;
    host.replaceChildren(h("div", { class: "rx-gs-msg" }, "Loading developer products…"));
    try {
      let cursor = "", pages = 1;
      const first = await fetchProductsPage(ctx.universeId, "");
      cursor = first.next;
      const loadMore = async () => {
        const r = await fetchProductsPage(ctx.universeId, cursor);
        cursor = r.next; pages++;
        return { items: r.items, done: !cursor || pages >= MAX_PRODUCT_PAGES };
      };
      const list = itemList({ title: "Developer products", heading: true, items: first.items, tier, saleFilter, loggedIn, defaultMode: "onSale", link: false, dates: true, native, loadMore: cursor ? loadMore : undefined });
      lists.push(list);
      host.replaceChildren(list.el);
    } catch (e) {
      go.disabled = false;
      host.replaceChildren(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e)));
    }
  }
  return [go, host];
}

// ── total spent in this game (logged in; click; capped) ──────────────────────
const SPENT_CHUNK_PAGES = 5, SPENT_MAX_PAGES = 20;
function spentSection(ctx: Ctx, uid: number): [HTMLElement, HTMLElement] {
  const out = h("div", { class: "rx-gs-spent" });
  let rows: import("../shared/transactions").RawTx[] = [], cursor = "", pages = 0, running = false;
  const btn = h("button", { class: "rx-gs-btn", type: "button", title: "Adds up the Robux you paid for this experience's passes and products, from your purchase history. Read only; 5 pages (500 purchases) per click." }, "Total I spent in this game");
  btn.onclick = () => void scan();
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
  return [btn, out];
}

// ── the panel ────────────────────────────────────────────────────────────────
async function build(s: Settings, ctx: Ctx, host: HTMLElement, native?: Native): Promise<List[]> {
  injectStyle("rx-gs-css", CSS);
  host.replaceChildren(h("div", { class: "rx-gs-msg" }, "Loading passes…"));
  const uid = metaViewerId();
  const lists: List[] = [];
  const tools: HTMLElement[] = [], below: HTMLElement[] = [];
  const sf = s["store.saleFilter"] !== false;
  const tier = s["store.passes"] !== false ? await resolveViewerTier(s, uid) : null;
  if (s["store.passes"] !== false) { const [b, out] = productsSection(ctx, tier, sf, !!uid, native, lists); tools.push(b); below.push(out); }
  if (uid && s["store.spent"] !== false) { const [b, out] = spentSection(ctx, uid); tools.push(b); below.push(out); }
  let top: HTMLElement;
  if (s["store.passes"] !== false) {
    const list = itemList({ title: "Game passes", heading: !native, items: await fetchPasses(ctx.universeId), tier, saleFilter: sf, loggedIn: !!uid, defaultMode: "onSale", link: true, native, tools });
    lists.push(list); top = list.el;
  } else top = h("div", { class: "rx-gs-bar" }, tools);
  host.replaceChildren(h("div", { class: "rx-gs" }, top, below));
  return lists;
}

/** Roblox has its own Store tab: the toolbar goes at the top of #store, and one observer on #store keeps it there and re-applies. */
export async function mountNative(s: Settings, ctx: Ctx, store: HTMLElement): Promise<void> {
  if (document.getElementById("rx-store")) return;
  const host = h("div", { id: "rx-store", class: "rx-gs-in" });
  let mo: MutationObserver | null = null, timer = 0, paused = false;
  const watch = () => mo?.observe(store, { childList: true, subtree: true });
  const pause = (fn: () => void) => { if (paused) return fn(); paused = true; mo?.disconnect(); try { fn(); } finally { mo?.takeRecords(); paused = false; watch(); } };
  store.prepend(host);
  let lists: List[] = [];
  const load = async (): Promise<void> => {
    try { lists = await build(s, ctx, host, { root: store, skip: host, pause }); }
    catch (e) { host.replaceChildren(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e), " ", h("button", { class: "rx-gs-btn", type: "button", onclick: () => void load() }, "Retry"))); }
  };
  mo = new MutationObserver((recs) => {
    if (!recs.some((r) => !host.contains(r.target))) return; // our own panel changing (thumbnails, lists) is not Roblox's list changing
    clearTimeout(timer);
    timer = window.setTimeout(() => pause(() => { if (host.parentElement !== store || store.firstElementChild !== host) store.prepend(host); for (const l of lists) l.sync(); }), 150);
  });
  watch();
  await load();
}

/** Fallback when Roblox has no Store tab: the same panel inside ROXTRA's own "Store tools" tab pane. */
export async function mountPane(s: Settings, ctx: Ctx, pane: HTMLElement): Promise<void> {
  try { await build(s, ctx, pane); }
  catch (e) { pane.replaceChildren(h("div", { class: "rx-gs-msg err", role: "alert" }, errText(e), " ", h("button", { class: "rx-gs-btn", type: "button", onclick: () => void mountPane(s, ctx, pane) }, "Retry"))); }
}
