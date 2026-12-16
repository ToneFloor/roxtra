// BTRoblox-style extras that ROXTRA did not have yet (feature ideas from BTRoblox; all code, CSS and icons are ROXTRA's own).
// One small bundle, routed by page:
//   /catalog (list)          owned tick on item cards                     catalog.ownedMarker
//   /catalog/N, /bundles/N   Updated date + sales rows; File row with      item.updatedSales, item.assetTools, item.versions
//                            Download / Content / Explorer / Versions
//   /games/N                 compact badge stats                          games.compactBadges
//   /users/N/profile         inventory section + public outfits          profile.inventory
//   /home                    player counts on game tiles that lack one    home.playerCounts
// Efficiency: one settings read; the shared waitFor; observers only on the list a feature decorates (never the page);
// requests only for cards on screen (IntersectionObserver), batched, cached for the tab; the Explorer window and the
// model parser are a separate module (content/explorer-ui.js) imported on the first click.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { sectionHead } from "../shared/sectionHead";
import { ApiError, rbx, thumb } from "../shared/api";
import { AVATAR_CSS, CATS_CSS } from "../shared/avatarView";
import { buildOutfitsPanel, OUTFIT_CSS } from "../shared/outfitView";
import { viewerId } from "../shared/session";
import { assetFileMessage, fetchAssetBytes, isXmlModel, saveBytes } from "../shared/assetfile";
import {
  assetFacts, cardItem, compactBadgeStat, fileName, INV_CATEGORIES, isModelType, itemKey, ownedFromBatch, parseInventory,
  parseVersions, playingText, readOwnedCache, universeFromHref, wasUpdated, writeOwnedCache, type ItemRef, type Version,
} from "../shared/btrextras";

const CSS = `
:is(.rx-bx-btn,.rx-bx-vers,.rx-pi-foot,.rx-pi-grid,.rx-outfits,.rx-pc)[hidden]{display:none!important}
.rx-own-host{position:relative}
.rx-own{position:absolute;top:6px;right:6px;z-index:2;display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-pos);border:1px solid color-mix(in srgb,var(--rx-pos) 40%,transparent);box-shadow:var(--rx-shadow-1);font:600 12px/1 var(--rx-font);pointer-events:none;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-bx-files{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rx-bx-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);cursor:pointer}
.rx-bx-btn:hover{background:var(--rx-hover)}.rx-bx-btn:disabled{opacity:.55;cursor:default}
.rx-bx-note{display:block;margin-top:4px;color:var(--rx-text-muted);font-size:12px}
.rx-bx-vers{margin-top:8px;display:grid;gap:4px;max-height:220px;overflow:auto;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-bx-ver{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:var(--rx-r1);background:var(--rx-surface-2);font-size:13px}
.rx-bx-ver span{flex:1;color:var(--rx-text-muted)}.rx-bx-ver b{color:var(--rx-text-strong);min-width:42px}
#rx-pinv{margin-top:24px}
#rx-pinv .rx-sec-head{cursor:pointer;margin-bottom:0}
#rx-pinv .rx-cats{margin:var(--rx-s3) 0}
/* heading like the profile's other ones ("Favorites >"): no mark, arrow next to the title */
#rx-pinv .rx-sec-mark,#rx-pinv.rx-min .rx-pi-tg~.rx-sec-icon{display:none!important}
#rx-pinv .rx-sec-head{gap:0}
#rx-pinv .rx-sec-sp,#rx-pinv .rx-pi-tg~.rx-sec-icon{order:1}
#rx-pinv .rx-pi-tg svg{transition:transform var(--rx-dur-2) var(--rx-ease)}
#rx-pinv.rx-min .rx-pi-tg svg{transform:rotate(-90deg)}
#rx-pinv .rx-pi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;min-height:60px}
#rx-pinv .rx-pi-card{display:flex;flex-direction:column;gap:6px;color:var(--rx-text);text-decoration:none;min-width:0;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-pinv .rx-pi-pic{aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-2);overflow:hidden;display:flex;align-items:center;justify-content:center}
#rx-pinv .rx-pi-pic img{width:100%;height:100%;object-fit:contain}
#rx-pinv .rx-pi-name{font-size:13px;font-weight:600;color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-pinv .rx-pi-card:hover .rx-pi-name{text-decoration:underline}
#rx-pinv .rx-pi-foot{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:12px}
#rx-pinv .rx-pi-msg{grid-column:1/-1;padding:24px 8px;text-align:center;color:var(--rx-text-muted)}
#rx-pinv .rx-pi-pager{color:var(--rx-text-muted);font-size:13px;min-width:60px;text-align:center}
.rx-pc{display:inline-flex;align-items:center;gap:3px;margin-left:auto;color:var(--rx-text-muted);font:500 12px/1 var(--rx-font);white-space:nowrap}
.rx-pc-row{display:flex;align-items:center;gap:8px}
`;
const STYLE = "rx-bx-style";
const path = location.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "");
const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
const posInt = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

/** Run `fn` (debounced) whenever `root`'s subtree changes. Scoped to one list, never the page. */
function watchList(root: Element, fn: () => void, ms = 200): MutationObserver {
  let t = 0;
  const mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(fn, ms); });
  mo.observe(root, { childList: true, subtree: true });
  return mo;
}

// ── catalog list: owned tick ─────────────────────────────────────────────────
const OWNED_KEY = "rx.btr.owned";
const IS_OWNED_BUDGET = 60; // per page load, only if Roblox's batch reply has no ownership flag

async function ownedMarkers(): Promise<void> {
  const uid = await viewerId();
  if (!uid) return; // logged out: nothing to mark
  const results = await waitFor<HTMLElement>("#results .catalog-item-container, .results-container .catalog-item-container", 25000);
  if (!results) return;
  injectStyle(STYLE, CSS);
  const read = () => { try { return readOwnedCache(sessionStorage.getItem(OWNED_KEY), uid, Date.now()); } catch { return {}; } };
  let cache = read();
  let budget = IS_OWNED_BUDGET;
  const queue = new Map<string, ItemRef>();
  let timer = 0;

  const mark = (key: string, owned: boolean) => {
    if (!owned) return;
    document.querySelectorAll<HTMLElement>(`.catalog-item-container[data-rx-key="${key}"]`).forEach((card) => {
      const host = card.querySelector<HTMLElement>(".item-card-thumb-container");
      if (!host || host.querySelector(":scope > .rx-own")) return;
      host.classList.add("rx-own-host");
      host.append(h("span", { class: "rx-own", title: "You own this", "aria-label": "Owned" }, icon("check", 12), "Owned"));
    });
  };
  const save = (got: Map<string, boolean>) => {
    try { sessionStorage.setItem(OWNED_KEY, writeOwnedCache(read(), got, uid, Date.now())); } catch { /* storage full or blocked */ }
    for (const [k, v] of got) { cache[k] = v; mark(k, v); }
  };
  const flush = async () => {
    timer = 0;
    const refs = [...queue.values()].slice(0, 100);
    for (const r of refs) queue.delete(itemKey(r));
    if (!refs.length) return;
    const batch = await rbx<unknown>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: refs.map((r) => ({ itemType: r.type, id: r.id })) }, ttl: 120_000, retry429: false,
    }).catch(() => null);
    let got = ownedFromBatch(batch);
    if (!got) { // no ownership flag in the batch: ask per item, within a small per-page budget
      got = new Map();
      for (const r of refs) {
        if (budget <= 0) break;
        budget--;
        const v = await rbx<unknown>(`https://inventory.roblox.com/v1/users/${uid}/items/${r.type}/${r.id}/is-owned`, { ttl: 600_000, retry429: false }).catch(() => null);
        if (typeof v === "boolean") got.set(itemKey(r), v);
      }
    }
    save(got);
    if (queue.size) timer = window.setTimeout(flush, 150);
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const key = (e.target as HTMLElement).dataset.rxKey ?? "";
      const [type, id] = key.split(":");
      if (!(key in cache)) queue.set(key, { type: type as ItemRef["type"], id: Number(id) });
    }
    if (queue.size && !timer) timer = window.setTimeout(flush, 150);
  }, { rootMargin: "300px 0px" });
  const scan = () => {
    cache = read();
    document.querySelectorAll<HTMLElement>(".catalog-item-container").forEach((card) => {
      const ref = cardItem(card.querySelector("a[href]")?.getAttribute("href"));
      const key = ref ? itemKey(ref) : "";
      if (card.dataset.rxKey === key) return;
      card.dataset.rxKey = key;
      card.querySelector(".rx-own")?.remove();
      if (!ref) return;
      if (key in cache) mark(key, cache[key]); else io.observe(card);
    });
  };
  scan();
  const box = results.closest(".results-container, #results")?.parentElement ?? results.parentElement;
  if (box) watchList(box, scan, 250);
}

// ── item page ────────────────────────────────────────────────────────────────
type Econ = ReturnType<typeof assetFacts> & { creatorId: number; creatorType: string };
const ROWS = "#item-details .item-info-row-container";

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

type WinOpts = { id: number; name: string; mode: "explorer" | "content"; version?: number };
type ExplorerMod = { openAssetWindow: (o: WinOpts) => Promise<void> };
let explorerMod: Promise<ExplorerMod> | null = null;
function openWindow(o: WinOpts): Promise<void> {
  const p: Promise<ExplorerMod> = explorerMod ?? (import(/* @vite-ignore */ chrome.runtime.getURL("content/explorer-ui.js")) as Promise<ExplorerMod>)
    .catch((e: unknown) => { explorerMod = null; throw e; });
  explorerMod = p;
  return p.then((m) => m.openAssetWindow(o));
}

function filesRow(id: number, name: string, typeId: number, versionsFor: number | null): HTMLElement {
  const note = h("span", { class: "rx-bx-note", role: "status", "aria-live": "polite" });
  const btn = (label: string, ic: Parameters<typeof icon>[0], title: string, run: (b: HTMLButtonElement) => Promise<void>) => {
    const b = h("button", { type: "button", class: "rx-bx-btn", title }, icon(ic, 14), label) as HTMLButtonElement;
    b.addEventListener("click", async () => {
      b.disabled = true; note.textContent = "";
      try { await run(b); } catch (e) { note.textContent = e instanceof Error && e.message === "window" ? "Couldn't open the window. Reload the page and try again." : assetFileMessage(e); }
      finally { b.disabled = false; }
    });
    return b;
  };
  const box = h("div", { class: "rx-bx-files" });
  box.append(btn("Download", "arrow-down", "Save this item's file (.rbxm) to open in Roblox Studio", async () => {
    const bytes = await fetchAssetBytes(id);
    saveBytes(bytes, fileName(name, id, isXmlModel(bytes)));
  }));
  if (isModelType(typeId)) {
    const open = (mode: "explorer" | "content") => async () => { await openWindow({ id, name, mode }).catch((e) => { throw e instanceof Error && /import|module|fetch/i.test(e.message) ? new Error("window") : e; }); };
    box.append(btn("Content", "external", "Images, meshes and other assets this item uses", open("content")),
      btn("Explorer", "layout", "See what is inside this item's file", open("explorer")));
  }
  const wrap = h("div", null, box);
  if (versionsFor) {
    const list = h("div", { class: "rx-bx-vers", hidden: true });
    let cursor = "", loaded = false;
    const more = h("button", { type: "button", class: "rx-bx-btn", hidden: true }, "Load more");
    const load = async () => {
      const r = await rbx<unknown>(`https://develop.roblox.com/v1/assets/${id}/saved-versions?limit=25&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 60_000, retry429: false })
        .catch((e) => { throw e instanceof ApiError && (e.status === 401 || e.status === 403) ? new Error("noaccess") : e; });
      const { list: vs, next } = parseVersions(r);
      list.append(...vs.map((v: Version) => h("div", { class: "rx-bx-ver" }, h("b", null, `v${v.n}`), h("span", { title: v.created ? fullDate(v.created) : "" }, v.created ? dateText(v.created) : ""),
        h("button", { type: "button", class: "rx-bx-btn", title: `Save version ${v.n}`, onclick: async (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement; b.disabled = true; note.textContent = "";
          try { const bytes = await fetchAssetBytes(id, v.n); saveBytes(bytes, fileName(`${name} v${v.n}`, id, isXmlModel(bytes))); } catch (err) { note.textContent = assetFileMessage(err); } finally { b.disabled = false; }
        } }, icon("arrow-down", 14), "Save"))));
      if (!vs.length && !list.children.length) list.append(h("div", { class: "rx-bx-ver" }, h("span", null, "No saved versions.")));
      cursor = next ?? ""; more.hidden = !cursor;
    };
    more.addEventListener("click", () => { more.disabled = true; load().catch(() => { note.textContent = "Couldn't load more versions."; }).finally(() => { more.disabled = false; }); });
    box.append(btn("Versions", "history", "Every saved version of this asset (yours only)", async (b) => {
      if (!loaded) {
        try { await load(); loaded = true; }
        catch (e) { note.textContent = e instanceof Error && e.message === "noaccess" ? "Only people who can edit this asset can see its versions." : "Couldn't load the versions."; return; }
      }
      list.hidden = !list.hidden;
      b.setAttribute("aria-expanded", String(!list.hidden));
    }));
    wrap.append(list, more);
  }
  wrap.append(note);
  return wrap;
}

async function itemPage(s: Settings, id: number, type: "Asset" | "Bundle"): Promise<void> {
  const wantRows = s["item.updatedSales"] === true && type === "Asset";
  const wantFiles = s["item.assetTools"] === true && type === "Asset";
  if (!wantRows && !wantFiles) return;
  const first = await waitFor(ROWS, 25000);
  if (!first) return;
  injectStyle(STYLE, CSS);
  const econ = await rbx<Record<string, unknown>>(`https://economy.roblox.com/v2/assets/${id}/details`, { ttl: 300_000, retry429: false })
    .then((j): Econ => { const c = (j?.Creator ?? {}) as Record<string, unknown>; return { ...assetFacts(j), creatorId: posInt(c.CreatorTargetId ?? c.Id), creatorType: String(c.CreatorType ?? "") }; })
    .catch(() => null);
  const rows: HTMLElement[] = [];
  if (wantRows && econ) {
    const created = [...document.querySelectorAll<HTMLElement>(ROWS)].find((r) => /^\s*Created\s*$/i.test(r.querySelector(".row-label")?.textContent ?? ""));
    const cv = created?.querySelector<HTMLElement>(".row-label + *");
    if (cv && econ.created && !cv.title) cv.title = fullDate(econ.created); // exact time on hover; the text stays Roblox's
    if (wasUpdated(econ.created, econ.updated)) { const r = infoRow("Updated", dateText(econ.updated!), "updated"); (r.lastElementChild as HTMLElement).title = fullDate(econ.updated!); rows.push(r); }
    if (econ.sales) rows.push(infoRow("Sales", econ.sales.toLocaleString(), "sales"));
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
    rows.push(infoRow("File", filesRow(id, name, econ.typeId, versionsFor), "files"));
  }
  if (rows.length) placeRows(rows);
}

// ── game page: compact badge stats ───────────────────────────────────────────
async function compactBadges(): Promise<void> {
  const box = await waitFor<HTMLElement>(".badge-container", 25000);
  if (!box) return;
  const fix = () => {
    box.querySelectorAll<HTMLElement>(".badge-stats-info").forEach((el) => {
      if (el.dataset.rxCb && el.dataset.rxCb === el.textContent) return;
      const c = compactBadgeStat(el.textContent);
      if (!c) return;
      el.dataset.rxCb = c.text; el.textContent = c.text; el.title = c.title;
    });
  };
  fix();
  watchList(box, fix, 150);
}

// ── profile: inventory ───────────────────────────────────────────────────────
const PAGE = 25;
const OPEN_KEY = "profileInventoryOpen";
// read now: Roblox's router rewrites the hash (to "#!#…") while the page loads. Links come from the hover preview (peek.ts).
const outfitLink = /rx-outfit(?:s|-(\d+))$/.exec(location.hash);

async function profileInventory(uid: number, s: Settings): Promise<void> {
  const [host, st] = await Promise.all([waitFor<HTMLElement>(".profile-content", 25000), chrome.storage.local.get(OPEN_KEY).catch(() => ({} as Record<string, unknown>))]);
  if (!host || document.getElementById("rx-pinv")) return;
  injectStyle(STYLE, `${CSS}${CATS_CSS}${AVATAR_CSS}${OUTFIT_CSS}`);
  let cat: (typeof INV_CATEGORIES)[number] | null = outfitLink ? null : INV_CATEGORIES[0]; // null = the Outfits tab
  let open = !!outfitLink || st[OPEN_KEY] === true, started = false, isPrivate = false;
  const cursors: string[] = [""]; let page = 0, next: string | null = null, busy = false;
  const grid = h("div", { class: "rx-pi-grid" });
  const pager = h("span", { class: "rx-pi-pager", role: "status" });
  const prev = h("button", { type: "button", class: "rx-bx-btn", disabled: true, "aria-label": "Previous page" }, icon("arrow-left", 14), "Previous") as HTMLButtonElement;
  const nxt = h("button", { type: "button", class: "rx-bx-btn", disabled: true, "aria-label": "Next page" }, "Next", icon("arrow-right", 14)) as HTMLButtonElement;
  const foot = h("div", { class: "rx-pi-foot" }, prev, pager, nxt);
  const tab = (label: string, c: typeof cat) => h("button", { type: "button", "aria-pressed": String(c === cat), onclick: () => {
    if (busy || c === cat) return;
    cat = c; cursors.length = 1; page = 0;
    for (const [b, v] of tabs) b.setAttribute("aria-pressed", String(v === c));
    void show();
  } }, label);
  const outfitsTab = tab("Outfits", null);
  const tabs: [HTMLElement, typeof cat][] = [...INV_CATEGORIES.map((c): [HTMLElement, typeof cat] => [tab(c.label, c), c]), [outfitsTab, null]];
  const outfits = buildOutfitsPanel({ uid, showPrices: () => !!s["profile.prices"], onLabel: (t) => { outfitsTab.textContent = t; } });
  const toggle = h("button", { type: "button", class: "rx-sec-icon rx-pi-tg", "aria-controls": "rx-pinv-body", "aria-label": "Show inventory" }, icon("chevron-down", 16));
  const head = sectionHead("Inventory", "Inventory on profiles", [toggle]);
  const body = h("div", { class: "rx-co", id: "rx-pinv-body" }, h("div", { class: "rx-co-in" },
    h("div", { class: "rx-cats", role: "group", "aria-label": "Inventory category" }, tabs.map(([b]) => b)), outfits.el, grid, foot));
  const sec = h("div", { id: "rx-pinv", class: "section" }, head, body);
  const setOpen = (v: boolean) => {
    open = v;
    sec.classList.toggle("rx-min", !v);
    toggle.setAttribute("aria-expanded", String(v));
  };
  setOpen(open);
  // the whole header opens it; its settings button keeps its own click
  head.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (b && b !== toggle) return;
    setOpen(!open);
    void chrome.storage.local.set({ [OPEN_KEY]: open });
    if (open) start();
  });
  const msg = (t: string) => grid.replaceChildren(h("div", { class: "rx-pi-msg", role: "status" }, t));
  const hrefFor = (r: { id: number; type: string }) => r.type === "Place" ? `https://www.roblox.com/games/${r.id}` : /^(Model|Decal|Audio|MeshPart|Plugin|Animation|Video)$/.test(r.type) ? `https://create.roblox.com/store/asset/${r.id}` : `https://www.roblox.com/catalog/${r.id}`;

  async function show() {
    outfits.el.hidden = !!cat; grid.hidden = !cat; foot.hidden = !cat || isPrivate;
    if (!cat) { outfits.ensureLoaded(); return; }
    if (isPrivate) { msg("This inventory is private."); return; } // outfits are public either way
    busy = true; prev.disabled = nxt.disabled = true;
    msg("Loading…");
    const types = cat.types.join(",");
    const r = await rbx<unknown>(`https://inventory.roblox.com/v2/users/${uid}/inventory?assetTypes=${types}&limit=${PAGE}&sortOrder=Desc${cursors[page] ? `&cursor=${encodeURIComponent(cursors[page])}` : ""}`, { ttl: 120_000, retry429: false }).catch((e) => e as Error);
    busy = false;
    if (r instanceof Error) { if (r instanceof ApiError && r.status === 403) { isPrivate = true; void show(); } else msg("Couldn't load the inventory. Try again in a moment."); return; }
    const { rows, next: n } = parseInventory(r);
    next = n;
    pager.textContent = `Page ${page + 1}`;
    prev.disabled = page === 0; nxt.disabled = !next;
    if (!rows.length) { msg(page ? "No more items." : `No ${cat.label.toLowerCase()} to show.`); return; }
    grid.replaceChildren(...rows.map((row) => {
      const pic = h("div", { class: "rx-pi-pic" });
      void thumb("assets", row.id, "150x150").then((u) => { if (u) pic.append(h("img", { src: u, alt: "", loading: "lazy" })); });
      return h("a", { class: "rx-pi-card", href: hrefFor(row), title: row.name }, pic, h("div", { class: "rx-pi-name" }, row.name));
    }));
  }
  prev.addEventListener("click", () => { if (page > 0 && !busy) { page--; void show(); } });
  nxt.addEventListener("click", () => { if (next && !busy) { cursors[page + 1] = next; page++; void show(); } });

  function start() {
    if (started) return;
    started = true;
    if (!cat) { void show(); if (outfitLink?.[1]) outfits.openOutfit(Number(outfitLink[1])); }
    else msg("Loading…");
    busy = !!cat;
    void rbx<{ canView?: boolean }>(`https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { ttl: 300_000, retry429: false }).catch(() => null).then((can) => {
      isPrivate = can?.canView === false; // a failed check is not "private": show() reports its own errors
      busy = false;
      if (cat) void show();
    });
  }
  host.append(sec);
  // nothing is requested while it is closed; left open last time, it loads once it is near the screen
  if (outfitLink) { start(); sec.scrollIntoView({ block: "start" }); }
  else if (open) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "200px 0px" });
    io.observe(sec);
  }
}

// ── home: player counts on game tiles that show none ─────────────────────────
async function homePlayerCounts(): Promise<void> {
  if (!(await viewerId())) return;
  const box = await waitFor<HTMLElement>("#HomeContainer .game-home-page-container", 25000);
  if (!box) return;
  injectStyle(STYLE, CSS);
  const counts = new Map<number, number>();
  const want = new Set<number>();
  let timer = 0;
  const paint = (tile: HTMLElement, n: number) => {
    if (tile.querySelector(".rx-pc")) return;
    const chip = h("span", { class: "rx-pc", title: `${n.toLocaleString()} playing now` }, h("span", { class: "icon-filled-person-play", "aria-hidden": "true" }), playingText(n));
    const foot = tile.querySelector<HTMLElement>(".sdui-game-tile-footer-row, .sdui-game-tile-footer, .wide-game-tile-metadata");
    if (foot) { foot.classList.add("rx-pc-row"); foot.append(chip); } else tile.append(h("div", { class: "rx-pc-row" }, chip));
  };
  const flush = async () => {
    timer = 0;
    const ids = [...want].slice(0, 50);
    ids.forEach((i) => want.delete(i));
    if (!ids.length) return;
    const r = await rbx<{ data?: { id?: number; playing?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 120_000, retry429: false }).catch(() => null);
    for (const g of r?.data ?? []) if (posInt(g.id) && typeof g.playing === "number") counts.set(g.id!, g.playing);
    box.querySelectorAll<HTMLElement>("[data-rx-pc]").forEach((t) => { const n = counts.get(Number(t.dataset.rxPc)); if (n !== undefined) paint(t, n); });
    if (want.size) timer = window.setTimeout(flush, 150);
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const u = Number((e.target as HTMLElement).dataset.rxPc);
      if (counts.has(u)) paint(e.target as HTMLElement, counts.get(u)!); else want.add(u);
    }
    if (want.size && !timer) timer = window.setTimeout(flush, 150);
  }, { rootMargin: "200px" });
  // two tile kinds: SDUI tiles (universe id in the link) and the logged-in Home's classic
  // li.hover-game-tile, whose element id is the universe id (live-checked 2026-12-15)
  const scan = () => box.querySelectorAll<HTMLElement>(".sdui-game-tile:not([data-rx-pc]), li.hover-game-tile:not([data-rx-pc])").forEach((tile) => {
    if (tile.closest(".friend-carousel-container, .react-friends-carousel-container")) return;
    const classic = tile.matches("li.hover-game-tile");
    const u = classic ? (/^\d{1,20}$/.test(tile.id) ? Number(tile.id) : null) : universeFromHref(tile.querySelector("a[href]")?.getAttribute("href"));
    const shown = classic
      ? /playing/i.test(tile.querySelector(".wide-game-tile-metadata, .game-card-info")?.textContent ?? "")
      : !!(tile.querySelector('[data-testid="tile-footer-right"]')?.textContent ?? "").trim();
    tile.dataset.rxPc = u && !shown ? String(u) : "0";
    if (tile.dataset.rxPc !== "0") io.observe(tile);
  });
  scan();
  watchList(box, scan, 300);
}

// ── router ───────────────────────────────────────────────────────────────────
void loadSettings().then((s) => {
  const item = /^\/(catalog|bundles)\/(\d{1,20})(?:\/|$)/i.exec(path);
  const game = /^\/games\/\d{1,20}(?:\/|$)/i.test(path);
  const prof = /^\/users\/(\d{1,20})\/profile/i.exec(path);
  if (/^\/catalog\/?$/i.test(path)) { if (s["catalog.ownedMarker"] === true) void ownedMarkers(); }
  else if (item) void itemPage(s, Number(item[2]), item[1].toLowerCase() === "bundles" ? "Bundle" : "Asset");
  else if (game) { if (s["games.compactBadges"] === true) void compactBadges(); }
  else if (prof) { if (s["profile.inventory"] === true) void profileInventory(Number(prof[1]), s); }
  else if (/^\/home\/?$/i.test(path)) { if (s["home.playerCounts"] === true) void homePlayerCounts(); }
});
