// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-deferred/chunk-230.js:3553-3640 (Us "Copy all IDs" joined with ", ", Os rows: name, id, "Copy ID"), 14588 (Bundle Item IDs setting)
// "Items in this bundle": every item with its asset id. Uses the details the card already has: no request of its own.
import { h } from "../../core";
import { disclosure } from "../../ui/flow.shared";
import { copyButton } from "./bits";
import type { ItemDetails } from "./parse.shared";

export type BundlePart = { id: number; name: string; type: string; assetType?: number };
/** Each id once, assets before anything else (a bundle can also hold a UserOutfit). */
export function bundleParts(items: ItemDetails["bundledItems"]): BundlePart[] {
  const parts = new Map<string, BundlePart>();
  for (const i of items ?? []) {
    if (!i || !Number.isSafeInteger(i.id) || i.id <= 0 || parts.has(`${i.type}:${i.id}`)) continue;
    parts.set(`${i.type}:${i.id}`, { id: i.id, name: (i.name ?? "").trim() || `${i.type} ${i.id}`, type: i.type, assetType: i.assetType });
  }
  return [...parts.values()].sort((a, b) => Number(b.type === "Asset") - Number(a.type === "Asset"));
}
export const allIdsText = (parts: readonly BundlePart[]): string => parts.filter((p) => p.type === "Asset").map((p) => p.id).join(", ");

export const IDS_CSS = `
.ids{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:4px 24px}
.ids>li{display:flex;align-items:center;gap:12px;min-height:40px}.ids>li>:first-child{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}`;
/** null when the bundle lists nothing. */
export function bundleIds(items: ItemDetails["bundledItems"]): HTMLElement | null {
  const parts = bundleParts(items), assets = parts.filter((p) => p.type === "Asset").length;
  if (!parts.length) return null;
  const list = disclosure({ label: `Items in this bundle (${parts.length})`, body: () => h("ul", { class: "ids" }, parts.map((p) => h("li", null,
    p.type === "Asset" ? h("a", { href: `/catalog/${p.id}`, title: p.name }, p.name) : h("span", { title: `${p.name} (${p.type})` }, p.name),
    h("span", { class: "num muted" }, String(p.id)), copyButton("Copy", () => String(p.id), { title: `Copy ID ${p.id}` }).el))) });
  return h("div", { class: "split" }, list.el, assets ? copyButton("Copy all IDs", () => allIdsText(parts), { title: `Copy the ${assets} asset IDs` }).el : null);
}
