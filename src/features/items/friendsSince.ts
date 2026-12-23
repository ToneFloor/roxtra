// "When did they get it?", under the friends who own an item. Only after a press, one friend at a time, from the ordinary inventory list.
import { h } from "../../core";
import { date, dateTime } from "../../core/format";
import { button, mask, tip } from "../../ui";
import { collapse, swap } from "../../ui/flow.shared";
import { statusOf, type Ask } from "./ask";
import type { FriendOwners } from "./friends";
import { posId, type ItemDetails, type ItemRef } from "./parse.shared";

/** 10 friends, 5 pages: a press costs 50 requests at worst, and mostly about ten. The setting's text says 10 too. */
const FRIENDS = 10, PAGES = 5, PAGE_SIZE = 100;
export const SINCE_CSS = `
.since{display:grid;margin:8px 0 0;padding:0;list-style:none}.since>li>div{display:flex;justify-content:space-between;gap:12px;padding:4px 0}
.since .who{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.since .when{flex:none;color:var(--rx-text-muted)}.since-foot{margin-top:8px}`;

export type Dated = { id: number; type: number };
/** A bundle is in nobody's list, its items are. */
export function datedAs(item: ItemRef, d: Pick<ItemDetails, "assetType" | "bundledItems">): Dated | null {
  const a = item.type === "Asset" ? { id: item.id, assetType: d.assetType } : d.bundledItems?.find((i) => i.type === "Asset" && i.assetType);
  return a?.assetType ? { id: a.id, type: a.assetType } : null;
}
export function copiesIn(json: unknown, id: number): { times: string[]; next: string } {
  const o = json as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(o?.data)) throw new Error("not an inventory");
  const times = o.data.flatMap((r: { assetId?: unknown; created?: unknown } | null) => (posId(r?.assetId) === id && typeof r?.created === "string" && !Number.isNaN(Date.parse(r.created)) ? [r.created] : []));
  return { times: times.sort((a, b) => Date.parse(a) - Date.parse(b)), next: typeof o.nextPageCursor === "string" ? o.nextPageCursor : "" };
}
/** shortcut: the oldest copy on the first page that has one; read on to the end when somebody misses an older copy. */
export async function gotAt(ask: Ask, user: number, item: Dated): Promise<string | null> {
  for (let page = 0, cursor = ""; page < PAGES; page++) {
    const { times, next } = await ask(`https://inventory.roblox.com/v2/users/${user}/inventory/${item.type}?limit=${PAGE_SIZE}&sortOrder=Desc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`,
      { parse: (x) => copiesIn(x, item.id), private: true, maxAge: 600_000, retry: false });
    if (times[0]) return times[0];
    if (!next || next === cursor) break;
    cursor = next;
  }
  return null;
}

export function since(ask: Ask, signal: AbortSignal, owners: FriendOwners["owners"], item: Dated, nameOf: (id: number) => Promise<string | null>): HTMLElement {
  const some = owners.slice(0, FRIENDS), list = mask(h("ul", { class: "since" }), "friends"), note = h("p", { class: "small muted", role: "status" });
  const b = button({ label: "When did they get it?", size: "s", onPress: () => void go() }), foot = h("div", { class: "since-foot" }, b.el);
  b.el.title = `Reads the inventories of up to ${FRIENDS} of them`;
  let next = 0, names: Promise<(string | null)[]> | undefined;
  const go = async () => {
    b.set({ busy: true }); note.textContent = "";
    const known = await (names ??= Promise.all(some.map((o) => nameOf(o.id).catch(() => null)))); // together: one question
    if (signal.aborted) return;
    for (let o = some[next]; o; o = some[++next]) {
      let said: string, why = "";
      try {
        const at = await gotAt(ask, o.id, item);
        [said, why] = at ? [date(at), dateTime(at)] : ["date not found", `Not among their newest ${PAGES * PAGE_SIZE} items of this kind`];
      } catch (e) {
        if (signal.aborted) return;
        const status = statusOf(e);
        if (status === 429) { note.textContent = "Roblox asked us to slow down. Go on in a minute."; b.set({ busy: false, label: "Go on" }); return; } // with the same friend
        said = status === 403 ? "private inventory" : "no answer";
      }
      if (signal.aborted) return;
      const name = known[next] || o.name, line = h("li", { hidden: true }, h("div", null, tip(h("span", { class: "who" }, name), "friends", name), " ", h("span", { class: "when num", title: why || null }, said)));
      list.append(line);
      void collapse(line, true);
    }
    void swap(foot, owners.length > some.length ? h("p", { class: "small muted" }, `The first ${some.length} of ${owners.length} friends.`) : null);
  };
  foot.append(note);
  return h("div", null, list, foot);
}
