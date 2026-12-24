// What you own, one kind at a time: Roblox limits how fast these lists can be read. With the wear plan on, each item can go into it.
import { h } from "../../../core";
import { passes } from "../../../core/again";
import { robux } from "../../../core/format";
import { item as itemRow } from "../../../core/lookups";
import { button } from "../../../ui";
import { chip, noMatch, skeleton } from "../../../ui/flow.shared";
import { searchField } from "../../../ui/forms.shared";
import { select } from "../../../ui/float.shared";
import { list } from "../../../ui/list.shared";
import { dropVerdict, isAccessory, isLayered, typeChoices } from "../api/avatar.shared";
import { classify, type PriceInfo } from "../look/cost";
import { autoLoadAllowed, filterItems, type OwnedItem } from "../look/owned";
import { catalogUrl } from "../look/text";
import { failed, picture, toPrice } from "../view.shared";
import { asItem, type Desk } from "./desk";
import type { Pane } from "./panel";
import { ownedPage } from "./ownedPage";
import { preview } from "./preview";

type Kind = { token: string | null; pages: number; auto: number; busy: boolean; /** Why the last load failed. */ wrong?: unknown };
/** Outlives a change of tab, as the desk's items do. */
const kept = new WeakMap<Desk, { kinds: Map<number, Kind>; prices: Map<number, PriceInfo> }>();
export const pane: Pane = (ctx, d) => {
  const { kinds, prices } = kept.get(d) ?? { kinds: new Map<number, Kind>(), prices: new Map<number, PriceInfo>() };
  kept.set(d, { kinds, prices });
  const plan = ctx.get("avatar.multiEquip"), view = plan ? preview(ctx, { height: 260 }) : null;
  const filter = { q: "", typeId: 0, creator: "" }, all = typeChoices(d.rules).flatMap((g) => g.types.map((t) => ({ value: String(t.id), label: t.name, hint: g.group })));
  const note = h("p", { class: "small muted", role: "status" }), tray = h("div", { class: "row" }), foot = h("div");
  const inPlan = (id: number) => d.draft.add.has(id) || !!d.look?.assets.some((a) => a.id === id && !d.draft.remove.has(id));
  const priceOf = (id: number) => { const c = prices.has(id) ? classify(prices.get(id)) : null; return !c || c.kind === "unknown" ? "" : c.kind === "free" ? "Free" : c.price !== null ? robux(c.price) : c.kind === "limited" ? "Limited, none for sale" : "Off sale"; };
  const rows = list<OwnedItem>({ label: "Your items", items: [], key: (i) => `${i.typeId}:${i.id}`, rowHeight: 64, signal: ctx.signal, row: (i) => h("div", { class: "entry", "data-item": i.id }, picture(ctx, "assets", i.id),
    h("span", { class: "what", title: i.name }, h("a", { href: catalogUrl(i.id), target: "_blank", rel: "noopener" }, i.name), h("span", { class: "small muted" }, [i.typeName, i.creator && `by ${i.creator}`, priceOf(i.id)].filter(Boolean).join(" · "))),
    plan ? button({ label: inPlan(i.id) ? "In the plan" : "Add to plan", size: "s", disabled: inPlan(i.id), onPress: () => add(i) }).el : null) });
  /** Over your limit it waits in the plan, but is not worn: say so here too. */
  function add(i: OwnedItem): void {
    d.addToDraft(i);
    const l = d.look, p = l && d.plan(l);
    if (!l || !p || p.assets.some((a) => a.id === i.id)) { d.say("", "good"); return; }
    const c = d.caps(), v = dropVerdict(l.assets, [...d.draft.add.values()].filter((a) => a.id !== i.id), d.draft.remove, asItem(i), d.rules, c), why = v.ok ? i.name : v.reason, full = isAccessory(i.typeId) ? p.limits.accessories >= c.accessories : isLayered(i.typeId) && p.limits.layered >= c.layered;
    d.say(`Left out of the plan: ${why}.${full ? " Take something off in Wear plan first." : ""}`, "bad");
  }

  function draw(): void {
    const hits = filterItems(d.items, filter), k = kinds.get(filter.typeId), first = k?.busy && !k.pages;
    rows.items(hits); rows.refresh();
    note.textContent = k?.wrong || first ? "" : !kinds.size ? "Pick a kind of item to load what you own of it." : `${hits.length} of ${d.items.length} loaded items`;
    foot.replaceChildren(...(kinds.size && !first && !k?.wrong && !hits.length && (filter.q.trim() || filter.creator.trim()) ? [noMatch()] : []), ...(first ? [skeleton("text", { count: 4 })] : k?.wrong ? [failed("Your items couldn't be loaded.", k.wrong, () => void load(filter.typeId, false))] : k?.token ? [button({ label: "Load more", busy: k.busy, onPress: () => load(filter.typeId, false) }).el] : []));
    if (!plan) return;
    tray.replaceChildren(...(d.recent.length ? [h("span", { class: "small muted" }, "Recent"), ...d.recent.map((i) => chip({ label: i.name, pressed: inPlan(i.id), onPress: () => add(i) }).el)] : []));
    if (d.look) view?.show({ ...d.look, assets: d.plan(d.look).assets });
  }
  async function load(typeId: number, auto: boolean): Promise<void> {
    const k = kinds.get(typeId) ?? { token: null, pages: 0, auto: 0, busy: false };
    kinds.set(typeId, k);
    if (k.busy || (k.pages && !k.token) || (auto && !autoLoadAllowed(k.auto))) return;
    if (auto) k.auto++;
    k.busy = true; k.wrong = null; draw();
    try {
      const p = await ownedPage(ctx, typeId, k.token);
      const info = await Promise.all(p.rows.map((x) => itemRow(ctx, `Asset:${x.id}`).catch((e: unknown) => { if (passes(e) || ctx.signal.aborted) throw e; return null; }))); // the desk keeps these rows: none without its maker and price
      p.rows.forEach((x, n) => {
        const r = info[n], text = (v: unknown) => (typeof v === "string" && v ? v : "");
        if (r) prices.set(x.id, toPrice(r));
        if (d.items.some((i) => i.id === x.id && i.typeId === typeId)) return;
        const by = text(r?.["creatorName"]);
        d.items.push({ id: x.id, name: text(r?.["name"]) || x.name || `#${x.id}`, typeId, typeName: all.find((t) => t.value === String(typeId))?.label ?? "Item", ...(by ? { creator: by } : {}) });
      });
      k.token = p.next === k.token ? null : p.next; k.pages++;
    } catch (e) { if (!ctx.signal.aborted) k.wrong = e; else if (auto) k.auto--; }
    k.busy = false;
    if (ctx.signal.aborted) return;
    draw();
    // typed something and nothing matches yet: one more page, never more than two by itself
    if (auto && !k.wrong && k.token && (filter.q.trim() || filter.creator.trim()) && !filterItems(d.items, { ...filter, typeId }).length) await load(typeId, true);
  }
  const kind = select({ label: "Kind", value: "", choices: [{ value: "", label: "Pick a kind" }, ...all], onChange: (v) => { filter.typeId = Number(v) || 0; draw(); if (filter.typeId && !kinds.get(filter.typeId)?.pages) void load(filter.typeId, true); } });
  d.watch(ctx, draw);
  return h("div", { class: "stack" }, view?.el ?? null, h("div", { class: "fields" }, kind.el, searchField({ label: "Name or ID", onSearch: (q) => { filter.q = q; draw(); } }).el, searchField({ label: "Creator", onSearch: (q) => { filter.creator = q; draw(); } }).el), tray, note, rows.el, foot);
};
