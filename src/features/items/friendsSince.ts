// Adapted from RoValra (GPL-3.0) src/content/features/catalog/friendOwnership.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// "When did they get it?" under the friends who own an item. Asked only after a press: ten friends at most, one after the other, the newest 500 items of
// this type each. RoValra uses an API key it makes on your account for this; Roxtra reads the ordinary inventory list.
import { h } from "../../core";
import { date, dateTime } from "../../core/format";
import { button, mask, tip } from "../../ui";
import { collapse, swap } from "../../ui/flow.shared";
import { statusOf, type Ask } from "./ask";
import type { FriendOwners } from "./friends";
import { posId, type ItemDetails, type ItemRef } from "./parse.shared";

const MOST = 10, PAGES = 5;
export const SINCE_CSS = `.since{margin:4px 0 0;padding:0;list-style:none}.since>li>div{display:flex;justify-content:space-between;gap:8px;padding:2px 0}.since b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.since span{flex:none}.ask{margin-top:4px}`;

export type Dated = { id: number; type: number };
/** What to look for: the item itself, or the first item of a bundle, because a bundle is bought whole. */
export function datedAs(item: ItemRef, d: Pick<ItemDetails, "assetType" | "bundledItems">): Dated | null {
  const part = item.type === "Asset" ? { id: item.id, assetType: d.assetType } : d.bundledItems?.find((i) => i.type === "Asset" && posId(i.assetType)), id = posId(part?.id), type = posId(part?.assetType);
  return id && type ? { id, type } : null;
}
/** One page of someone's inventory: when they got this item, oldest copy first, and where the list goes on. */
export function copiesIn(json: unknown, id: number): { times: string[]; next: string } {
  const o = json as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(o?.data)) throw new Error("not an inventory page");
  const times = o.data.flatMap((r: { assetId?: unknown; created?: unknown } | null) => (r?.assetId === id && typeof r.created === "string" && !isNaN(Date.parse(r.created)) ? [r.created] : []));
  return { times: times.sort((a, b) => Date.parse(a) - Date.parse(b)), next: typeof o.nextPageCursor === "string" ? o.nextPageCursor : "" };
}
/** null: not among the newest 500. shortcut: with several copies it is the oldest on the first page that has one; read on when Limiteds need more. */
export async function gotAt(ask: Ask, user: number, item: Dated): Promise<string | null> {
  for (let page = 0, cursor = ""; page < PAGES; page++) {
    const { times, next } = await ask(`https://inventory.roblox.com/v2/users/${user}/inventory/${item.type}?limit=100&sortOrder=Desc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { parse: (j) => copiesIn(j, item.id), private: true, maxAge: 600_000, retry: false });
    if (times[0]) return times[0];
    if (!next || next === cursor) return null;
    cursor = next;
  }
  return null;
}

export function since(ask: Ask, signal: AbortSignal, owners: FriendOwners["owners"], item: Dated, nameOf: (id: number) => Promise<string | null>): HTMLElement {
  const some = owners.slice(0, MOST), list = h("ul", { class: "since small" }), say = h("div", { class: "small", role: "status" }), bar = h("div", { class: "ask" });
  let at = 0, names: Promise<(string | null)[]> | undefined; // one question for all names
  const b = button({ label: "When did they get it?", size: "s", onPress: async () => {
    b.set({ busy: true }); say.textContent = "";
    names ??= Promise.all(some.map((o) => nameOf(o.id).catch(() => null)));
    for (; at < some.length; at++) {
      const o = some[at]!;
      let when: string, title = "";
      try { const t = await gotAt(ask, o.id, item); when = t ? date(t) : "date not found"; title = t ? dateTime(t) : "Not among their newest 500 items of this kind"; }
      catch (e) {
        if (signal.aborted) return;
        if (statusOf(e) === 429) { say.textContent = "Roblox asked us to slow down. Go on in a minute."; return b.set({ busy: false, label: "Go on" }); }
        when = statusOf(e) === 403 ? "private inventory" : "no answer";
      }
      const name = (await names)[at] ?? o.name;
      if (signal.aborted) return;
      const line = h("li", { hidden: true }, h("div", { title }, tip(h("b", null, name), "friends", name), h("span", null, when)));
      list.append(line); void collapse(line, true);
    }
    void swap(bar, owners.length > MOST ? h("div", { class: "small" }, `The first ${MOST} of ${owners.length} friends.`) : null);
  } });
  b.el.title = `Reads the inventories of up to ${MOST} of them`;
  bar.append(b.el, say);
  return h("div", null, mask(list, "friends"), bar);
}
