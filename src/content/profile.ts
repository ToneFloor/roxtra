// Avatar Inspector: shown on /users/:id/profile under Roblox's own "Currently Wearing" row.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getAvatar, getCatalogDetails, type AvatarAsset, type CatalogItem } from "../shared/api";
import { AVATAR_CSS, bodyColorRow, groupAssets, itemTile } from "../shared/avatarView";
import { assetIdList, itemListText, scaleLabel, summarizeCost } from "../shared/outfitMath";
import { OUTFIT_CSS, buildOutfitsPanel, copyTo, costChip } from "../shared/outfitView";

const CSS = `${AVATAR_CSS}${OUTFIT_CSS}
#rx-inspector{margin:28px 0 8px;color:var(--color-content-default,#333)}
#rx-inspector .rx-top{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:10px}
#rx-inspector h2{margin:0;font-size:20px;font-weight:700;color:var(--color-content-emphasis,inherit)}
#rx-inspector .rx-spacer{flex:1}
#rx-inspector .rx-btn{cursor:pointer;border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));background:var(--color-surface-200,transparent);
 color:inherit;border-radius:var(--rx-radius,8px);padding:5px 12px;font:600 13px system-ui,sans-serif}
#rx-inspector .rx-btn:hover{border-color:var(--color-selection-start,#335fff)}
#rx-inspector .rx-tabs{display:flex;gap:6px;margin-bottom:14px}
#rx-inspector .rx-tab{cursor:pointer;border:0;background:transparent;color:inherit;opacity:.65;padding:6px 12px;border-radius:999px;font:600 14px system-ui,sans-serif}
#rx-inspector .rx-tab[aria-selected=true]{opacity:1;background:var(--color-surface-300,#e8e8ec)}
#rx-inspector h3{font-size:14px;margin:18px 0 8px;opacity:.8}
#rx-inspector .rx-msg{padding:18px 0;opacity:.7}
#rx-inspector .rx-btn[disabled]{opacity:.5;cursor:default}
`;

const uidMatch = /\/users\/(\d+)\//.exec(location.pathname);
const uid = uidMatch ? Number(uidMatch[1]) : 0;
// Roblox's page script rewrites the fragment while it hydrates ("#rx-inspector" becomes "#!#rx-inspector"): remember it now and match loosely.
const startHash = location.hash;
let showPrices = true;
let showCost = true;
let show3d = true;

const detailsFor = (assets: AvatarAsset[]): Promise<Map<number, CatalogItem>> =>
  showPrices ? getCatalogDetails(assets.map((a) => a.id)) : Promise.resolve(new Map());

function renderAssets(assets: AvatarAsset[], details: Map<number, CatalogItem>): HTMLElement {
  return h("div", null, groupAssets(assets).map((g) =>
    h("div", null, h("h3", null, `${g.title} (${g.items.length})`),
      h("div", { class: "rx-grid" }, g.items.map((a) => itemTile(a, details.get(a.id)))))));
}

async function build(): Promise<HTMLElement> {
  const body = h("div", { class: "rx-body" }, h("div", { class: "rx-msg" }, "Loading…"));
  const meta = h("div", { class: "rx-top" });
  const wearingTab = h("button", { class: "rx-tab", role: "tab", "aria-selected": "true" }, "Wearing");
  const outfitsTab = h("button", { class: "rx-tab", role: "tab", "aria-selected": "false" }, "Outfits");
  const root = h("section", { id: "rx-inspector" },
    h("div", { class: "rx-top" }, h("h2", null, "Avatar Inspector"), h("span", { class: "rx-spacer" }), meta),
    h("div", { class: "rx-tabs", role: "tablist" }, wearingTab, outfitsTab), body);

  let wearing: AvatarAsset[] = [];
  const select = (which: "wearing" | "outfits") => {
    wearingTab.setAttribute("aria-selected", String(which === "wearing"));
    outfitsTab.setAttribute("aria-selected", String(which === "outfits"));
    which === "wearing" ? showWearing() : showOutfits();
  };

  async function showWearing() {
    body.replaceChildren(renderAssets(wearing, new Map()));
    const d = await detailsFor(wearing);
    if (wearingTab.getAttribute("aria-selected") === "true") body.replaceChildren(renderAssets(wearing, d));
  }

  const panel = buildOutfitsPanel({ uid, showPrices: () => showPrices, show3d: () => show3d, onLabel: (t) => (outfitsTab.textContent = t) });
  async function showOutfits() {
    body.replaceChildren(panel.el);
    panel.ensureLoaded();
  }

  wearingTab.addEventListener("click", () => select("wearing"));
  outfitsTab.addEventListener("click", () => select("outfits"));

  try {
    const av = await getAvatar(uid);
    wearing = av.assets;
    const sc = scaleLabel(av.scales);
    meta.append(h("span", { class: "rx-chip", title: sc }, av.playerAvatarType), bodyColorRow(av.bodyColors));
    const copy = h("button", { class: "rx-btn", onclick: () => copyTo(itemListText(wearing), copy) }, "Copy item list");
    const ids = h("button", { class: "rx-btn", onclick: () => copyTo(assetIdList(wearing), ids) }, "Copy asset IDs");
    meta.append(copy, ids);
    showWearing();
    if (showCost && showPrices) {
      // same batched catalog lookup the item tiles use (cached), so this adds no request
      getCatalogDetails(wearing.map((a) => a.id)).then((d) => {
        if (!d.size) return;
        meta.insertBefore(costChip("Worn cost", summarizeCost(wearing, d)), copy);
      });
    }
    const m = /rx-outfit-(\d+)$/.exec(startHash);
    if (m) { select("outfits"); panel.openOutfit(Number(m[1])); }
  } catch {
    body.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load this player's avatar."));
  }
  return root;
}

async function mount() {
  if (!uid) return;
  // Prefer sitting right under Roblox's own "Currently Wearing" row; fall back to the header if layout changes.
  const anchor = (await waitFor<HTMLElement>(".profile-currently-wearing", 8000))
    ?? (await waitFor<HTMLElement>(".user-profile-header", 4000));
  if (!anchor) return;
  injectStyle("roxtra-profile", CSS);
  const section = await build();
  // "profile-currently-wearing" lives inside React's tree: re-attach if a re-render drops us.
  const host = anchor.parentElement ?? anchor;
  anchor.insertAdjacentElement("afterend", section);
  const obs = new MutationObserver(() => { if (!section.isConnected) anchor.insertAdjacentElement("afterend", section); });
  obs.observe(host, { childList: true });
  setTimeout(() => obs.disconnect(), 20_000);
  if (/rx-inspector$|rx-outfit-\d+$/.test(startHash)) section.scrollIntoView({ block: "start" });
}

loadSettings().then((s: Settings) => {
  if (!s["profile.inspector"]) return;
  showPrices = !!s["profile.prices"];
  showCost = s["outfits.cost"] !== false;
  show3d = s["outfit3d.enabled"] !== false;
  mount();
});
watchSettings(() => { /* inspector toggles take effect on next page load */ });
