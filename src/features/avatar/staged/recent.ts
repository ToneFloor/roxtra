// Recently equipped and recently added, above Roblox's grid. A press stages the item like a card does.
import { h, type Ctx } from "../../../core";
import { button, real } from "../../../ui";
import { emptyState, noMatch, skeleton, tabs } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { searchField } from "../../../ui/forms.shared";
import { addedUrl, filterQuick, parseAdded, parseRecent, QUICK_FILTERS, RECENT_URL, type QuickItem } from "../look/recent";
import { read } from "../net";
import { failed, picture } from "../view.shared";
import type { Stage } from "./state";

type Tab = "equipped" | "added";
export function makeRecent(ctx: Ctx, s: Stage): HTMLElement {
  const data: Record<Tab, { items: QuickItem[]; next: string | null; got: boolean }> = { equipped: { items: [], next: null, got: false }, added: { items: [], next: null, got: false } };
  let q = "", kind = "all", redraw = () => {}, worn = "";
  const typeName = (t: number) => s.rules.wearableAssetTypes?.find((x) => x.id === t)?.name ?? "Item";

  function panel(tab: Tab): HTMLElement {
    const d = data[tab], grid = h("div", { class: "tiles" }), foot = h("div");
    let busy = false;
    const draw = () => {
      const list = filterQuick(d.items, q, kind), on = new Set(s.draft.map((a) => a.id));
      grid.replaceChildren(...list.map((i) => h("button", { type: "button", class: `worn press${on.has(i.id) ? " on" : ""}`, "aria-pressed": String(on.has(i.id)), title: `${i.name} (${i.typeName})`, "data-id": i.id,
        onclick: (e: Event) => { if (real(e)) s.toggle(s.draft.find((a) => a.id === i.id) ?? { id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } }); } }, picture(ctx, "assets", i.id), h("span", { class: "name" }, i.name))));
      if (busy || !d.got) return; // the foot says that it loads, or why it did not come
      foot.replaceChildren(...(list.length ? [] : [d.items.length ? noMatch(kind === "all" ? undefined : clear) : emptyState({ title: "Nothing here yet" })]), ...(d.next ? [button({ label: "Load more", size: "s", onPress: () => { void load(); } }).el] : []));
    };
    async function load(): Promise<void> {
      const at = d.next;
      busy = true; foot.replaceChildren(skeleton("text", { count: 3 }));
      try {
        if (tab === "equipped") d.items = await read(ctx, RECENT_URL, { parse: parseRecent, private: true, maxAge: 60_000, retry: false });
        else { const p = await read(ctx, addedUrl(at), { parse: (raw) => parseAdded(raw, typeName), private: true, maxAge: 60_000, retry: false }); d.items = [...d.items, ...p.items.filter((i) => !d.items.some((x) => x.id === i.id))]; d.next = p.next === at ? null : p.next; }
        busy = false; d.got = true; draw();
      } catch (e) { busy = false; if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load this list.", e, () => { void load(); })); }
    }
    redraw = draw;
    if (d.got) draw(); else void load();
    return h("div", { class: "recent" }, grid, foot);
  }
  const kinds = select({ label: "Kind", hideLabel: true, value: "all", choices: QUICK_FILTERS.map(([value, label]) => ({ value, label })), onChange: (v) => { kind = v; redraw(); } }), clear = () => { kinds.set({ value: kind = "all" }); redraw(); };
  s.watch(() => { const now = s.draft.map((a) => a.id).join(); if (now !== worn) { worn = now; if (data.equipped.got || data.added.got) redraw(); } });
  return h("section", { class: "stack", "aria-label": "Recent items" },
    h("div", { class: "row" }, searchField({ label: "Search recent items", onSearch: (t) => { q = t; redraw(); } }).el, kinds.el),
    tabs<Tab>({ label: "Recent items", value: "equipped", tabs: [{ value: "equipped", label: "Recently equipped" }, { value: "added", label: "Recently added" }], panel }).el);
}
