// The foldable list on a bundle's page: everything in the bundle with its id, to copy one by one or all at once.
import { h } from "../../core";
import { many } from "../../core/format";
import { uid } from "../../ui";
import { disclosure } from "../../ui/flow.shared";
import { copyButton } from "./bits";
import { posId, type ItemDetails } from "./parse.shared";

export type BundlePart = { id: number; name: string; type: string; assetType?: number };

/** Buttons: one width for all their texts ("Couldn't copy" is the longest, 86px + 24px padding), so an answer moves nothing.
 *  Rows: name above id, 120px at least, which holds 15 digits; the button goes below them only where the list is narrower than the two (a phone). */
export const IDS_CSS = `
.ids-all,.ids .k-btn{width:116px}
.ids{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,264px),1fr));gap:12px 20px}
.ids>li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-width:0}
.ids .what{flex:1 1 120px;min-width:0}.ids .num{color:var(--rx-text-muted)}
.ids .name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;

const isAsset = (p: { type: string }): boolean => p.type === "Asset";

/** Each thing once, assets first. */
export function bundleParts(items: ItemDetails["bundledItems"]): BundlePart[] {
  const seen = new Set<string>(), assets: BundlePart[] = [], others: BundlePart[] = [];
  items?.forEach((raw) => {
    const id = posId(raw?.id), key = `${id} ${raw?.type}`;
    if (!id || id !== raw.id || seen.has(key)) return;
    seen.add(key);
    (isAsset(raw) ? assets : others).push({ id, type: raw.type, assetType: raw.assetType, name: raw.name?.trim() || `Item ${id}` });
  });
  return assets.concat(others);
}

/** Only assets: an outfit's id, pasted as an item, would be another thing. */
export const allIdsText = (parts: readonly BundlePart[]): string => parts.flatMap((p) => (isAsset(p) ? p.id : [])).join(", ");

function partRow(part: BundlePart): HTMLElement {
  const digits = String(part.id), number = h("div", { class: "num", id: uid() }, digits);
  const name = isAsset(part) ? h("a", { href: `/catalog/${digits}`, title: part.name }) : h("span", { title: `${part.name} (${part.type === "UserOutfit" ? "outfit" : part.type})` });
  name.className = "name"; name.textContent = part.name;
  const { el: press } = copyButton("Copy", () => digits, "Copy this ID");
  // "Copy 123" for a screen reader. Not aria-label: the copy helper would put that on the button as its text
  press.id = uid(); press.setAttribute("aria-labelledby", `${press.id} ${number.id}`);
  return h("li", null, h("div", { class: "what" }, name, number), press);
}

export function bundleIds(items: ItemDetails["bundledItems"]): HTMLElement | null {
  const parts = bundleParts(items);
  if (!parts.length) return null;
  const box = h("div", { class: "split" }, disclosure({ label: `Item IDs (${parts.length})`, body: () => h("ul", { class: "ids" }, parts.map(partRow)) }).el);
  const count = parts.filter(isAsset).length;
  if (count) {
    const all = copyButton("Copy all IDs", () => allIdsText(parts), `Copies ${many(count, "asset ID")}`).el;
    all.classList.add("ids-all"); box.append(all);
  }
  return box;
}
