// Adapted from RoValra (GPL-3.0) content/features/catalog/{pricefloor,ownedSince,lastEquipped,recentlyViewed}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// "More details" strip on item pages (/catalog/:id, /bundles/:id), mounted under Roxtra's market panel.
// Read-only: only GETs (plus the CSRF-handshaked catalog details POST that Roblox itself uses for lookups).
// Lazy: nothing is requested until the strip scrolls into view; the owned-since scan runs only on a click.
// Recently viewed is stored on this machine only (chrome.storage.local), capped at 30.
import { itemPanelAnchor } from "../shared/itemanchor";
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import {
  afterFee, agoText, currentPrice, findInInventory, floorStatus, listedPrice, mergeOwned, normalizeBundles,
  parseItemPath, parsePrice, priceChange, priceFloorQuery, pushRecent, removeRecent, sanitizeRecent,
  type BundleRef, type Details, type InvItem, type ItemType, type OwnedInfo, type Recent,
} from "../shared/itemextras";

const CSS = `
#rx-more{margin:16px 0;padding:12px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font-size:13px}
#rx-more h2{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
#rx-more .rx-cells{display:flex;flex-wrap:wrap;gap:8px}
#rx-more .rx-cell{background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:8px 12px;min-width:150px;max-width:280px;flex:1 1 170px}
#rx-more .rx-k{font-size:12px;color:var(--rx-text-muted)}#rx-more .rx-v{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
#rx-more .rx-sub{font-size:12px;color:var(--rx-text-muted);margin-top:2px}
#rx-more .rx-at{color:var(--rx-pos)}#rx-more .rx-above{color:var(--rx-neg)}#rx-more .rx-below{color:var(--rx-warn)}
#rx-more .rx-row{margin-top:8px}
#rx-more input{width:110px;font:inherit;padding:3px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:inherit}
#rx-more .rx-btn{cursor:pointer;font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-0);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px}
#rx-more .rx-bund a{display:inline-block;margin:2px 8px 2px 0;padding:2px 9px;border-radius:99px;background:var(--rx-surface-2);color:var(--rx-link);text-decoration:none;font-weight:600}
#rx-more details{margin-top:8px}#rx-more summary{cursor:pointer;font-weight:700}
#rx-more .rx-list{margin-top:6px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px}
#rx-more .rx-rec{display:flex;gap:8px;align-items:center;background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:5px 8px}
#rx-more .rx-rec img,#rx-more .rx-rec .rx-ph{width:36px;height:36px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
#rx-more .rx-rec a{color:var(--rx-link);font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
#rx-more .rx-rec .rx-meta{min-width:0;flex:1;font-size:12px}
#rx-more .rx-x{cursor:pointer;border:0;background:none;color:inherit;opacity:.6;font-size:16px}
#rx-more.rx-solo{margin:12px 0}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const RECENT_KEY = "roxtra.recentItems";

// viewer: shared/session.ts viewerId() (meta tag first; one API call per tab, shared by every bundle)

// ── Roblox calls (all GET) ───────────────────────────────────────────────────
const getDetails = (id: number, type: ItemType) =>
  rbx<Details>(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=${type}`, { ttl: 300_000, retry429: false });
const getFloor = (query: string) =>
  rbx<{ priceFloor?: number }>(`https://itemconfiguration.roblox.com/v1/items/price-floor?${query}`, { ttl: 600_000, retry429: false });
const getBundlesOf = (assetId: number) =>
  rbx<Parameters<typeof normalizeBundles>[0]>(`https://catalog.roblox.com/v1/assets/${assetId}/bundles?limit=25&sortOrder=Asc`, { ttl: 600_000, retry429: false });
type InvPage = { avatarInventoryItems?: InvItem[]; nextPageToken?: string };
const getInventoryPage = (sort: string, assetType: number, token: string) =>
  rbx<InvPage>(
    `https://avatar.roblox.com/v1/avatar-inventory?sortOption=${sort}&pageLimit=100&itemCategories%5B0%5D.ItemType=1&itemCategories%5B0%5D.ItemSubType=${assetType}${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`,
    { ttl: 60_000, retry429: false });
const getBatchDetails = (items: { id: number; type: ItemType }[]) =>
  rbx<{ data?: (Details & { id: number })[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
    method: "POST", body: { items: items.map((i) => ({ itemType: i.type, id: i.id })) }, ttl: 120_000, retry429: false,
  });

const SCAN_PAGES = 8; // 8 x 100 items of one asset type, at most, per sort order
async function scanInventory(sort: "recentAdded" | "recentEquipped", assetId: number, assetType: number): Promise<InvItem | null> {
  let token = "";
  for (let page = 0; page < SCAN_PAGES; page++) {
    const r = await getInventoryPage(sort, assetType, token);
    const hit = findInInventory(r.avatarInventoryItems, assetId);
    if (hit) return hit;
    token = r.nextPageToken ?? "";
    if (!token) return null;
  }
  return null;
}

// ── recently viewed storage ──────────────────────────────────────────────────
// One object { "<viewer id>": Recent[] }: each account only ever reads and writes its own entry. Logged out (no id): nothing is
// read and nothing is written (older versions kept an "anon" entry; it is never read or touched any more).
async function loadRecent(uid: number | null): Promise<Recent[]> {
  if (!uid) return [];
  const got = await chrome.storage.local.get(RECENT_KEY);
  return sanitizeRecent((got[RECENT_KEY] as Record<string, unknown> | undefined)?.[String(uid)]);
}
async function saveRecent(uid: number | null, list: Recent[]): Promise<void> {
  if (!uid) return;
  const got = await chrome.storage.local.get(RECENT_KEY);
  await chrome.storage.local.set({ [RECENT_KEY]: { ...((got[RECENT_KEY] as object) ?? {}), [String(uid)]: list } });
}

const slug = (s: string) => encodeURIComponent(s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item");
const hrefOf = (e: { id: number; type: ItemType; name: string }) => `/${e.type === "Bundle" ? "bundles" : "catalog"}/${e.id}/${slug(e.name)}`;

let recorded: Promise<void> = Promise.resolve(); // list reads and price updates wait for this visit to be written first
function recentSection(uid: number | null, open = false): HTMLElement {
  const list = h("div", { class: "rx-list" });
  const body = h("div", null);
  let entries: Recent[] = [];
  let loaded = false;

  const draw = (changes: Map<string, Details>) => {
    list.replaceChildren(...entries.map((e) => {
      const d = changes.get(`${e.type}:${e.id}`);
      const now = d ? currentPrice(d) : undefined;
      const ch = d && e.price !== undefined && now !== undefined ? priceChange(e.price, now) : null;
      const chipText = !ch || ch.kind === "same" ? "" : ch.kind === "cheaper" ? `down ${R(ch.diff)}` : ch.kind === "pricier" ? `up ${R(ch.diff)}` : ch.kind === "offSale" ? "now off sale" : "back on sale";
      const pic = h("div", { class: "rx-ph" });
      if (e.type === "Asset") thumb("assets", e.id, "150x150").then((u) => { if (u) pic.replaceWith(h("img", { src: u, alt: "" })); });
      return h("div", { class: "rx-rec" },
        pic,
        h("div", { class: "rx-meta" },
          h("a", { href: hrefOf(e), title: e.name }, e.name),
          h("div", null, now !== undefined ? (now === null ? "Off sale" : R(now)) : e.price != null ? R(e.price) : "", chipText ? ` · ${chipText}` : "", ` · ${agoText(new Date(e.at).toISOString())}`)),
        h("button", { class: "rx-x", title: "Remove from history", onclick: async () => { entries = removeRecent(entries, e.id, e.type); await saveRecent(uid, entries); draw(changes); count(); } }, icon("close", 14)));
    }));
  };
  const sum = h("summary", null, "Recently viewed");
  const count = () => { sum.textContent = `Recently viewed (${entries.length})`; };
  const clear = h("button", { class: "rx-btn", onclick: async () => { entries = []; await saveRecent(uid, []); draw(new Map()); count(); } }, "Clear history");

  const load = async () => {
    if (loaded) return; loaded = true;
    await recorded; // include the page you are on
    entries = await loadRecent(uid);
    count();
    if (!entries.length) { body.replaceChildren(h("div", { class: "rx-sub" }, "Nothing yet. Items you open are listed here (kept on this machine only).")); return; }
    body.replaceChildren(clear, list);
    draw(new Map());
    // One batched lookup, only now that the user opened the list: price change since you last looked.
    const r = await getBatchDetails(entries.map((e) => ({ id: e.id, type: e.type }))).catch(() => null);
    if (!r?.data) return;
    draw(new Map(r.data.map((d) => [`${d.itemType === "Bundle" ? "Bundle" : "Asset"}:${d.id}`, d])));
  };
  const det = h("details", null, sum, body);
  det.addEventListener("toggle", () => { if (det.open) void load(); });
  void recorded.then(() => loadRecent(uid)).then((l) => { entries = l; count(); });
  if (open) { det.open = true; void load(); }
  return det;
}

async function recordView(uid: number | null, id: number, type: ItemType): Promise<void> {
  // The item title lives in .item-details-name-row (plain "h1" can match another heading before hydration).
  const h1 = await waitFor<HTMLElement>(".item-details-name-row h1, .item-name-container h1", 15000);
  const name = (h1?.textContent || document.title.replace(/\s*-\s*Roblox.*$/i, "")).trim();
  if (!name) return;
  const list = await loadRecent(uid);
  const prev = list.find((e) => e.id === id && e.type === type);
  await saveRecent(uid, pushRecent(list, { id, type, name, price: prev?.price, at: Date.now() }));
}
async function updateRecentPrice(uid: number | null, id: number, type: ItemType, price: number | null): Promise<void> {
  const list = await loadRecent(uid);
  const cur = list.find((e) => e.id === id && e.type === type);
  if (!cur || cur.price === price) return;
  cur.price = price;
  await saveRecent(uid, list);
}

// ── strip ────────────────────────────────────────────────────────────────────
const cell = (k: string, v: string, sub: string | Node = "", cls = "") =>
  h("div", { class: "rx-cell" }, h("div", { class: "rx-k" }, k), h("div", { class: "rx-v " + cls }, v), sub ? h("div", { class: "rx-sub" }, sub) : null);

function feeCells(d: Details): HTMLElement[] {
  const out: HTMLElement[] = [];
  const rows: [string, number][] = [];
  if (typeof d.lowestResalePrice === "number" && d.lowestResalePrice > 0) rows.push(["Lowest resale", d.lowestResalePrice]);
  else { const p = listedPrice(d); if (p !== null && p > 0 && d.priceStatus !== "Off Sale") rows.push(["Price", p]); }
  if (typeof d.price === "number" && d.price > 0 && !d.isOffSale && d.priceStatus !== "Off Sale" && !rows.some((r) => r[1] === d.price)) rows.push(["Sale price", d.price]);
  for (const [label, p] of rows) {
    const f = afterFee(p);
    out.push(cell(`You receive (${label.toLowerCase()})`, R(f.receive), `after the 30% fee (${R(f.fee)}) on ${R(p)}`));
  }
  const input = h("input", { type: "text", inputmode: "numeric", placeholder: "Your price", "aria-label": "Price to check" });
  const res = h("span", { class: "rx-v" }, "-");
  input.addEventListener("input", () => {
    const p = parsePrice(input.value);
    res.textContent = p === null ? "-" : `${R(afterFee(p).receive)}`;
  });
  out.push(h("div", { class: "rx-cell" }, h("div", { class: "rx-k" }, "If you sell at"), h("div", null, input, " → ", res), h("div", { class: "rx-sub" }, "Robux you keep after the 30% fee")));
  return out;
}

function ownedCell(d: Details, id: number, type: ItemType, showLastEquipped: boolean): HTMLElement {
  const out = h("div", { class: "rx-sub" }, "");
  const btn = h("button", { class: "rx-btn", onclick: async () => {
    btn.disabled = true; btn.textContent = "Checking...";
    try {
      // Bundles are looked up through their first Asset (the bundle's items are bought together).
      let assetId = id, assetType = d.assetType ?? 0, via = "";
      if (type === "Bundle") {
        const a = d.bundledItems?.find((i) => i.type === "Asset" && i.assetType);
        if (!a) throw new Error("no asset in bundle");
        assetId = a.id; assetType = a.assetType!; via = ` (based on ${a.name ?? "its first item"})`;
      }
      if (!assetType) throw new Error("no asset type");
      let found = await scanInventory("recentAdded", assetId, assetType);
      let info: OwnedInfo = mergeOwned(found);
      if (showLastEquipped && !info.lastEquipped) info = mergeOwned(found, await scanInventory("recentEquipped", assetId, assetType));
      const lines: string[] = [];
      if (info.acquired) lines.push(`Owned since ${new Date(info.acquired).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} (${agoText(info.acquired)})`);
      if (showLastEquipped) lines.push(info.lastEquipped ? `Last equipped ${agoText(info.lastEquipped)}` : "Never equipped, or not in your recent list");
      out.textContent = lines.length ? lines.join(". ") + via : `Not found in the first ${SCAN_PAGES * 100} items of this type.`;
      btn.remove();
    } catch (e) {
      out.textContent = e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Roblox would not share your inventory here." : "Could not look this up right now.";
      btn.disabled = false; btn.textContent = "Try again";
    }
  } }, "When did I get it?");
  return h("div", { class: "rx-cell" }, h("div", { class: "rx-k" }, "You own this"), h("div", null, btn), out);
}

async function fill(strip: HTMLElement, cells: HTMLElement, id: number, type: ItemType, uid: number | null, s: Settings, rg: boolean) {
  const d = await getDetails(id, type).catch(() => null);
  if (!d) return;
  if (s["items.recent"]) void recorded.then(() => updateRecentPrice(uid, id, type, currentPrice(d))).catch(() => {});
  if (s["items.fee"] && !rg) cells.append(...feeCells(d));
  if (uid && d.owned && s["items.owned"]) cells.append(ownedCell(d, id, type, !rg));

  const tasks: Promise<void>[] = [];
  if (s["items.priceFloor"] && !rg && uid) {
    tasks.push((async () => {
      const q = priceFloorQuery(d, type === "Bundle");
      if (!q) return;
      const f = await getFloor(q).catch(() => null); // 401/403 when logged out: hide silently
      if (!f || typeof f.priceFloor !== "number") return;
      const p = listedPrice(d);
      const st = p !== null ? floorStatus(p, f.priceFloor) : null;
      const line = !st ? "" : st.status === "at" ? "Sells at the floor" : st.status === "above" ? `${R(st.diff)} above the floor` : `${R(st.diff)} below the floor`;
      cells.prepend(cell("Price floor", R(f.priceFloor), line || "lowest price Roblox lets creators set", st ? `rx-${st.status}` : ""));
    })());
  }
  if (s["items.bundles"] && !rg && type === "Asset") {
    tasks.push((async () => {
      const b: BundleRef[] = normalizeBundles(await getBundlesOf(id).catch(() => null));
      if (!b.length) return;
      strip.insertBefore(h("div", { class: "rx-row rx-bund" }, h("div", { class: "rx-k" }, `Comes in ${b.length} bundle${b.length === 1 ? "" : "s"}`),
        b.map((x) => h("a", { href: `/bundles/${x.id}/${slug(x.name)}`, title: `${x.count} items${x.price !== null ? ` · ${R(x.price)}` : ""}` }, `${x.name}${x.price !== null ? ` · ${R(x.price)}` : ""}`))), strip.querySelector("details"));
    })());
  }
  await Promise.all(tasks);
  if (!cells.childElementCount) cells.remove();
}

async function mountItem(route: { id: number; type: ItemType }, s: Settings) {
  const { id, type } = route;
  const rg = await deferToRoGold(s);
  const uid = await viewerId();
  if (s["items.recent"]) { recorded = recordView(uid, id, type).catch(() => {}); }

  const cells = h("div", { class: "rx-cells" });
  const strip = h("section", { id: "rx-more" }, h("h2", null, "More details"), cells);
  if (s["items.recent"] && uid) strip.append(recentSection(uid)); // logged out: no history is kept, so no section
  injectStyle("roxtra-itemextras", CSS);

  // Roblox hydrates late; #asset-resale-data-container exists once it has. Roxtra's market panel (item.ts) inserts itself
  // right after that container, so mounting after #rx-market (or the container) keeps the order: resale, market, more details.
  const container = await waitFor<HTMLElement>("#asset-resale-data-container", 15000);
  // Roblox draws the reseller list (and ROXTRA its market panel) a moment after the container exists; wait briefly so the
  // strip lands right after the market panel, not below the resellers.
  const market = document.getElementById("rx-market") ?? (await waitFor<HTMLElement>("#rx-market", 4000));
  const spot = market ? { el: market as Element, where: "afterend" as const } : container ? itemPanelAnchor() : null;
  if (spot) spot.el.insertAdjacentElement(spot.where, strip);
  else ((await waitFor<HTMLElement>("#item-details-container, #item-container", 4000)) ?? document.body).append(strip);

  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void fill(strip, cells, id, type, uid, s, rg).catch(() => {});
  }, { rootMargin: "300px" });
  io.observe(strip);
}

async function mountLanding(s: Settings) {
  const uid = await viewerId();
  if (!uid) return; // logged out: no history is kept for anyone, so no section
  const anchor = await waitFor<HTMLElement>(".catalog-results, #catalog-container", 10000);
  if (!anchor) return;
  injectStyle("roxtra-itemextras", CSS);
  const sec = h("section", { id: "rx-more", class: "rx-solo" }, recentSection(uid));
  anchor.insertAdjacentElement("beforebegin", sec);
}

loadSettings().then((s) => {
  if (!s["items.extras"]) return;
  const route = parseItemPath(location.pathname);
  if (route) void mountItem(route, s);
  else if (s["items.recent"] && /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/catalog\/?$/i.test(location.pathname)) void mountLanding(s);
});
