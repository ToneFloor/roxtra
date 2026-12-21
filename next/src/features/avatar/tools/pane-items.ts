// What you own, one kind at a time: Roblox limits how fast these lists can be read. With the wear plan on, each item can go into it.
import { h } from "../../../core";
import { item as itemRow } from "../../../core/lookups";
import { button } from "../../../ui";
import { chip } from "../../../ui/flow.shared";
import { searchField } from "../../../ui/forms.shared";
import { select } from "../../../ui/float.shared";
import { list } from "../../../ui/list.shared";
import { typeChoices } from "../api/avatar.shared";
import { classify, formatRobux, type PriceInfo } from "../look/cost";
import { autoLoadAllowed, filterItems, inventoryUrl, type OwnedItem } from "../look/owned";
import { catalogUrl } from "../look/text";
import { isObj, posInt } from "../look/types";
import { read } from "../net";
import { picture, toPrice, waitText } from "../view.shared";
import type { Pane } from "./panel";
import { preview } from "./preview";

type Kind = { token: string | null; pages: number; auto: number; busy: boolean };
/** Roblox's page of owned items. Strict: rows we can't read are an error, not a shorter list. */
function readPage(raw: unknown): { rows: { id: number; name: string }[]; next: string | null } {
  const l = isObj(raw) ? raw["avatarInventoryItems"] : null, next = isObj(raw) ? raw["nextPageToken"] : null;
  if (!Array.isArray(l)) throw new Error("This list could not be read");
  return { next: typeof next === "string" && next ? next : null, rows: l.map((x: unknown) => {
    const id = isObj(x) ? posInt(x["itemId"]) : null;
    if (!isObj(x) || !id) throw new Error("This list could not be read");
    return { id, name: typeof x["itemName"] === "string" ? x["itemName"] : "" };
  }) };
}

export const pane: Pane = (ctx, d) => {
  const plan = ctx.get("avatar.multiEquip"), view = plan ? preview(ctx, { height: 260 }) : null, kinds = new Map<number, Kind>(), prices = new Map<number, PriceInfo>();
  const filter = { q: "", typeId: 0, creator: "" }, all = typeChoices(d.rules).flatMap((g) => g.types.map((t) => ({ value: String(t.id), label: t.name, hint: g.group })));
  const note = h("p", { class: "small muted", role: "status" }), tray = h("div", { class: "row" }), foot = h("div");
  for (const i of d.items) if (!kinds.has(i.typeId)) kinds.set(i.typeId, { token: null, pages: 1, auto: 1, busy: false });
  const inPlan = (id: number) => d.draft.add.has(id) || !!d.look?.assets.some((a) => a.id === id && !d.draft.remove.has(id));
  const priceOf = (id: number) => { const c = prices.has(id) ? classify(prices.get(id)) : null; return !c || c.kind === "unknown" ? "" : c.kind === "free" ? "Free" : c.price !== null ? formatRobux(c.price) : c.kind === "limited" ? "Limited, none for sale" : "Off sale"; };
  const rows = list<OwnedItem>({ label: "Your items", items: [], key: (i) => `${i.typeId}:${i.id}`, rowHeight: 64, signal: ctx.signal, row: (i) => h("div", { class: "entry", "data-item": i.id }, picture(ctx, "assets", i.id),
    h("span", { class: "what", title: i.name }, h("a", { href: catalogUrl(i.id), target: "_blank", rel: "noopener" }, i.name), h("span", { class: "small muted" }, [i.typeName, i.creator && `by ${i.creator}`, priceOf(i.id)].filter(Boolean).join(" · "))),
    plan ? button({ label: inPlan(i.id) ? "In the plan" : "Add to plan", size: "s", disabled: inPlan(i.id), onPress: () => d.addToDraft(i) }).el : null) });

  function draw(): void {
    const hits = filterItems(d.items, filter), k = kinds.get(filter.typeId), busy = [...kinds.values()].some((x) => x.busy);
    rows.items(hits); rows.refresh();
    note.textContent = busy ? "Loading…" : !kinds.size ? "Pick a kind of item to load what you own of it." : `${hits.length} of ${d.items.length} loaded items`;
    foot.replaceChildren(...(k?.token ? [button({ label: "Load more", busy: k.busy, onPress: () => { void load(filter.typeId, false); } }).el] : []));
    if (!plan) return;
    tray.replaceChildren(...(d.recent.length ? [h("span", { class: "small muted" }, "Recent"), ...d.recent.map((i) => chip({ label: i.name, pressed: inPlan(i.id), onPress: () => d.addToDraft(i) }).el)] : []));
    if (d.look) view?.show({ ...d.look, assets: d.plan(d.look).assets });
  }
  async function load(typeId: number, auto: boolean): Promise<void> {
    const k = kinds.get(typeId) ?? { token: null, pages: 0, auto: 0, busy: false };
    kinds.set(typeId, k);
    if (k.busy || (k.pages && !k.token) || (auto && !autoLoadAllowed(k.auto))) return;
    if (auto) k.auto++;
    k.busy = true; draw();
    let wrong = "";
    try {
      const p = await read(ctx, inventoryUrl(typeId, k.token), { parse: readPage, private: true, maxAge: 60_000, retry: false });
      const info = await Promise.all(p.rows.map((x) => itemRow(ctx, `Asset:${x.id}`).catch(() => null)));
      p.rows.forEach((x, n) => {
        const r = info[n], text = (v: unknown) => (typeof v === "string" && v ? v : "");
        if (r) prices.set(x.id, toPrice(r));
        if (d.items.some((i) => i.id === x.id && i.typeId === typeId)) return;
        const by = text(r?.["creatorName"]);
        d.items.push({ id: x.id, name: text(r?.["name"]) || x.name || `#${x.id}`, typeId, typeName: all.find((t) => t.value === String(typeId))?.label ?? "Item", ...(by ? { creator: by } : {}) });
      });
      k.token = p.next === k.token ? null : p.next; k.pages++;
    } catch (e) { wrong = `Your items could not be loaded.${waitText(e)}`; }
    k.busy = false;
    if (ctx.signal.aborted) return;
    draw();
    if (wrong) { note.textContent = wrong; foot.replaceChildren(button({ label: "Try again", onPress: () => { void load(typeId, false); } }).el); return; }
    // typed something and nothing matches yet: one more page, never more than two by itself
    if (auto && k.token && (filter.q.trim() || filter.creator.trim()) && !filterItems(d.items, { ...filter, typeId }).length) await load(typeId, true);
  }
  const kind = select({ label: "Kind", value: "", choices: [{ value: "", label: "Pick a kind" }, ...all], onChange: (v) => { filter.typeId = Number(v) || 0; draw(); if (filter.typeId && !kinds.get(filter.typeId)?.pages) void load(filter.typeId, true); } });
  d.watch(ctx, draw);
  return h("div", { class: "stack" }, view?.el ?? null, h("div", { class: "fields" }, kind.el, searchField({ label: "Name or id", onSearch: (q) => { filter.q = q; draw(); } }).el, searchField({ label: "Creator", onSearch: (q) => { filter.creator = q; draw(); } }).el), tray, note, rows.el, foot);
};
