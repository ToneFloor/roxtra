// Outfit gallery + outfit detail panel (used by the profile Avatar Inspector).
// Lazy by design: the list is one request, thumbnails load (batched) only for cards scrolled into view,
// and an outfit's details are fetched only when you click it (or run "search inside outfits").
import { h } from "./dom";
import { getAvatar, getCatalogDetails, thumb, type AvatarAsset, type CatalogItem } from "./api";
import { bodyColorHexRow, bodyColorRow, groupAssets, itemTile } from "./avatarView";
import {
  assetIdList, costBreakdown, costLabel, diffAssets, filterOutfits, isBodyPart, itemListText, openAllUrls,
  scaleLabel, summarizeCost, type CostSummary,
} from "./outfitMath";
import {
  getOutfitFull, getOutfitsPage, indexOutfits, knownOutfits, rateLimitWait, type OutfitFull, type OutfitRef,
} from "./outfitApi";

// ── 3D ───────────────────────────────────────────────────────────────────────
// The 3D viewer lives in another content script (outfit3d.ts, profile pages). We only ask it to show an outfit
// by firing its documented event, so nothing 3D is bundled here. Roblox builds 3D models for signed-in viewers only.
export const VIEW_3D_EVENT = "roxtra:view-outfit-3d";
export const requestOutfit3d = (outfitId: number) =>
  document.dispatchEvent(new CustomEvent(VIEW_3D_EVENT, { detail: { outfitId } }));

export const OUTFIT_CSS = `
.rx-otools{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin-bottom:12px}
.rx-search{flex:1;min-width:180px;max-width:340px;box-sizing:border-box;padding:6px 10px;border-radius:var(--rx-radius,8px);
 border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));background:var(--color-surface-100,transparent);color:inherit;font:13px system-ui,sans-serif}
.rx-hint{font-size:12px;opacity:.65}
.rx-ocard{cursor:pointer;background:none;border:0;padding:0;text-align:left;color:inherit;font:inherit;min-width:0}
.rx-ocard:hover .rx-imgwrap,.rx-ocard:focus-visible .rx-imgwrap{outline:2px solid var(--color-selection-start,#335fff)}
.rx-ometa{font-size:11px;opacity:.65;margin-top:1px;min-height:13px}
.rx-more{display:block;margin:14px auto 0}
.rx-dhead{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start;margin-bottom:6px}
.rx-render{width:210px;flex:none}
.rx-render .rx-imgwrap{width:210px;height:210px;aspect-ratio:auto}
.rx-dinfo{flex:1;min-width:240px;display:flex;flex-direction:column;gap:9px}
.rx-dname{font-size:18px;font-weight:700;color:var(--color-content-emphasis,inherit);word-break:break-word}
.rx-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.rx-costbox{border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:var(--rx-radius,8px);padding:9px 12px;background:var(--color-surface-200,transparent)}
.rx-costbox .rx-big{font-size:20px;font-weight:700}
.rx-costbox .rx-sub{font-size:12px;opacity:.75;margin-top:3px;line-height:1.35}
.rx-cmp{margin:12px 0;padding:10px 12px;border-radius:var(--rx-radius,8px);background:var(--color-surface-200,rgba(128,128,128,.08))}
.rx-cmp h4{margin:8px 0 6px;font-size:13px}
.rx-note{font-size:12px;padding:8px 0}
.rx-oerr{padding:14px 0;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.rx-costchip{cursor:help}
/* usertagsUi.ts ships a global white .rx-chip (!important): re-assert ours, scoped by id */
#rx-inspector .rx-chip{color:var(--color-content-default,#444)!important;background:var(--color-surface-300,#e6e6ea)!important;border:0!important;padding:2px 8px!important;font-size:11px!important}
.rx-cwrap{position:relative;min-width:0}
.rx-c3d{position:absolute;top:6px;right:6px;cursor:pointer;border:0;border-radius:999px;padding:2px 8px;font:700 11px system-ui,sans-serif;background:rgba(0,0,0,.6);color:#fff;opacity:0}
.rx-cwrap:hover .rx-c3d,.rx-c3d:focus-visible{opacity:1}
`;

// ── Small helpers ────────────────────────────────────────────────────────────
export function costChip(label: string, s: CostSummary): HTMLElement {
  return h("span", { class: "rx-chip rx-costchip", title: `${costBreakdown(s)}${s.exact ? "" : "\n\"+\" = some items could not be priced"}` }, `${label} ${costLabel(s)}`);
}

export async function copyTo(text: string, btn: HTMLButtonElement) {
  let ok = true;
  try {
    // the async API can hang when the tab is not focused: don't wait forever
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 1500))]);
  } catch { // fallback for pages where the async clipboard API is refused or stalls
    const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }) as HTMLTextAreaElement;
    ta.value = text; document.body.append(ta); ta.select();
    ok = document.execCommand("copy"); ta.remove();
  }
  const old = btn.dataset.label ?? (btn.dataset.label = btn.textContent ?? "");
  btn.textContent = ok ? "Copied!" : "Copy failed";
  setTimeout(() => (btn.textContent = old), 1500);
}

function openTabs(urls: string[]) {
  if (!urls.length) return;
  if (urls.length > 8 && !confirm(`Open ${urls.length} item pages in new tabs?`)) return;
  try {
    chrome.runtime.sendMessage({ type: "rx-open-tabs", urls });
  } catch {
    for (const u of urls) window.open(u, "_blank", "noopener");
  }
}

const btn = (label: string, onclick: (e: Event) => void, extra = "") =>
  h("button", { class: `rx-btn ${extra}`.trim(), type: "button", onclick }, label);

function errorBox(e: unknown, what: string, retry: () => void): HTMLElement {
  const wait = rateLimitWait(e);
  return h("div", { class: "rx-oerr" },
    h("div", { class: "rx-msg" }, wait
      ? `Roblox is rate-limiting ${what} right now (about ${wait}s). Logged-out browsing is capped at roughly one request a minute; being logged in raises that.`
      : `Couldn't load ${what}.`),
    btn("Try again", retry));
}

// ── The panel ────────────────────────────────────────────────────────────────
export type PanelOpts = {
  uid: number;
  showPrices: () => boolean;
  /** setting outfit3d.enabled: show "View in 3D" buttons */
  show3d: () => boolean;
  /** called when the list size becomes known, e.g. "Outfits (12+)" */
  onLabel: (text: string) => void;
};

export function buildOutfitsPanel(o: PanelOpts) {
  const root = h("div", { class: "rx-outfits" });
  let outfits: OutfitRef[] = [];
  let nextToken = "";
  let loaded = false;
  let query = "";
  let indexCtl = { cancelled: false };
  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          io!.unobserve(e.target);
          const img = e.target.querySelector("img.rx-img") as HTMLImageElement | null;
          const id = Number((e.target as HTMLElement).dataset.id);
          if (img && !img.src) thumb("users/outfits", id).then((u) => u && (img.src = u));
        }
      }, { rootMargin: "240px" })
    : null;

  const label = () => o.onLabel(outfits.length ? `Outfits (${outfits.length}${nextToken ? "+" : ""})` : "Outfits");

  // ---- list view ----
  const grid = h("div", { class: "rx-grid" });
  const moreWrap = h("div");
  const hint = h("span", { class: "rx-hint" });
  const search = h("input", { class: "rx-search", type: "search", placeholder: "Search outfits by name or item", "aria-label": "Search outfits" }) as HTMLInputElement;
  const indexBtn = btn("Search inside outfits", () => runIndex());
  let debounce = 0;
  search.addEventListener("input", () => { clearTimeout(debounce); debounce = window.setTimeout(() => { query = search.value; drawGrid(); }, 150); });
  const toolbar = h("div", { class: "rx-otools" }, search, indexBtn, hint);
  const listView = h("div", null, toolbar, grid, moreWrap);

  function card(of: OutfitRef): HTMLElement {
    const img = h("img", { class: "rx-img", alt: "", decoding: "async" });
    const full = knownOutfits.get(of.id);
    const c = h("button", { class: "rx-ocard", type: "button", "data-id": of.id, title: of.name, onclick: () => showDetail(of.id, of.name) },
      h("div", { class: "rx-imgwrap" }, img), h("div", { class: "rx-name" }, of.name),
      h("div", { class: "rx-ometa" }, full ? `${full.assets.filter((a) => !isBodyPart(a)).length} items` : ""));
    if (io) io.observe(c); else thumb("users/outfits", of.id).then((u) => u && (img.src = u));
    if (!o.show3d()) return c;
    return h("div", { class: "rx-cwrap" }, c,
      h("button", { class: "rx-c3d", type: "button", title: `View “${of.name}” in 3D`, onclick: () => requestOutfit3d(of.id) }, "3D"));
  }

  function drawGrid() {
    const items = new Map([...knownOutfits].map(([id, f]) => [id, f.assets]));
    const shown = filterOutfits(outfits, query, items);
    grid.replaceChildren(...shown.map(card));
    if (query.trim()) {
      const inside = outfits.filter((x) => knownOutfits.has(x.id)).length;
      hint.textContent = `${shown.length} of ${outfits.length} outfits` + (inside < outfits.length ? ` · item search covers ${inside} opened/indexed` : "");
      if (!shown.length) grid.replaceChildren(h("div", { class: "rx-msg" }, "No outfit matches. Use \"Search inside outfits\" to look at the items in every outfit."));
    } else hint.textContent = nextToken ? `${outfits.length} loaded` : `${outfits.length} outfit${outfits.length === 1 ? "" : "s"}`;
    moreWrap.replaceChildren(nextToken ? btn("Load more outfits", () => loadPage(), "rx-more") : "");
    indexBtn.style.display = outfits.length ? "" : "none";
  }

  async function runIndex() {
    if (indexBtn.dataset.running) { indexCtl.cancelled = true; return; }
    if (outfits.length > 10 && !confirm(`Load the item list of ${outfits.length} outfits one by one? This makes ${outfits.length} requests and can take a while if Roblox rate-limits.`)) return;
    indexCtl = { cancelled: false };
    indexBtn.dataset.running = "1";
    indexBtn.textContent = "Stop";
    await indexOutfits(outfits.map((x) => x.id), indexCtl, (done, total, wait) => {
      hint.textContent = wait ? `Indexed ${done}/${total} · Roblox rate limit, resuming in ${wait}s` : `Indexed ${done}/${total}`;
    });
    delete indexBtn.dataset.running;
    indexBtn.textContent = "Search inside outfits";
    drawGrid();
  }

  async function loadPage() {
    moreWrap.replaceChildren(h("div", { class: "rx-msg" }, "Loading outfits…"));
    try {
      const p = await getOutfitsPage(o.uid, nextToken);
      outfits = outfits.concat(p.data.filter((x) => !outfits.some((y) => y.id === x.id)));
      nextToken = p.nextToken;
      loaded = true;
      label();
      if (!outfits.length) { listView.replaceChildren(h("div", { class: "rx-msg" }, "No public outfits.")); return; }
      drawGrid();
    } catch (e) {
      const box = errorBox(e, "outfits", () => (loaded ? loadPage() : start()));
      if (loaded) moreWrap.replaceChildren(box); else listView.replaceChildren(box);
    }
  }

  async function start() {
    listView.replaceChildren(toolbar, grid, moreWrap); // (the list view may have been replaced by a message before)
    toolbar.style.display = "none";
    grid.replaceChildren(h("div", { class: "rx-msg" }, "Loading outfits…"));
    try {
      const p = await getOutfitsPage(o.uid);
      outfits = p.data; nextToken = p.nextToken; loaded = true; label();
      if (!outfits.length) { listView.replaceChildren(h("div", { class: "rx-msg" }, "No public outfits.")); return; }
      toolbar.style.display = "";
      drawGrid();
    } catch (e) {
      listView.replaceChildren(errorBox(e, "outfits", start));
    }
  }

  // ---- detail view ----
  let detailToken = 0;
  async function showDetail(id: number, nameHint = "") {
    const my = ++detailToken;
    indexCtl.cancelled = true;
    const back = btn("← All outfits", () => showList());
    root.replaceChildren(h("div", { class: "rx-row" }, back), h("div", { class: "rx-msg" }, `Loading “${nameHint || "outfit"}”…`));
    root.scrollIntoView?.({ block: "nearest" });
    let full: OutfitFull;
    try { full = await getOutfitFull(id); }
    catch (e) { if (my === detailToken) root.replaceChildren(h("div", { class: "rx-row" }, back), errorBox(e, "this outfit", () => showDetail(id, nameHint))); return; }
    if (my !== detailToken) return;
    renderDetail(full, back);
  }

  function renderDetail(full: OutfitFull, back: HTMLElement) {
    const assets = full.assets;
    const counted = assets.filter((a) => !isBodyPart(a));
    const img = h("img", { class: "rx-img", alt: `${full.name} render`, decoding: "async" });
    thumb("users/outfits", full.id, "420x420").then((u) => u && (img.src = u));
    const renderBox = h("div", { class: "rx-imgwrap" }, img);
    const render = h("div", { class: "rx-render" }, renderBox);
    if (o.show3d()) render.append(btn("View in 3D", () => requestOutfit3d(full.id), "rx-more"));

    const costBox = h("div", { class: "rx-costbox" },
      h("div", { class: "rx-big" }, o.showPrices() ? "Pricing…" : "Prices are off"),
      h("div", { class: "rx-sub" }, o.showPrices() ? "" : "Turn on \"Show prices in the inspector\" in Roxtra settings to see the outfit's cost."));

    const cmp = h("div", { class: "rx-cmp", style: { display: "none" } });
    const itemsBox = h("div");
    const wrapGroups = (d: Map<number, CatalogItem>) => h("div", null, groupAssets(assets).map((g) =>
      h("div", null, h("h3", null, `${g.title} (${g.items.length})`),
        h("div", { class: "rx-grid" }, g.items.map((a) => itemTile(a, d.get(a.id)))))));
    itemsBox.replaceChildren(wrapGroups(new Map()));

    let prices = new Map<number, CatalogItem>();
    const cmpBtn = btn("Compare with what they wear now", async () => {
      if (cmp.style.display !== "none") { cmp.style.display = "none"; return; }
      cmp.style.display = "";
      cmp.replaceChildren(h("div", { class: "rx-note" }, "Loading what they wear now…"));
      try {
        const worn = (await getAvatar(o.uid)).assets as AvatarAsset[];
        const d = diffAssets(assets.filter((a) => !isBodyPart(a)), worn.filter((a) => !isBodyPart(a)));
        const tiles = (list: AvatarAsset[]) => h("div", { class: "rx-grid" }, list.map((a) => itemTile(a, prices.get(a.id))));
        cmp.replaceChildren(
          h("strong", null, d.onlyOutfit.length + d.onlyWorn.length === 0
            ? "Identical to what they wear now."
            : `${d.shared} item${d.shared === 1 ? "" : "s"} in common`),
          d.onlyOutfit.length ? h("div", null, h("h4", null, `Only in this outfit (${d.onlyOutfit.length})`), tiles(d.onlyOutfit)) : "",
          d.onlyWorn.length ? h("div", null, h("h4", null, `Only worn now (${d.onlyWorn.length})`), tiles(d.onlyWorn)) : "");
        if (o.showPrices()) {
          const need = [...d.onlyOutfit, ...d.onlyWorn].filter((a) => !prices.has(a.id)).map((a) => a.id);
          if (need.length) for (const [k, v] of await getCatalogDetails(need)) prices.set(k, v);
        }
      } catch (e) {
        cmp.replaceChildren(errorBox(e, "their current avatar", () => { cmp.style.display = "none"; cmpBtn.click(); }));
      }
    });

    const openBtn = btn(`Open all items (${openAllUrls(assets, 999).length})`, () => openTabs(openAllUrls(assets)));
    const copyBtn: HTMLButtonElement = btn("Copy item list", () => copyTo(itemListText(assets), copyBtn)) as HTMLButtonElement;
    const idsBtn: HTMLButtonElement = btn("Copy asset IDs", () => copyTo(assetIdList(assets), idsBtn)) as HTMLButtonElement;

    root.replaceChildren(
      h("div", { class: "rx-row", style: { marginBottom: "10px" } }, back),
      h("div", { class: "rx-dhead" }, render,
        h("div", { class: "rx-dinfo" },
          h("div", { class: "rx-dname" }, full.name),
          h("div", { class: "rx-row" }, h("span", { class: "rx-chip" }, full.playerAvatarType || "?"),
            h("span", { class: "rx-chip" }, `${counted.length} items`),
            full.bodyColor3s ? bodyColorHexRow(full.bodyColor3s) : bodyColorRow(full.bodyColors ?? {})),
          full.scale ? h("div", { class: "rx-hint" }, scaleLabel(full.scale)) : null,
          costBox,
          h("div", { class: "rx-row" }, copyBtn, idsBtn, openBtn, cmpBtn))),
      cmp, itemsBox);

    const loadPrices = () => {
      costBox.replaceChildren(h("div", { class: "rx-big" }, "Pricing…"));
      getCatalogDetails(assets.map((a) => a.id)).then((d) => {
        if (!d.size) {
          costBox.replaceChildren(h("div", { class: "rx-sub" }, "Couldn't look up prices right now."), btn("Try again", loadPrices));
          return;
        }
        prices = d;
        const s = summarizeCost(assets, d);
        costBox.replaceChildren(
          h("div", { class: "rx-big" }, costLabel(s)),
          h("div", { class: "rx-sub" }, costBreakdown(s)),
          h("div", { class: "rx-sub" }, "Limited items are counted at their lowest resale price; body parts are not counted."));
        itemsBox.replaceChildren(wrapGroups(d));
      });
    };
    if (o.showPrices()) loadPrices();
  }

  function showList() {
    detailToken++;
    root.replaceChildren(listView);
    if (!loaded) void start();
    else if (outfits.length) drawGrid();
  }

  root.append(listView);
  return {
    el: root,
    /** first time the Outfits tab is opened */
    ensureLoaded() { if (!loaded) void start(); else showList(); },
    /** deep link: open one outfit by id (e.g. from the hover preview) */
    openOutfit(id: number) { void showDetail(id, outfits.find((x) => x.id === id)?.name); },
  };
}
