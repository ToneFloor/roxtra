// The ROXTRA inventory / favorites panel. NOT a content script: an ES module ("content/inventory-ui") that content/inventory.ts
// import()s on the first click of its button (or on load in page mode, setting inventory.redesign), so the page bundle stays small.
// Concept reference: RoValra's RAP overlay and RoGold's inventory page (see src/shared/inventory.ts). Written from scratch.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:113303-113337 (Inventory/Favorites Page Redesign route toggles, Clear Archive action), 152455-152463, 152870-152895 (page routes)
// Lazy and polite: nothing is requested until the panel opens; the first open loads ONE page (100 items) and later
// pages only on "Load more" (hard cap MAX_PAGES). Reads only, except the optional per-item "Unfavorite" (setting, default off).
// Limiteds view (inventory.values): Rolimons Value, RAP and count of the loaded limiteds, the most valuable ones, Value/demand chips
// per card and Value sorting; "Count all" reads every limited (content/limiteds-ui loader, 10 pages at most, cached 10 min).
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon, emptyArt } from "../shared/icons";
import { ApiError, getCatalogDetails, rbx, thumb } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import {
  DEFAULT_CATEGORY, canUnfavorite, canViewUrl, categoriesFor, filterRows, itemLink, mergeDetails, normaliseFavorites,
  normaliseInventory, parseArchive, requestUrl, serverOrder, sortRows, toCsv, toggleArchive, totals, unfavoriteUrl,
  type Category, type Mode, type RawFav, type RawInv, type Row, type SortKey,
} from "../shared/inventory";
import { dayKey } from "../shared/transactions";
import { valueRows, type Collectible } from "../shared/values";
import { injectValuesCss, limitedsBody, loadLimiteds, rolimonsFor, valueChips } from "./limitedsUi";
import type { RolimonsItem } from "../shared/rolimons";

const MAX_PAGES = 20;     // 20 x 100 = 2000 items at most per category
const DRAW_MAX = 300;     // cards drawn at once (CSV always has every row that matches)
const ARCHIVE_KEY = "roxtra.inventory.archive";

const CSS = `
#rx-inv::backdrop{background:transparent}
#rx-inv{margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both;font:13px var(--rx-font);color:var(--rx-text)}
#rx-inv *{box-sizing:border-box}
#rx-inv .rx-panel{width:min(1040px,calc(100vw - 24px));height:min(900px,calc(100vh - 24px));display:flex;flex-direction:column;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;gap:8px;animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-inv h3{margin:0;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-inv .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:22px;line-height:1}
#rx-inv .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#rx-inv input[type=search],#rx-inv select{font:inherit;padding:5px 8px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;min-width:0}
#rx-inv .rx-search{flex:1 1 160px}
#rx-inv label.rx-chk{display:flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}
#rx-inv .rx-btn{cursor:pointer;font:inherit;font-weight:600;padding:5px 12px;border-radius:var(--rx-r1);border:0;background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-inv .rx-btn:disabled{opacity:.45;cursor:default}
#rx-inv .rx-btn.rx-ghost{background:transparent;color:inherit;border:1px solid var(--rx-line)}
#rx-inv .rx-btn.rx-danger{background:var(--rx-neg)}
#rx-inv .rx-note{opacity:.8;font-size:12px}
#rx-inv .rx-scroll{flex:1;overflow:auto;min-height:0}
#rx-inv .rx-msg{padding:24px 8px;text-align:center;opacity:.85;font-size:14px}
#rx-inv .rx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(136px,1fr));gap:10px}
#rx-inv .rx-card{background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:6px;display:flex;flex-direction:column;gap:2px;position:relative;min-width:0}
#rx-inv .rx-card.rx-arch{opacity:.5}
#rx-inv .rx-th{width:100%;height:auto;aspect-ratio:1;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:cover;display:block}
#rx-inv .rx-lim{position:absolute;top:8px;left:8px;background:var(--rx-pos);color:var(--rx-on-pos);font-size:12px;font-weight:700;padding:1px 5px;border-radius:3px}
#rx-inv .rx-name{font-weight:700;color:var(--rx-link);text-decoration:none;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word;min-height:2.6em;line-height:1.3}
#rx-inv .rx-sub{font-size:12px;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-inv .rx-sub.rx-wrap{white-space:normal}
#rx-inv .rx-price{font-weight:700;font-variant-numeric:tabular-nums}
#rx-inv .rx-act{display:flex;gap:4px;margin-top:3px;flex-wrap:wrap}
#rx-inv .rx-mini{cursor:pointer;font:inherit;font-size:12px;padding:2px 7px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:transparent;color:inherit}
#rx-inv .rx-mini.rx-danger{background:var(--rx-neg);border-color:transparent;color:var(--rx-on-neg);font-weight:700}
#rx-inv .rx-err{color:var(--rx-neg);font-size:12px}
#rx-inv .rx-vals{display:flex;gap:4px;flex-wrap:wrap;opacity:1}
#rx-inv.rx-inline{position:static;inset:auto;z-index:auto;width:auto;height:auto;display:block;background:none;animation:none;margin:8px 0 16px}
#rx-inv.rx-inline .rx-panel{width:100%;height:auto;min-height:480px;max-height:none;box-shadow:none;border:1px solid var(--rx-line);animation:none}
#rx-inv.rx-inline .rx-scroll{overflow:visible}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const errText = (e: unknown, what: string) =>
  e instanceof ApiError
    ? e.status === 429 ? `Roblox is rate limiting ${what} right now. Wait about ${e.retryAfter || 30} seconds, then press Load more or reopen the panel.`
      : e.status === 401 ? `Log in to Roblox to see ${what}.`
      : e.status === 403 ? `Roblox would not share ${what}.`
      : e.status === 400 ? "Roblox has no such category for this user."
      : `Roblox returned an error (${e.status}).`
    : `Could not load ${what}.`;

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: name, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const store = chrome.storage.local;
async function loadArchive(uid: number): Promise<number[]> {
  const all = ((await store.get(ARCHIVE_KEY))[ARCHIVE_KEY] ?? {}) as Record<string, unknown>;
  return parseArchive(all[String(uid)]);
}
async function saveArchive(uid: number, list: number[]) {
  const all = ((await store.get(ARCHIVE_KEY))[ARCHIVE_KEY] ?? {}) as Record<string, unknown>;
  if (list.length) all[String(uid)] = list; else delete all[String(uid)];
  await store.set({ [ARCHIVE_KEY]: all });
}

/** STATE-CHANGING (DELETE). Only called from the per-item confirm button, and only when the setting is on. */
async function unfavorite(uid: number, assetId: number): Promise<void> {
  if (await freshViewerId() !== uid) throw new Error("Account changed");
  try { await rbx<unknown>(unfavoriteUrl(uid, assetId), { expectedViewer: uid, method: "DELETE", retry429: false }); }
  catch (e) { if (!(e instanceof ApiError && e.status === 409)) throw e; } // 409 = already not a favorite
}

export type Env = { uid: number; mode: Mode; title: string; archiveOn: boolean; unfavOn: boolean; valuesOn?: boolean };
/** Every account's archive on this device, removed (RoGold's "Clear Archive"). */
export const clearAllArchives = () => store.remove(ARCHIVE_KEY);

/** `inline` = page mode (inventory.redesign): the panel takes the place of Roblox's page content instead of opening as a dialog. */
export function openPanel(env: Env, launcher: HTMLButtonElement, inline = false) {
  if (document.getElementById("rx-inv")) return;
  injectStyle("roxtra-inv", CSS); injectValuesCss();
  const { uid, mode } = env;
  const cats = categoriesFor(mode);
  let cat: Category = cats.find((x) => x.id === DEFAULT_CATEGORY[mode]) ?? cats[0];
  let sort: SortKey = mode === "inventory" ? "newest" : "api";
  const map = new Map<string, Row>();
  let cursor: string | null = null, pages = 0, gen = 0, loading = false, status = "", blocked = "", timer = 0;
  let archived = new Set<number>();
  let myId: number | null = null;
  let confirming: string | null = null, busy: string | null = null, priceFail = false;
  const cardErr = new Map<string, string>();
  const what = mode === "favorites" ? "these favorites" : "this inventory";

  // ── controls ──
  const catSel = h("select", { "aria-label": "Category", onchange: () => { cat = cats.find((x) => x.id === Number(catSel.value)) ?? cat; reset(); } });
  for (const g of [...new Set(cats.map((x) => x.group))]) {
    catSel.append(h("optgroup", { label: g }, ...cats.filter((x) => x.group === g).map((x) => h("option", { value: x.id }, x.label))));
  }
  catSel.value = String(cat.id);
  const dateWord = mode === "inventory" ? "acquired" : "item created";
  const sortOpts: [SortKey, string][] = mode === "inventory"
    ? [["newest", "Newest acquired"], ["oldest", "Oldest acquired"], ["name", "Name A-Z"], ["priceAsc", "Price, low to high"], ["priceDesc", "Price, high to low"], ["rapDesc", "RAP, high to low"], ...(env.valuesOn ? [["valueDesc", "Value, high to low"] as [SortKey, string]] : [])]
    : [["api", "Roblox order"], ["newest", "Newest item"], ["oldest", "Oldest item"], ["name", "Name A-Z"], ["priceAsc", "Price, low to high"], ["priceDesc", "Price, high to low"]];
  const sortSel = h("select", { "aria-label": "Sort", title: `Sorts the items loaded so far (${dateWord} date)`,
    onchange: () => {
      const next = sortSel.value as SortKey, flip = mode === "inventory" && serverOrder(next) !== serverOrder(sort);
      sort = next;
      if (flip && (map.size || loading)) reset(); else render(); // oldest/newest: ask Roblox for the other end of the list
    } }, ...sortOpts.map(([v, l]) => h("option", { value: v }, l)));
  sortSel.value = sort;
  const search = h("input", { class: "rx-search", type: "search", placeholder: "Search name, creator, id…", "aria-label": "Search",
    oninput: () => { clearTimeout(timer); timer = window.setTimeout(render, 120); } });
  const limChk = h("input", { type: "checkbox", onchange: () => render() });
  const archChk = h("input", { type: "checkbox", onchange: () => render() });
  const more = h("button", { class: "rx-btn rx-ghost", onclick: () => fetchPage() }, "Load more");
  const csvBtn = h("button", { class: "rx-btn", onclick: () => {
    const slug = cat.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    download(`roxtra-${mode}-${slug}-${dayKey(Date.now())}.csv`, toCsv(visible(), archived));
  } }, "Download CSV");
  const retry = h("button", { class: "rx-btn rx-ghost", style: { display: "none" }, onclick: () => { const g = gen; priceFail = false; render(); loadPrices([...map.values()].filter((r) => r.price == null && !r.offSale), g); } }, "Retry prices");
  const info = h("div", { class: "rx-note" });
  // ── Limiteds values (inventory.values): Rolimons rows per asset, the header over the grid ──
  const rol = new Map<number, RolimonsItem>(), asked = new Set<number>(), valued = new Map<string, ReturnType<typeof valueRows>[number]>();
  let rolAt: Awaited<ReturnType<typeof rolimonsFor>> = null, full: Collectible[] | null = null, counting = false;
  const vals = h("div", { class: "rx-lv rx-inv-vals", style: { display: "none", margin: "0" } });
  const asColl = (r: Row): Collectible => ({ assetId: r.assetId, userAssetId: r.userAssetId, name: r.name, serial: r.serial, rap: r.rap, stock: r.stock, held: r.held });
  async function loadValues(list: Row[], my: number) {
    if (!env.valuesOn || cat.id !== 0) return;
    const need = list.map((r) => r.assetId).filter((id) => !asked.has(id));
    need.forEach((id) => asked.add(id));
    if (need.length) { const got = await rolimonsFor(need); if (my !== gen) return; if (got) { rolAt = got; got.items.forEach((v, k) => rol.set(k, v)); } }
    for (const r of map.values()) { const v = valueRows([asColl(r)], rol)[0]; valued.set(r.key, v); r.value = v.value || null; }
    render();
  }
  function renderVals() {
    vals.style.display = env.valuesOn && cat.id === 0 && map.size && !blocked ? "" : "none";
    if (vals.style.display) return;
    const rows = full ?? [...map.values()].map(asColl);
    const count = h("button", { class: "rx-btn rx-ghost", disabled: counting, title: "Reads every limited (up to 1,000) to total them; cached for 10 minutes",
      onclick: async () => { counting = true; render(); const my = gen; const l = await loadLimiteds(uid, 10, false); counting = false; if (my !== gen) return;
        if (l && !l.private) { full = l.rows; const got = await rolimonsFor(l.rows.map((x) => x.assetId)); if (my !== gen) return; if (got) { rolAt = got; got.items.forEach((v, k) => rol.set(k, v)); } } render(); } },
      counting ? "Counting…" : "Count all");
    vals.replaceChildren(...limitedsBody({ rows, complete: !!full || !cursor, private: false, at: 0 }, rolAt ? { ...rolAt, items: rol } : null, 6),
      ...(full || !cursor ? [] : [h("div", { class: "rx-lv-foot" }, `Totals cover the ${map.size} limiteds loaded so far. `, count)]));
  }
  let clearArm = 0;
  const clearBtn = h("button", { class: "rx-btn rx-ghost", title: "Unarchive every item, for every Roblox account on this device. Cannot be undone.",
    onclick: async () => {
      if (!clearArm) { clearArm = window.setTimeout(() => { clearArm = 0; clearBtn.textContent = "Clear archive"; }, 4000); clearBtn.textContent = "Click again to clear all"; return; }
      clearTimeout(clearArm); clearArm = 0; await clearAllArchives(); archived = new Set(); clearBtn.textContent = "Archive cleared"; render();
    } }, "Clear archive");
  const banner = h("div", { class: "rx-note", style: { display: "none" } });
  const grid = h("div", { class: "rx-grid" });
  const msg = h("div", { class: "rx-msg" });
  const scroll = h("div", { class: "rx-scroll" }, msg, grid);
  const showArch = env.archiveOn && mode === "inventory";
  const controls = h("div", { class: "rx-bar" }, catSel, search, sortSel,
    h("label", { class: "rx-chk" }, limChk, "Limited only"),
    showArch ? h("label", { class: "rx-chk", title: "Items you archived are hidden from this grid only. Roblox is not told." }, archChk, "Show archived") : null);

  const visible = () => sortRows(filterRows([...map.values()], { text: search.value, limitedOnly: limChk.checked, showArchived: archChk.checked, archived }), sort);

  function card(r: Row): HTMLElement {
    const isArch = archived.has(r.assetId);
    const img = h("img", { class: "rx-th", alt: "", loading: "lazy", width: 150, height: 150 });
    thumb("assets", r.assetId, "150x150").then((u) => { if (u) img.src = u; });
    const price = r.price != null ? (r.price === 0 ? "Free" : R(r.price)) : r.offSale ? "Off sale" : "";
    const lines = [
      price || r.rap != null ? h("div", { class: "rx-price" }, price, price && r.rap != null ? " · " : "", r.rap != null ? `RAP ${R(r.rap)}` : "") : null,
      valued.has(r.key) ? h("div", { class: "rx-sub rx-vals" }, ...valueChips(valued.get(r.key)!)) : null,
      r.serial != null ? h("div", { class: "rx-sub" }, `Serial #${r.serial.toLocaleString()}${r.stock ? ` of ${r.stock.toLocaleString()}` : ""}`) : null,
      r.at != null ? h("div", { class: "rx-sub", title: mode === "inventory" ? "When you got this copy (a traded limited shows the trade date)" : "When the item was created on Roblox" },
        `${mode === "inventory" ? "Got" : "Made"} ${dayKey(r.at)}`) : null,
      r.creator ? h("div", { class: "rx-sub" }, `By ${r.creator}`) : null,
      r.held ? h("div", { class: "rx-sub" }, "On hold") : null,
    ];
    const act: (HTMLElement | null)[] = [];
    if (showArch) act.push(h("button", { class: "rx-mini", onclick: () => toggleArch(r.assetId) }, isArch ? "Restore" : "Archive"));
    if (canUnfavorite(env.unfavOn, myId, uid, mode)) {
      if (confirming === r.key) {
        act.push(h("button", { class: "rx-mini rx-danger", disabled: busy === r.key, onclick: (e: Event) => { if (e.isTrusted) void doUnfavorite(r); } }, busy === r.key ? "Removing…" : "Yes, unfavorite"),
          h("button", { class: "rx-mini", onclick: () => { confirming = null; render(); } }, "Cancel"));
      } else act.push(h("button", { class: "rx-mini", onclick: (e: Event) => { if (!e.isTrusted) return; confirming = r.key; cardErr.delete(r.key); render(); } }, "Unfavorite"));
    }
    return h("div", { class: `rx-card${isArch ? " rx-arch" : ""}`, "data-key": r.key, "data-asset-type": String(cat.id) },
      img, r.limited ? h("span", { class: "rx-lim" }, "LIMITED") : null,
      h("a", { class: "rx-name", href: itemLink(cat, r.assetId), target: "_blank", rel: "noopener", title: r.name }, r.name),
      ...lines,
      confirming === r.key ? h("div", { class: "rx-sub rx-wrap" }, "Remove from your favorites?") : null,
      cardErr.has(r.key) ? h("div", { class: "rx-err" }, cardErr.get(r.key)) : null,
      act.length ? h("div", { class: "rx-act" }, ...act) : null);
  }

  function render() {
    const all = [...map.values()], v = visible();
    const t = totals(all);
    const hiddenArch = showArch && !archChk.checked ? all.filter((r) => archived.has(r.assetId)).length : 0;
    msg.style.display = "none"; grid.style.display = ""; banner.style.display = blocked || !banner.textContent ? "none" : "";
    if (blocked) { msg.replaceChildren(emptyArt("private"), blocked); msg.style.display = ""; grid.style.display = "none"; }
    else if (!v.length) { msg.textContent = loading ? "Loading…" : status ? status : all.length ? "Nothing matches your search and filters." : "No items here."; msg.style.display = ""; }
    grid.replaceChildren(...v.slice(0, DRAW_MAX).map(card));
    const parts = [`Showing ${v.length} of ${all.length} loaded`];
    if (v.length > DRAW_MAX) parts.push(`cards drawn: first ${DRAW_MAX}, the CSV has all ${v.length}`);
    if (hiddenArch) parts.push(`${hiddenArch} archived hidden`);
    if (cat.id === 0 && t.rapCount) parts.push(`RAP total ${R(t.rap)} over ${t.rapCount} items${cursor ? " (loaded so far)" : ""}`);
    else if (cat.prices && t.limited) parts.push(`${t.limited} limited`);
    info.textContent = (status && v.length ? status + " " : "") + parts.join(" · ") + ". Search, sort and filters only cover loaded items."
      + (pages >= MAX_PAGES ? ` Limit of ${MAX_PAGES * 100} reached.` : !cursor && pages ? " That is everything Roblox returned." : "");
    renderVals();
    more.disabled = loading || !cursor || pages >= MAX_PAGES || !!blocked;
    more.textContent = loading ? "Loading…" : "Load more";
    csvBtn.disabled = !v.length;
    retry.style.display = priceFail ? "" : "none";
    if (priceFail) info.textContent = "Prices could not be loaded right now (Roblox is busy). " + info.textContent;
  }

  async function fetchPage() {
    if (loading || blocked) return;
    const my = gen; loading = true; status = ""; render();
    try {
      const r = await rbx<{ data: (RawInv & RawFav)[]; nextPageCursor?: string | null }>(
        requestUrl(mode, uid, cat, cursor, serverOrder(sort)), { private: true, ttl: 60_000, retry429: false });
      if (my !== gen) return;
      const base = map.size;
      let fresh = mode === "favorites" ? normaliseFavorites(r.data as RawFav[], base) : normaliseInventory(r.data as RawInv[], cat.id === 0, base);
      fresh = fresh.filter((x) => !map.has(x.key));
      for (const x of fresh) map.set(x.key, x);
      cursor = r.nextPageCursor || null; pages++;
      loading = false; render();
      void loadPrices(fresh, my);
      void loadValues(fresh, my);
    } catch (e) {
      if (my !== gen) return;
      if (e instanceof ApiError && e.status === 403 && mode === "inventory") blocked = "This inventory is private. Roblox only shows it to its owner.";
      else status = errText(e, what);
    } finally { if (my === gen && loading) { loading = false; render(); } }
  }
  /** One batched catalog call per page: price and Limited flag. getCatalogDetails swallows errors, so an empty answer = failed. */
  async function loadPrices(list: Row[], my: number) {
    if (mode !== "inventory" || !cat.prices || !list.length) return;
    const det = await getCatalogDetails(list.map((x) => x.assetId));
    if (my !== gen) return;
    priceFail = det.size === 0;
    for (const x of mergeDetails(list, det)) if (map.has(x.key)) map.set(x.key, x);
    render();
  }
  function reset() { gen++; map.clear(); valued.clear(); full = null; cursor = null; pages = 0; loading = false; status = ""; confirming = null; busy = null; priceFail = false; cardErr.clear(); fetchPage(); }

  async function toggleArch(assetId: number) {
    const next = toggleArchive([...archived], assetId);
    archived = new Set(next);
    render();
    await saveArchive(uid, next);
  }
  async function doUnfavorite(r: Row) {
    if (busy || !canUnfavorite(env.unfavOn, myId, uid, mode)) return;
    busy = r.key; render();
    try { await unfavorite(uid, r.assetId); map.delete(r.key); confirming = null; }
    catch (e) { cardErr.set(r.key, e instanceof ApiError && e.status === 429 ? "Rate limited, try again in a moment." : "Roblox refused. Nothing was changed."); confirming = null; }
    finally { busy = null; render(); }
  }

  // ── shell ──
  function close() {
    gen++; clearTimeout(timer);
    if (inline) { root.remove(); hidden.forEach((e) => { e.style.display = ""; }); launcher.style.display = ""; launcher.focus(); return; }
    closeAnimated(root, { remove: true, backdrop: true, done: () => launcher.focus() });
  }
  const root = h(inline ? "div" : "dialog", { id: "rx-inv", "aria-label": env.title, oncancel: (e: Event) => { e.preventDefault(); close(); }, onclick: (e: Event) => { if (e.target === root) close(); } },
    h("div", { class: "rx-panel" },
      h("h3", null, env.title, h("button", { class: "rx-x", title: "Close (Esc)", onclick: close }, icon("close", 20))),
      controls, banner, vals, scroll,
      h("div", { class: "rx-bar" }, more, retry, csvBtn, showArch ? clearBtn : null, info)));
  // page mode: Roblox's page content below the title is hidden (not removed) while the panel is open; Close brings it back
  const hidden: HTMLElement[] = [];
  if (inline) {
    root.classList.add("rx-inline");
    for (let el: Element | null = launcher.nextElementSibling; el; el = el.nextElementSibling) if (el instanceof HTMLElement && el.style.display !== "none") { hidden.push(el); el.style.display = "none"; }
    launcher.style.display = "none";
    launcher.after(root);
  } else { document.body.append(root); (root as HTMLDialogElement).showModal(); }
  catSel.disabled = true;
  render();

  (async () => {
    const my = gen;
    if (showArch) archived = new Set(await loadArchive(uid).catch(() => []));
    if (env.unfavOn && mode === "favorites") myId = await viewerId();
    if (my !== gen) return;
    if (mode === "inventory") {
      // can-view-inventory is limited to about 1 call a minute: if Roblox refuses, the page request below still answers 403 for a private inventory.
      const cv = await rbx<{ canView?: boolean }>(canViewUrl(uid), { private: true, ttl: 300_000, retry429: false }).catch(() => null);
      if (my !== gen) return;
      if (cv && cv.canView === false) {
        // Checked live: a private inventory can still list its limiteds (collectibles endpoint), so offer only that view.
        // If Roblox refuses that too, the 403 below turns this into the "private" message.
        cat = cats.find((x) => x.id === 0) ?? cat;
        catSel.replaceChildren(h("option", { value: cat.id }, cat.label)); catSel.value = String(cat.id);
        banner.textContent = "This inventory is private. Roblox still lists the limiteds, so that is all that can be shown here.";
      }
    }
    catSel.disabled = false;
    fetchPage();
  })();
}

