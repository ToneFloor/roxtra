// The wear plan: put several changes together, look at the result, then send the whole worn list at once. That way more than one item of a kind
// can be worn. Nothing is sent before the yes, and the plan is made again on what you wear at that moment.
import { h } from "../../../core";
import { many } from "../../../core/format";
import { button } from "../../../ui";
import { emptyState } from "../../../ui/flow.shared";
import { checkbox } from "../../../ui/forms.shared";
import { iClose, iGrip } from "../../../ui/icons";
import { icon, iconButton } from "../../../ui";
import { sortable } from "../../../ui/list.shared";
import { undoable } from "../../../ui/toast.shared";
import { applyLayerMeta, EDITOR_ACCESSORY_CAP, layerOrders, layerSequence, placeLayer, type Edit, type Plan, type WAsset } from "../api/avatar.shared";
import { askAndWear, toneOf } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { LAYER_HINT } from "../look/groups";
import type { Pane } from "./panel";
import { preview } from "./preview";

export const pane: Pane = (ctx, d) => {
  const view = preview(ctx), facts = h("div", { class: "stack" }), worn = h("div"), adds = h("div"), layers = h("div", { role: "list" }), layerBox = h("section", { class: "group" }, h("h3", null, "Layered clothing"), h("p", { class: "small muted" }, LAYER_HINT), layers);
  const dirty = () => d.draft.add.size + d.draft.remove.size + d.draft.orders.size > 0;
  const go = button({ label: "Review and wear", kind: "primary", onPress: () => { void wear(); } }), clear = button({ label: "Clear plan", kind: "quiet", onPress: () => {
    const was = structuredClone(d.draft);
    d.clear();
    undoable("Plan cleared", () => { for (const [id, a] of was.add) d.draft.add.set(id, a); for (const id of was.remove) d.draft.remove.add(id); for (const [id, n] of was.orders) d.draft.orders.set(id, n); d.changed(); });
  } });
  const warnings = (p: Plan, c = d.caps()): string[] => [
    ...(p.limits.accessories > EDITOR_ACCESSORY_CAP ? [`${p.limits.accessories} accessories is more than Roblox's own editor allows (${EDITOR_ACCESSORY_CAP}). Roblox may refuse it.`] : []),
    ...p.beyondEditor.map((b) => `${b.count} × ${b.name}: Roblox's editor allows ${b.max}.`), ...p.errors.map((e) => `Left out: ${e}`),
    ...(p.limits.accessories > c.accessories || p.limits.layered > c.layered ? ["This is over your own limit."] : [])];
  const kind = (a: WAsset) => h("span", { class: "small muted" }, a.assetType.name);
  let seq: number[] = [];

  function draw(): void {
    const l = d.look;
    if (!l) return;
    const p = d.plan(l), c = d.caps(), add = [...d.draft.add.values()], bad = warnings(p);
    facts.replaceChildren(h("p", null, h("b", { class: p.limits.accessories >= c.accessories ? "warn" : "" }, `Accessories ${p.limits.accessories} of ${c.accessories}`), " · ", h("b", { class: p.limits.layered >= c.layered ? "warn" : "" }, `Layered clothing ${p.limits.layered} of ${c.layered}`)),
      h("p", { class: "small muted" }, "Your limit is in the ROXTRA settings, under Avatar."), ...(bad.length ? [h("ul", { class: "lines warn" }, bad.map((x) => h("li", null, x)))] : []));
    worn.replaceChildren(...(l.assets.length ? l.assets.map((a) => h("div", { class: "entry low", "data-asset": a.id }, checkbox({ label: `Take off ${a.name}`, checked: d.draft.remove.has(a.id), onChange: (on) => { if (on) d.draft.remove.add(a.id); else d.draft.remove.delete(a.id); d.changed(); } }).el, kind(a))) : [emptyState({ title: "Nothing worn" })]));
    adds.replaceChildren(...(add.length ? add.map((a) => h("div", { class: "entry low", "data-asset": a.id }, h("span", { class: "what" }, h("span", null, a.name)), kind(a),
      iconButton({ icon: iClose, label: `Leave out ${a.name}`, kind: "quiet", size: "s", onPress: () => { d.draft.add.delete(a.id); d.changed(); } }).el)) : [emptyState({ title: "Nothing yet", text: "Add items from Owned items." })]));
    const order = layerSequence(p.assets).reverse();
    seq = order.map((a) => a.id);
    layerBox.hidden = seq.length < 2;
    layers.replaceChildren(...order.map((a) => h("div", { class: "entry low", role: "listitem", "data-asset": a.id }, h("button", { type: "button", class: "grip", "data-rx-grip": "", "aria-label": `Move ${a.name}` }, icon(iGrip)), h("span", { class: "what" }, h("span", null, a.name)), kind(a))));
    go.set({ disabled: !dirty() }); clear.set({ disabled: !dirty() });
    view?.show({ ...l, assets: p.assets });
  }
  sortable(layers, { grip: "[data-rx-grip]", signal: ctx.signal, label: (el) => el.querySelector(".what")?.textContent ?? "", onMove: (from, to) => {
    const id = seq[from], l = d.look;
    if (!id || !l) return;
    const inner = [...seq].reverse(), next = placeLayer(d.plan(l).assets, inner, id, inner.length - 1 - to);
    if (next) { d.draft.orders.clear(); for (const [k, o] of layerOrders(next)) d.draft.orders.set(k, o); }
    d.changed();
  } });
  async function wear(): Promise<void> {
    const l = d.look;
    if (!l) return;
    const sent = structuredClone(d.draft), p = d.plan(l, sent), order = sent.orders.size ? layerSequence(p.assets) : [], notes = [...warnings(p), ...(order.length > 1 ? [`Layers, from the inside out: ${order.map((a) => a.name).join(", ")}`] : [])];
    const edit: Edit = (cur) => { const a = d.plan(cur, sent).assets; return { ...cur, assets: sent.orders.size ? applyLayerMeta(a) : a }; };
    go.set({ busy: true });
    const r = await askAndWear(ctx, { title: "Wear this plan?", confirm: p.assets.length === 1 ? "Wear this item" : `Wear these ${p.assets.length} items`, edit, note: h("div", null, h("p", null, `You then wear ${many(p.assets.length, "item")}.`), notes.length ? h("ul", null, notes.map((x) => h("li", null, x))) : null) }).finally(() => go.set({ busy: false }));
    if (!r.text) return;
    if (r.state === "done") { d.clear(sent); redraw(); }
    d.say(r.text, toneOf(r));
  }
  d.watch(ctx, draw);
  return h("div", null, h("div", { class: "cols" }, view?.el ?? null, h("div", { class: "stack" }, facts, h("div", { class: "row" }, clear.el, go.el))),
    h("div", { class: "cols two" }, h("section", { class: "group" }, h("h3", null, "Worn now"), worn), h("section", { class: "group" }, h("h3", null, "To put on"), adds)), layerBox);
};
