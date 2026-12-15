// Avatar Inspector: shown on /users/:id/profile under Roblox's own "Currently Wearing" row.
import { loadSettings, watchSettings, type Settings } from "../shared/settings";
import { h, injectStyle, waitFor } from "../shared/dom";
import {
  getAvatar, getCatalogDetails, getOutfitDetails, getOutfits, thumb,
  type AvatarAsset, type CatalogItem, type Outfit,
} from "../shared/api";
import { AVATAR_CSS, bodyColorRow, groupAssets, itemTile } from "../shared/avatarView";

const CSS = `${AVATAR_CSS}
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
#rx-inspector .rx-outfit{cursor:pointer;background:none;border:0;padding:0;text-align:left;color:inherit;font:inherit;min-width:0}
#rx-inspector .rx-outfit:hover .rx-imgwrap{outline:2px solid var(--color-selection-start,#335fff)}
#rx-inspector .rx-back{margin-bottom:12px}
`;

const uidMatch = /\/users\/(\d+)\//.exec(location.pathname);
const uid = uidMatch ? Number(uidMatch[1]) : 0;
let showPrices = true;

const detailsFor = (assets: AvatarAsset[]): Promise<Map<number, CatalogItem>> =>
  showPrices ? getCatalogDetails(assets.map((a) => a.id)) : Promise.resolve(new Map());

function renderAssets(assets: AvatarAsset[], details: Map<number, CatalogItem>): HTMLElement {
  return h("div", null, groupAssets(assets).map((g) =>
    h("div", null, h("h3", null, `${g.title} (${g.items.length})`),
      h("div", { class: "rx-grid" }, g.items.map((a) => itemTile(a, details.get(a.id)))))));
}

async function copyList(assets: AvatarAsset[], btn: HTMLButtonElement) {
  const text = assets.map((a) => `${a.name} [${a.assetType.name}] https://www.roblox.com/catalog/${a.id}`).join("\n");
  await navigator.clipboard.writeText(text).catch(() => {});
  const old = btn.textContent;
  btn.textContent = "Copied!";
  setTimeout(() => (btn.textContent = old), 1500);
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

  async function showOutfit(o: Outfit) {
    body.replaceChildren(h("div", { class: "rx-msg" }, `Loading “${o.name}”…`));
    const det = await getOutfitDetails(o.id).catch(() => null);
    if (!det) return body.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load that outfit."));
    const back = h("button", { class: "rx-btn rx-back", onclick: () => showOutfits() }, "← All outfits");
    const copy = h("button", { class: "rx-btn rx-back", onclick: () => copyList(det.assets, copy) }, "Copy item list");
    const draw = (d: Map<number, CatalogItem>) => body.replaceChildren(
      h("div", { class: "rx-top" }, back, h("strong", null, o.name), det.bodyColors ? bodyColorRow(det.bodyColors) : null, copy),
      renderAssets(det.assets, d));
    draw(new Map());
    draw(await detailsFor(det.assets));
  }

  async function showOutfits() {
    body.replaceChildren(h("div", { class: "rx-msg" }, "Loading outfits…"));
    const r = await getOutfits(uid).catch(() => null);
    if (!r?.data.length) return body.replaceChildren(h("div", { class: "rx-msg" }, "No public outfits."));
    outfitsTab.textContent = `Outfits (${r.data.length})`;
    body.replaceChildren(h("div", { class: "rx-grid" }, r.data.map((o) => {
      const img = h("img", { class: "rx-img", alt: "", decoding: "async", loading: "lazy" });
      thumb("users/outfits", o.id).then((u) => u && (img.src = u));
      return h("button", { class: "rx-outfit", onclick: () => showOutfit(o) },
        h("div", { class: "rx-imgwrap" }, img), h("div", { class: "rx-name" }, o.name));
    })));
  }

  wearingTab.addEventListener("click", () => select("wearing"));
  outfitsTab.addEventListener("click", () => select("outfits"));

  try {
    const av = await getAvatar(uid);
    wearing = av.assets;
    meta.append(h("span", { class: "rx-chip" }, av.playerAvatarType), bodyColorRow(av.bodyColors));
    const copy = h("button", { class: "rx-btn", onclick: () => copyList(wearing, copy) }, "Copy item list");
    meta.append(copy);
    showWearing();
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
  if (location.hash === "#rx-inspector") section.scrollIntoView({ block: "start" });
}

loadSettings().then((s: Settings) => {
  if (!s["profile.inspector"]) return;
  showPrices = !!s["profile.prices"];
  mount();
});
watchSettings(() => { /* inspector toggles take effect on next page load */ });
