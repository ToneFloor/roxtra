// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-deferred/chunk-230.js:3553-3640 (Us "Copy all IDs" joined with ", ", Os rows: name, id, "Copy ID"), 14588 (Bundle Item IDs setting)
// "Items in this bundle" on /bundles/<id> pages: every item of the bundle with its asset id, a Copy button per row and Copy all
// IDs. Data comes from the catalog details the item block already fetched (no request of its own). Mounted by content/itemextras.ts.
import { h } from "./dom";

export type BundlePart = { id: number; name: string; type: string; assetType?: number };

/** The bundle's items, each id once, assets before anything else (a bundle can also list a UserOutfit). */
export function bundleParts(items: { id: number; type: string; name?: string; assetType?: number }[] | undefined): BundlePart[] {
  const seen = new Set<string>();
  const out: BundlePart[] = [];
  for (const i of items ?? []) {
    if (!i || !Number.isSafeInteger(i.id) || i.id <= 0) continue;
    const key = `${i.type}:${i.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: i.id, name: (i.name ?? "").trim() || `${i.type} ${i.id}`, type: i.type, assetType: i.assetType });
  }
  return out.sort((a, b) => Number(b.type === "Asset") - Number(a.type === "Asset"));
}

/** RoGold Us: the text "Copy all IDs" writes (asset ids only, comma and space). */
export const allIdsText = (parts: BundlePart[]) => parts.filter((p) => p.type === "Asset").map((p) => p.id).join(", ");

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
function copyButton(label: string, text: () => string, title: string): HTMLButtonElement {
  const b = h("button", { type: "button", class: "rx-btn rx-bid-copy", title, "aria-label": title }, label);
  b.addEventListener("click", async () => {
    const ok = await copy(text());
    b.textContent = ok ? "Copied" : "Copy failed";
    setTimeout(() => { b.textContent = label; }, 1500);
  });
  return b;
}

export const BUNDLE_IDS_CSS = `
#rx-more .rx-bid summary{display:flex;align-items:center;gap:8px;list-style:none}
#rx-more .rx-bid summary::-webkit-details-marker{display:none}
#rx-more .rx-bid summary::before{content:"";width:6px;height:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);transition:transform var(--rx-dur-2) var(--rx-ease);margin-right:2px}
#rx-more .rx-bid[open] summary::before{transform:rotate(45deg)}
#rx-more .rx-bid summary .rx-btn{margin-left:auto}
#rx-more .rx-bid ul{list-style:none;margin:6px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px}
#rx-more .rx-bid li{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
#rx-more .rx-bid li a{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--rx-link);font-weight:600;text-decoration:none}
#rx-more .rx-bid li code{font:12px/1 ui-monospace,Consolas,monospace;color:var(--rx-text-muted);font-variant-numeric:tabular-nums}
`;

/** The collapsible row, or null when the bundle lists no items. */
export function bundleIdsRow(items: Parameters<typeof bundleParts>[0]): HTMLElement | null {
  const parts = bundleParts(items);
  if (!parts.length) return null;
  const assets = parts.filter((p) => p.type === "Asset").length;
  const all = assets ? copyButton("Copy all IDs", () => allIdsText(parts), `Copy the ${assets} asset IDs`) : null;
  all?.addEventListener("click", (e) => e.preventDefault()); // inside <summary>: copy without toggling the list
  return h("details", { class: "rx-row rx-bid", "data-rx": "bundle-ids" },
    h("summary", null, `Items in this bundle (${parts.length})`, all),
    h("ul", null, parts.map((p) => h("li", null,
      p.type === "Asset" ? h("a", { href: `/catalog/${p.id}`, title: p.name }, p.name) : h("a", { title: `${p.name} (${p.type})` }, p.name),
      h("code", null, String(p.id)),
      copyButton("Copy", () => String(p.id), `Copy ID ${p.id}`)))));
}
