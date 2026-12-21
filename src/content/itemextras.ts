// Adapted from RoValra (GPL-3.0) content/features/catalog/{pricefloor,ownedSince,lastEquipped,recentlyViewed}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Everything ROXTRA adds to the item pages (/catalog/:id, /bundles/:id) and the catalog list (/catalog), one bundle:
//   item page   ONE ROXTRA block under the price (shared/itemblock.ts): Details (fee, price floor, sale timer, price you own it at,
//               RAP after a purchase, friends who own it, other games that sell it, bundles, owned since), Avatar (Wear / Take off),
//               File (Download, Content, Explorer, Versions), Watch (content/watch.ts), History (recently viewed).
//               Plus Updated / Sales rows inside Roblox's own info list.
//   catalog     Owned tick, "12 left" and "Hide owned" on the cards (shared/itemcards.ts).
// Read-only except Wear / Take off, which only sends after you press the button on its confirm card (shared/itemwear.ts).
// Lazy: nothing is requested until the block scrolls into view; the owned-since scan runs only on a click.
// Recently viewed is stored on this machine only (chrome.storage.local), capped at 30.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { icon } from "../shared/icons";
import { ApiError, getFriends, getResaleData, rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { blockRow, injectBlockStyle, removeRow, syncPrices, BLOCK_ID } from "../shared/itemblock";
import { FILE_CSS, dateText, filesRow, fullDate, headerTools } from "../shared/itemfile";
import { catalogCards } from "../shared/itemcards";
import { wearControl } from "../shared/itemwear";
import {
  afterFee, agoText, assetFacts, currentPrice, findInInventory, floorStatus, friendsOwnSub, friendsOwnText, itemKey, listedPrice, mergeOwned,
  normalizeBundles, ownedPrice, parseGames, parseItemPath, parsePrice, pickFriends, priceChange, priceFloorQuery, pushRecent, rapAfter,
  readFriendsCache, removeRecent, saleTimer, sanitizeRecent, soldInUniverses, wasUpdated, writeFriendsCache, isLimitedItem,
  type BundleRef, type Details, type FriendOwners, type InvItem, type ItemType, type OwnedInfo, type Recent,
} from "../shared/itemextras";

const CSS = `
#rx-more .rx-cells{display:flex;flex-wrap:wrap;gap:8px}
#rx-more .rx-cell{background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:8px 12px;min-width:150px;max-width:280px;flex:1 1 170px}
#rx-more .rx-k{font-size:12px;color:var(--rx-text-muted)}#rx-more .rx-v{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
#rx-more .rx-sub{font-size:12px;color:var(--rx-text-muted);margin-top:2px}
#rx-more .rx-pricing .rx-calc{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;padding:12px 0;border-top:1px solid var(--rx-line)}
#rx-more .rx-cell a.text-link{color:var(--rx-text-strong);text-decoration:underline;text-underline-offset:3px;font-weight:500}
#rx-more .rx-pricing input{width:144px;min-height:32px;padding:4px 10px;border-color:var(--rx-text-muted);border-radius:var(--rx-r2);font-weight:400}
#rx-more .rx-calc>label{display:inline-grid;grid-template-columns:76px auto;align-items:center;column-gap:12px;font-weight:700;color:var(--rx-text-strong)}
#rx-more .rx-pricing input::placeholder{color:var(--rx-text-muted)}
#rx-more .rx-tip{font-size:13px;color:var(--rx-text-muted)}
#rx-more .rx-pricing>.rx-tip{margin-bottom:10px}
#rx-more:has(#rx-market) .rx-cell{background:none;padding:0;font-size:14px}
#rx-more:has(#rx-market) .rx-cell:only-child{max-width:none}
#rx-more:has(#rx-market) .rx-cell .rx-v{font-size:14px}
#rx-more .rx-at{color:var(--rx-pos)}#rx-more .rx-above{color:var(--rx-neg)}#rx-more .rx-below{color:var(--rx-warn)}
#rx-more .rx-row{margin-top:8px}
#rx-more input{width:110px;font:inherit;padding:3px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:inherit}
#rx-more .rx-btn{cursor:pointer;font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-0);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px}
#rx-more .rx-bund,#rx-more .rx-sold{display:flex;flex-wrap:wrap;gap:2px 0;align-items:center}
#rx-more .rx-bund .rx-k,#rx-more .rx-sold .rx-k{margin-right:8px}
#rx-more .rx-bund a,#rx-more .rx-sold a{display:inline-block;margin:2px 8px 2px 0;padding:2px 9px;border-radius:99px;background:var(--rx-surface-2);color:var(--rx-link);text-decoration:none;font-weight:600}
#rx-more details{margin-top:8px}#rx-more summary{cursor:pointer;font-weight:700}
#rx-more .rx-list{margin-top:6px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px}
#rx-more .rx-rec{display:flex;gap:8px;align-items:center;background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:5px 8px}
#rx-more .rx-rec img,#rx-more .rx-rec .rx-ph{width:36px;height:36px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
#rx-more .rx-rec a{color:var(--rx-link);font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
#rx-more .rx-rec .rx-meta{min-width:0;flex:1;font-size:12px}
#rx-more .rx-chg{display:inline-block;margin:0 0 0 4px;padding:0 6px;border-radius:99px;background:var(--rx-surface-3);font-weight:700}
#rx-more .rx-chg.rx-down,#rx-more .rx-chg.rx-back{color:var(--rx-pos)}#rx-more .rx-chg.rx-up,#rx-more .rx-chg.rx-off{color:var(--rx-neg)}
#rx-more .rx-since{margin-top:4px;font-size:12px}
#rx-more .rx-x{cursor:pointer;border:0;background:none;color:inherit;opacity:.6;font-size:16px}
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
    { private: true, ttl: 60_000, retry429: false });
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

const CHANGE = { cheaper: ["rx-down", "\u2193 down"], pricier: ["rx-up", "\u2191 up"], offSale: ["rx-off", "now off sale"], backOnSale: ["rx-back", "back on sale"] } as const;
let showChanges = true; // items.recentChanges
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
      const mark = showChanges && ch && ch.kind !== "same" ? CHANGE[ch.kind] : null;
      const chip = mark ? h("span", { class: `rx-chg ${mark[0]}`, title: "Since you last looked" }, ch!.diff ? `${mark[1]} ${R(ch!.diff)}` : mark[1]) : null;
      const pic = h("div", { class: "rx-ph" });
      if (e.type === "Asset") thumb("assets", e.id, "150x150").then((u) => { if (u) pic.replaceWith(h("img", { src: u, alt: "" })); });
      return h("div", { class: "rx-rec" },
        pic,
        h("div", { class: "rx-meta" },
          h("a", { href: hrefOf(e), title: e.name }, e.name),
          h("div", null, now !== undefined ? (now === null ? "Off sale" : R(now)) : e.price != null ? R(e.price) : "", chip, ` · ${agoText(new Date(e.at).toISOString())}`)),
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

/** The item's name as soon as ANY source has it: the title heading (.item-details-name-row, drawn after hydration; plain "h1" can match another
 *  heading before that) or the page title ("Name - Roblox", set when the page is drawn). Bundle pages may not use the same markup, so waiting
 *  for the heading alone could take the whole timeout. "" when neither shows up in time. */
function pageName(ms: number): Promise<string> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const finish = (n: string) => { if (!done && n) { done = true; resolve(n); } };
    void waitFor<HTMLElement>(".item-details-name-row h1, .item-name-container h1", ms).then((h1) => finish((h1?.textContent ?? "").trim()));
    const tick = () => {
      if (done) return;
      const n = document.title.replace(/\s*-\s*Roblox.*$/i, "").trim();
      if (n && !/^roblox$/i.test(n)) return finish(n);
      if (Date.now() - t0 < ms) setTimeout(tick, 250); else if (!done) { done = true; resolve(""); }
    };
    tick();
  });
}

async function recordView(uid: number | null, id: number, type: ItemType): Promise<void> {
  const name = await pageName(15000);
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

function feeCells(d: Details, area: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  const rows: [string, number][] = [];
  const base = typeof d.lowestResalePrice === "number" && d.lowestResalePrice > 0 ? d.lowestResalePrice : null;
  if (base === null) { const p = listedPrice(d); if (p !== null && p > 0 && d.priceStatus !== "Off Sale") rows.push(["Price", p]); }
  if (typeof d.price === "number" && d.price > 0 && !d.isOffSale && d.priceStatus !== "Off Sale" && d.price !== base && !rows.some((r) => r[1] === d.price)) rows.push(["Sale price", d.price]);
  for (const [label, p] of rows) {
    const f = afterFee(p);
    out.push(cell(`You receive (${label.toLowerCase()})`, R(f.receive), `after the 30% fee (${R(f.fee)}) on ${R(p)}`));
  }
  const input = h("input", { type: "text", inputmode: "numeric", placeholder: "Your price", "aria-label": "Price to check" });
  const res = h("output", { class: "rx-v" }, "-");
  const fee = h("span", { class: "rx-sub" });
  const update = () => {
    const p = input.value.trim() ? parsePrice(input.value) : base;
    const f = p === null ? null : afterFee(p);
    res.textContent = f ? R(f.receive) : "-";
    fee.textContent = f ? "after the 30% fee of " + R(f.fee) : "after the 30% fee";
  };
  input.addEventListener("input", update);
  if (base !== null) {
    input.placeholder = "Lowest resale";
    const basis = h("span", { class: "rx-basis", "data-price": base }, "Lowest resale: " + R(base));
    const calc = h("div", { class: "rx-calc" }, h("label", null, "Sell at ", input), basis,
      h("span", null, "You receive ", res), fee);
    area.insertBefore(calc, area.querySelector(".rx-data"));
    update();
    syncPrices(area);
  } else if (isLimitedItem(d)) { // only items you can resell (owner 2026-12-19: not on non-tradable items / bundles)
    out.push(h("div", { class: "rx-cell rx-calc" }, h("div", { class: "rx-k" }, "If you sell at"), h("div", null, input, " → ", res), h("div", { class: "rx-sub" }, "Robux you keep after the 30% fee")));
  }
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

// ── new cells ────────────────────────────────────────────────────────────────
const FRIENDS_KEY = "rx.itm.friends";
const OWNER_BATCH = 8;

const friendsRaw = () => { try { return sessionStorage.getItem(FRIENDS_KEY); } catch { return null; } };
/** The answer kept for this tab (10 minutes), or null. Reading it sends nothing. */
const cachedFriends = (uid: number, id: number, type: ItemType) => readFriendsCache(friendsRaw(), uid, itemKey({ id, type }), Date.now());

/** Which of your friends own this item. Runs ONLY from the click on "Check which friends own this": their inventories are asked one by
 *  one (Roblox has no batch for it), at most FRIEND_CHECK_CAP of them, 8 at a time. The answer is kept for this tab for 10 minutes.
 *  A rate limit (429) stops the asking, is reported, and is not cached. */
async function friendsOwn(uid: number, id: number, type: ItemType): Promise<FriendOwners | null> {
  const key = itemKey({ id, type });
  const raw = friendsRaw();
  const hit = cachedFriends(uid, id, type);
  if (hit) return hit;
  const all = (await getFriends(uid).catch(() => null))?.data ?? [];
  if (!all.length) return null;
  const list = pickFriends(all);
  const owners: FriendOwners["owners"] = [];
  let checked = 0, limited = false;
  for (let i = 0; i < list.length && !limited; i += OWNER_BATCH) {
    await Promise.all(list.slice(i, i + OWNER_BATCH).map(async (f) => {
      try {
        const v = await rbx<unknown>(`https://inventory.roblox.com/v1/users/${f.id}/items/${type}/${id}/is-owned`, { ttl: 600_000, retry429: false });
        if (typeof v !== "boolean") return;
        checked++;
        if (v) owners.push({ id: f.id, name: f.displayName || f.name });
      } catch (e) { if (e instanceof ApiError && e.status === 429) limited = true; /* 403 etc.: a hidden inventory, not counted */ }
    }));
  }
  const order = new Map(list.map((f, i) => [f.id, i]));
  owners.sort((x, y) => (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0)); // the friends list order, not whichever answer came first
  const res: FriendOwners = { owners, checked, total: all.length, ...(limited ? { stopped: true } : {}) };
  if (!limited) { try { sessionStorage.setItem(FRIENDS_KEY, writeFriendsCache(raw, uid, key, res, Date.now())); } catch { /* storage full or blocked */ } }
  return res;
}

/** Games that sell this item. The catalog details usually say; else the marketplace-items record of the collectible does. */
async function soldIn(d: Details): Promise<{ id: number; name: string; placeId: number }[]> {
  let ids = soldInUniverses(d);
  if (!ids.length && d.collectibleItemId) {
    const r = await rbx<unknown>("https://apis.roblox.com/marketplace-items/v1/items/details", { method: "POST", body: { itemIds: [d.collectibleItemId] }, ttl: 600_000, retry429: false }).catch(() => null);
    const first = Array.isArray(r) ? r[0] : (r as { data?: unknown[] } | null)?.data?.[0];
    ids = soldInUniverses(first as Parameters<typeof soldInUniverses>[0]);
  }
  if (!ids.length) return [];
  const g = await rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 600_000, retry429: false }).catch(() => null);
  return parseGames(g, ids);
}

/** Friends cell: the cached answer when there is one, else a small link that runs the lookup on click (nothing is requested before). */
function friendsCell(uid: number, id: number, type: ItemType, d: Details, since: boolean): HTMLElement {
  const v = h("div", { class: "rx-v" });
  const sub = h("div", { class: "rx-sub", role: "status" });
  const label = h("div", { class: "rx-k" }, "Friends");
  label.hidden = true;
  // bundles are dated through their first asset (they are bought together)
  const asset = type === "Asset" ? { id, assetType: d.assetType } : d.bundledItems?.find((i) => i.type === "Asset" && i.assetType);
  const show = (f: FriendOwners) => {
    label.hidden = false; v.textContent = friendsOwnText(f.owners.length); sub.textContent = friendsOwnSub(f);
    if (since && f.owners.length && asset?.assetType) void (import(/* @vite-ignore */ chrome.runtime.getURL("content/friendsince-ui.js")) as Promise<typeof import("./friendSince")>)
      .then((m) => sub.after(m.sinceLink(f.owners, asset.id, asset.assetType!))).catch(() => {});
  };
  const hit = cachedFriends(uid, id, type);
  if (hit) show(hit);
  else {
    const link = h("a", { class: "text-link", href: "#", role: "button", title: "Asks Roblox about up to 100 of your friends, a few at a time" }, "Check which friends own this");
    link.addEventListener("click", async (e) => {
      e.preventDefault();
      if (link.dataset.busy) return;
      label.hidden = false;
      link.dataset.busy = "1"; link.textContent = "Checking…";
      const f = await friendsOwn(uid, id, type).catch(() => null);
      if (f) { link.remove(); show(f); } else { link.textContent = "Could not check. Try again"; delete link.dataset.busy; }
    });
    v.append(link);
  }
  return h("div", { class: "rx-cell" }, label, v, sub);
}

function timerCell(t: NonNullable<ReturnType<typeof saleTimer>>): HTMLElement {
  const c = cell("Leaves sale in", t.text, new Date(t.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
  c.title = "Roblox hides the end of a limited-time sale; this is its exact time";
  return c;
}

async function rapCell(d: Details, id: number): Promise<HTMLElement | null> {
  if (!isLimitedItem(d)) return null;
  const price = d.lowestResalePrice;
  if (typeof price !== "number" || price <= 0) return null;
  // marketplace-sales has today's RAP; economy's resale-data stopped updating on 2025-01-31 (fallback for items without a collectible id)
  const cid = d.collectibleItemId;
  const resale = await (cid ? rbx<{ recentAveragePrice?: number }>(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resale-data`, { ttl: 600_000, retry429: false }) : getResaleData(id)).catch(() => null);
  const rap = resale?.recentAveragePrice ?? 0;
  const after = rapAfter(rap, price);
  if (after === null) return null;
  return h("div", { class: "rx-tip", "data-price": price, "data-rap": rap,
    title: "Estimate: assumes RAP moves a tenth of the way towards each sale price" },
    h("span", { class: "rx-now" }, "RAP now " + R(rap) + ". "),
    "Estimated RAP after buying at lowest resale", h("span", { class: "rx-source" }, " (" + R(price) + ")"),
    ": " + R(after) + ". Roblox does not publish how RAP moves.");
}

// ── details row ──────────────────────────────────────────────────────────────
async function fill(row: HTMLElement, cells: HTMLElement, strip: HTMLElement, id: number, type: ItemType, uid: number | null, s: Settings) {
  const d = await getDetails(id, type).catch(() => null);
  if (!d) { removeRow("details"); return; } // Roblox would not answer: no empty Details row left behind
  if (s["items.recent"]) void recorded.then(() => updateRecentPrice(uid, id, type, currentPrice(d))).catch(() => {});
  if (s["items.saleTimer"]) { const t = saleTimer(d); if (t) cells.append(timerCell(t)); }
  const area = row.closest("#rx-more")!.querySelector<HTMLElement>(".rx-pricing")!;
  if (uid && d.owned && s["items.ownedPrice"]) {
    const p = ownedPrice(d);
    if (p !== null) {
      const price = cell("Price (you own this)", p === 0 ? "Free" : R(p), p === d.lowestResalePrice ? "Lowest resale" : "");
      price.dataset.ownedPrice = String(p);
      cells.append(price);
      syncPrices(area);
    }
  }
  if (s["items.fee"]) cells.append(...feeCells(d, area));
  if (uid && d.owned && s["items.owned"]) cells.append(ownedCell(d, id, type, true));

  const tasks: Promise<void>[] = [];
  if (s["items.rapAfter"] && type === "Asset") {
    tasks.push(rapCell(d, id).then((tip) => {
      if (!tip) return;
      area.insertBefore(tip, area.querySelector(".rx-data"));
      syncPrices(area);
    }).catch(() => {}));
  }
  if (s["items.priceFloor"] && uid) {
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
  if (s["items.friendsOwn"] && uid) cells.append(friendsCell(uid, id, type, d, s["items.friendsOwnSince"] === true));
  if (s["items.soldIn"]) {
    tasks.push(soldIn(d).then((games) => {
      if (!games.length) return;
      strip.append(h("div", { class: "rx-row rx-sold" }, h("div", { class: "rx-k" }, "Also sold in these games"),
        games.map((g) => h("a", { href: `/games/${g.placeId}/${slug(g.name)}`, title: g.name }, g.name))));
    }).catch(() => {}));
  }
  if (s["items.bundles"] && type === "Asset") {
    tasks.push((async () => {
      const b: BundleRef[] = normalizeBundles(await getBundlesOf(id).catch(() => null));
      if (!b.length) return;
      strip.append(h("div", { class: "rx-row rx-bund" }, h("div", { class: "rx-k" }, `Comes in ${b.length} bundle${b.length === 1 ? "" : "s"}`),
        b.map((x) => h("a", { href: `/bundles/${x.id}/${slug(x.name)}`, title: `${x.count} items${x.price !== null ? ` · ${R(x.price)}` : ""}` }, `${x.name}${x.price !== null ? ` · ${R(x.price)}` : ""}`))));
    })());
  }
  // RoGold-derived "Items in this bundle" (shared/bundleids.ts), a lazy module: only bundle pages ever load it
  if (s["items.bundleIds"] && type === "Bundle") {
    tasks.push((import(/* @vite-ignore */ chrome.runtime.getURL("content/bundleids-ui.js")) as Promise<typeof import("../shared/bundleids")>).then((m) => {
      const ids = m.bundleIdsRow(d.bundledItems);
      if (!ids) return;
      injectStyle("rx-bundleids", m.BUNDLE_IDS_CSS);
      strip.append(ids);
    }).catch(() => {}));
  }
  // Wear / Take off: only on assets you own, in its own row
  if (s["items.wear"] && uid && d.owned && type === "Asset" && d.assetType) {
    tasks.push((async () => {
      const name = (d.name ?? document.querySelector(".item-details-name-row h1")?.textContent ?? "").trim() || `Item ${id}`;
      const ctl = await wearControl({ id, name, assetTypeId: d.assetType! });
      if (!ctl) return;
      const body = await blockRow("wear", "Avatar", 20);
      body?.replaceChildren(ctl);
    })().catch(() => {}));
  }
  await Promise.all(tasks);
  if (!cells.childElementCount) cells.remove();
  if (!row.querySelector(".rx-cells, .rx-row")) removeRow("details");
}

async function mountItem(route: { id: number; type: ItemType }, s: Settings) {
  const { id, type } = route;
  const uid = await viewerId();
  showChanges = s["items.recentChanges"] !== false;
  if (s["items.recent"]) { recorded = recordView(uid, id, type).catch(() => {}); }

  injectBlockStyle();
  injectStyle("roxtra-itemextras", CSS + FILE_CSS);
  // The price area stays mounted even when there are no remaining Details cells.
  const body = await blockRow("details", "Details", 10);
  if (!body || body.querySelector(".rx-strip")) return;
  const cells = h("div", { class: "rx-cells" });
  const strip = h("div", { class: "rx-strip" }, cells);
  body.append(strip);
  if (s["items.recent"] && uid) { const hist = await blockRow("history", "History", 50); hist?.append(recentSection(uid)); } // logged out: no history is kept, so no row

  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void fill(body.parentElement!, cells, strip, id, type, uid, s).catch(() => {});
  }, { rootMargin: "300px" });
  io.observe(body);
}

// ── Updated / Sales rows (inside Roblox's own info list) and the File row ────
type Econ = ReturnType<typeof assetFacts> & { creatorId: number; creatorType: string };
const ROWS = "#item-details .item-info-row-container";
const posInt = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

/** A native-looking info row (same classes as Roblox's own "Created" row). */
function infoRow(label: string, content: Node | string, key: string): HTMLElement {
  return h("div", { class: "clearfix item-info-row-container", "data-rx-row": key },
    h("div", { class: "font-header-1 text-subheader text-label text-overflow row-label" }, label),
    typeof content === "string" ? h("span", { class: "font-body text" }, content) : h("div", { class: "row-content" }, content));
}

/** Insert our rows after Roblox's Created row (or before Description), and put them back if Roblox redraws the section for a while. */
function placeRows(rows: HTMLElement[]) {
  const put = () => {
    const all = [...document.querySelectorAll<HTMLElement>(ROWS)].filter((r) => !r.dataset.rxRow);
    if (!all.length) return;
    const created = all.find((r) => /^\s*Created\s*$/i.test(r.querySelector(".row-label")?.textContent ?? ""));
    const desc = all.find((r) => r.classList.contains("toggle-target"));
    let after: Element | null = created ?? (desc ? desc.previousElementSibling : all[all.length - 1]);
    for (const row of rows) { if (after && after.nextElementSibling !== row) after.after(row); after = row; }
  };
  put();
  const sec = document.querySelector("#item-details");
  if (!sec) return;
  const mo = watchList(sec, () => { if (rows.some((r) => !r.isConnected)) put(); }, 100);
  setTimeout(() => mo.disconnect(), 20000);
}

async function itemFacts(s: Settings, id: number, type: ItemType): Promise<void> {
  const wantRows = s["item.updatedSales"] === true && type === "Asset";
  const wantFiles = s["item.assetTools"] === true && type === "Asset";
  if (!wantRows && !wantFiles) return;
  const first = await waitFor(ROWS, 25000);
  if (!first) return;
  injectStyle("roxtra-itemextras", CSS + FILE_CSS);
  const econ = await rbx<Record<string, unknown>>(`https://economy.roblox.com/v2/assets/${id}/details`, { ttl: 300_000, retry429: false })
    .then((j): Econ => { const c = (j?.Creator ?? {}) as Record<string, unknown>; return { ...assetFacts(j), creatorId: posInt(c.CreatorTargetId ?? c.Id), creatorType: String(c.CreatorType ?? "") }; })
    .catch(() => null);
  if (wantRows && econ) {
    const rows: HTMLElement[] = [];
    const created = [...document.querySelectorAll<HTMLElement>(ROWS)].find((r) => /^\s*Created\s*$/i.test(r.querySelector(".row-label")?.textContent ?? ""));
    const cv = created?.querySelector<HTMLElement>(".row-label + *");
    if (cv && econ.created && !cv.title) cv.title = fullDate(econ.created); // exact time on hover; the text stays Roblox's
    if (wasUpdated(econ.created, econ.updated)) { const r = infoRow("Updated", dateText(econ.updated!), "updated"); (r.lastElementChild as HTMLElement).title = fullDate(econ.updated!); rows.push(r); }
    if (econ.sales) rows.push(infoRow("Sales", econ.sales.toLocaleString(), "sales"));
    if (rows.length) placeRows(rows);
  }
  if (wantFiles && econ?.typeId) {
    const name = (document.querySelector(".item-details-name-row h1")?.textContent ?? "").trim() || `asset-${id}`;
    let versionsFor: number | null = null;
    if (s["item.versions"] === true && econ.creatorId) {
      const uid = await viewerId();
      if (uid && econ.creatorType === "User" && econ.creatorId === uid) versionsFor = id;
      else if (uid && econ.creatorType === "Group") {
        const roles = await rbx<{ data?: { group?: { id?: number }; role?: { rank?: number } }[] }>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 600_000, retry429: false }).catch(() => null);
        if (roles?.data?.some((g) => g.group?.id === econ.creatorId && (g.role?.rank ?? 0) >= 254)) versionsFor = id; // owner and admin ranks
      }
    }
    injectBlockStyle();
    const body = await blockRow("file", "File", 30);
    const row = body && !body.childElementCount ? filesRow(id, name, econ.typeId, versionsFor) : null;
    if (row && body) body.append(row);
    const right = document.querySelector<HTMLElement>(".item-name-container > .right");
    if (right && !right.querySelector(".rx-hdr-tools")) {
      const say = (t: string) => { const n = row?.querySelector<HTMLElement>(".rx-bx-note"); if (n) n.textContent = t; else right.title = t; };
      right.prepend(headerTools(id, name, econ.typeId, say));
    }
  }
}

async function mountLanding(s: Settings) {
  showChanges = s["items.recentChanges"] !== false;
  const uid = await viewerId();
  if (!uid) return; // logged out: no history is kept for anyone, so no section
  const anchor = await waitFor<HTMLElement>(".catalog-results, #catalog-container", 10000);
  if (!anchor) return;
  injectBlockStyle();
  injectStyle("roxtra-itemextras", CSS);
  const sec = h("section", { id: BLOCK_ID, class: "rx-solo" }, recentSection(uid));
  anchor.insertAdjacentElement("beforebegin", sec);
}

loadSettings().then((s) => {
  const route = parseItemPath(location.pathname);
  if (route) {
    void itemFacts(s, route.id, route.type); // Updated / Sales rows and the File row have their own switches
    if (s["items.extras"]) void mountItem(route, s);
  } else if (/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/catalog\/?$/i.test(location.pathname)) {
    if (s["catalog.ownedMarker"] === true || s["catalog.leftCount"] === true) {
      void catalogCards({ owned: s["catalog.ownedMarker"] === true, hideOwned: s["catalog.hideOwned"] === true, left: s["catalog.leftCount"] === true });
    }
    if (s["items.extras"] && s["items.recent"]) void mountLanding(s);
  }
});
