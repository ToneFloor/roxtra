// Extra item attributes (item.attributes): particles, scripts, sounds, lights and so on in the item page's info list. Lazy module
// content/attrs-ui.js (pages/item.ts). Once the info list is on screen it reads the item's details and, for model types, the item's
// file (the same read the Explorer button does, never written). Shown in Roblox's own Attributes row, else in a row of its own.
// Adapted from RoValra (GPL-3.0) src/content/features/catalog/improvedAttributes.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Difference: RoValra reads the model with the RoAvatar renderer; ROXTRA uses its own rbxm reader (class names only), so PBR,
// emissive and transparency stay with Roblox's own list.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { fetchAssetBytes } from "../shared/assetfile";
import { parseModel } from "../shared/rbxm";
import { parseItemPath } from "../shared/itemextras";
import { SCANNABLE, attributesOf, classNamesOf, shopOnly } from "../shared/rovalraMkt";

const ROWS = "#item-details .item-info-row-container";

async function attributes(id: number): Promise<string[]> {
  const d = await rbx<{ assetType?: number }>(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=Asset`, { ttl: 300_000, retry429: false });
  let classes = new Set<string>();
  if (d.assetType && SCANNABLE.has(d.assetType)) {
    try { classes = classNamesOf(parseModel(await fetchAssetBytes(id)).roots); } catch { /* file private or unreadable */ }
  }
  return attributesOf(classes, shopOnly(d));
}

function place(text: string) {
  const native = document.querySelector<HTMLElement>(`${ROWS}:not([data-rx-row]) > span.item-hold-tooltip > span.font-body`);
  if (native) {
    if (!native.querySelector(".rx-attrs")) native.append(h("span", { class: "rx-attrs" }, `, ${text}`));
    return;
  }
  if (document.querySelector('#item-details [data-rx-row="attributes"]')) return;
  const type = document.querySelector("#item-details #type-content")?.closest(".item-info-row-container")
    ?? [...document.querySelectorAll(`${ROWS}:not([data-rx-row])`)].pop();
  type?.after(h("div", { class: "clearfix item-info-row-container", "data-rx-row": "attributes" },
    h("div", { class: "font-header-1 text-subheader text-label text-overflow row-label" }, "Attributes"),
    h("span", { class: "font-body text" }, text)));
}

async function main() {
  const route = parseItemPath(location.pathname);
  if (!route || route.type !== "Asset" || !(await loadSettings())["item.attributes"]) return;
  const first = await waitFor<HTMLElement>(ROWS, 25_000);
  const section = first?.closest("#item-details");
  if (!section) return;
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void attributes(route.id).then((list) => {
      if (!list.length) return;
      const text = list.join(", ");
      injectStyle("roxtra-attrs", `#item-details [data-rx-row="attributes"] .font-body{white-space:normal}`);
      place(text);
      const mo = watchList(section, () => place(text), 150);
      setTimeout(() => mo.disconnect(), 20_000);
    }).catch(() => {});
  });
  io.observe(section);
}

void main();
