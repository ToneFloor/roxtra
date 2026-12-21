// "When did they get it?" under the friends-who-own-this answer (items.friendsOwnSince). Lazy module content/friendsince-ui.js,
// imported by content/itemextras.ts once owners are shown. Nothing is requested until the link is clicked; then each owner's
// public inventory of that asset type is read newest first (at most MAX_OWNERS friends, MAX_PAGES pages each), one request at a time.
// Adapted from RoValra (GPL-3.0) src/content/features/catalog/friendOwnership.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Difference: RoValra reads Open Cloud with an API key it creates on your account; ROXTRA only reads the normal inventory route.
import { h } from "../shared/dom";
import { ApiError, rbx } from "../shared/api";
import { acquiredIn } from "../shared/rovalraMkt";

const MAX_OWNERS = 10;
const MAX_PAGES = 5; // 100 items a page
type Owner = { id: number; name: string };

/** ISO date, null (not found / private), or "slow" on a 429. */
async function acquired(user: number, assetId: number, assetType: number): Promise<string | null | "slow"> {
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    try {
      const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(
        `https://inventory.roblox.com/v2/users/${user}/inventory/${assetType}?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        { private: true, ttl: 300_000, retry429: false });
      const hit = acquiredIn(r, assetId);
      if (hit) return hit;
      cursor = r.nextPageCursor ?? "";
      if (!cursor) break;
    } catch (e) { return e instanceof ApiError && e.status === 429 ? "slow" : null; }
  }
  return null;
}

export function sinceLink(owners: Owner[], assetId: number, assetType: number): HTMLElement {
  const out = h("div", { class: "rx-since" });
  const link = h("a", { class: "text-link", href: "#", role: "button", title: `Reads the inventory of up to ${MAX_OWNERS} of them` }, "When did they get it?");
  link.addEventListener("click", async (e) => {
    e.preventDefault();
    if (link.dataset.busy) return;
    link.dataset.busy = "1"; link.textContent = "Checking…";
    const rows = h("div", null);
    out.append(rows);
    let slow = false;
    for (const o of owners.slice(0, MAX_OWNERS)) {
      const at = await acquired(o.id, assetId, assetType);
      if (at === "slow") { slow = true; break; }
      rows.append(h("div", { "data-rx-since": o.id }, `${o.name}: `, at ? `since ${new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}` : "date not available"));
    }
    link.remove();
    if (slow) out.append(h("div", null, "Roblox asked us to slow down. Try again in a minute."));
    else if (owners.length > MAX_OWNERS) out.append(h("div", null, `Showing the first ${MAX_OWNERS}.`));
  });
  out.prepend(link);
  return out;
}
