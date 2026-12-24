// "Currently wearing" of the staged editor: tiles in groups, the face switch, wear by id and the order of layers. All of it only in the draft.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { button, icon, iconButton } from "../../../ui";
import { disclosure, emptyState } from "../../../ui/flow.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import { iClose, iEdit, iGrip } from "../../../ui/icons";
import { sortable } from "../../../ui/list.shared";
import { addMany, applyLayerMeta, gridCaps, layerSequence, placeLayer, type WAsset } from "../api/avatar.shared";
import { findPasted } from "../api/items.shared";
import { classify } from "../look/cost";
import { facialOn, groupWorn, withFacial } from "../look/draft";
import { LAYER_HINT } from "../look/groups";
import { canRefine } from "../look/refine";
import { cutText } from "../look/refs";
import { picture, pricesOf } from "../view.shared";
import type { Stage } from "./state";

const OPEN = "rx.aved.wear";
const remembered = (): boolean => { try { return localStorage.getItem(OPEN) !== "0"; } catch { return true; } };
export function makeWearing(ctx: Ctx, s: Stage): HTMLElement {
  const count = h("p", { class: "small muted", "data-rx": "aved-count" }), groups = h("div"), layers = h("div", { role: "list" }), layerBox = h("div", null, h("h4", null, "Layers"), h("p", { class: "small muted" }, LAYER_HINT), layers), off = new Set<number>(), asked = new Set<number>();
  const face = toggle({ label: "Facial animation", checked: false, onChange: (on) => s.commit(withFacial(s.draft, on)) });
  let was = "", seq: number[] = [], asking: Promise<void> | null = null;

  function tile(a: WAsset): HTMLElement {
    const adj = canRefine(s.rules, a.assetType.id);
    return h("div", { class: `worn${s.sel === a.id ? " on" : ""}`, title: `${a.name} (${a.assetType.name})`, "data-id": a.id }, picture(ctx, "assets", a.id), h("span", { class: "name" }, a.name), off.has(a.id) ? h("span", { class: "small muted" }, "Off sale") : null,
      h("span", { class: "acts" }, adj ? iconButton({ icon: iEdit, label: `Adjust ${a.name}`, kind: "quiet", size: "s", onPress: () => s.select(s.sel === a.id ? 0 : a.id) }).el : null, iconButton({ icon: iClose, label: `Take off ${a.name}`, kind: "quiet", size: "s", onPress: () => { s.toggle(a); } }).el));
  }
  function draw(): void {
    const d = s.draft, f = facialOn(d), key = JSON.stringify([d.map((a) => [a.id, a.meta?.["order"]]), s.sel, f, s.busy, [...off]]);
    if (key === was) return; // a slider moves: nothing here changes
    was = key;
    count.textContent = many(d.length, "item");
    face.set({ checked: f === true, disabled: f === null || s.busy });
    face.el.title = f === null ? "Wear a head that can move its face to use this" : "";
    groups.replaceChildren(...(d.length ? groupWorn(d).map((g) => h("section", null, h("h4", null, g.label), h("div", { class: "tiles" }, g.items.map(tile)))) : [emptyState({ title: "Nothing worn" })]));
    const order = layerSequence(d).reverse();
    seq = order.map((a) => a.id); layerBox.hidden = seq.length < 2;
    layers.replaceChildren(...order.map((a) => h("div", { class: "row line", role: "listitem", "data-id": a.id }, h("button", { type: "button", class: "grip", "data-rx-grip": "", "aria-label": `Move ${a.name}` }, icon(iGrip)), h("span", { class: "what" }, a.name))));
    sale();
  }
  /** Which ones can't be bought any more. Only a hint, so a failure shows nothing and is asked again: by one loop, for all that are on by then. */
  function sale(): void {
    asking ??= ctx.again(async () => {
      for (let ids: number[]; (ids = s.draft.map((a) => a.id).filter((id) => !asked.has(id))).length;) {
        const p = await pricesOf(ctx, ids), n = off.size;
        for (const id of ids) asked.add(id);
        for (const [id, x] of p) if (classify(x).kind === "offsale") off.add(id);
        if (off.size !== n && !ctx.signal.aborted) draw();
      }
    }).finally(() => { asking = null; });
  }
  sortable(layers, { grip: "[data-rx-grip]", signal: ctx.signal, label: (el) => el.querySelector(".what")?.textContent ?? "", onMove: (from, to) => {
    const id = seq[from], inner = [...seq].reverse(), next = id ? placeLayer(s.draft, inner, id, inner.length - 1 - to) : null;
    if (next) s.commit(applyLayerMeta(next)); else { was = ""; draw(); }
  } });
  const ids = textField({ label: "Item links or IDs", placeholder: "One or more, with spaces or on lines of their own", rows: 2, onInput: () => ids.set({ error: null }) });
  const add = button({ label: "Add to preview", size: "s", onPress: () => { const typed = ids.input.value, { era, base } = s; add.set({ busy: true }); void findPasted(ctx, typed, s.rules).then((f) => {
    if (era !== s.era || base !== s.base) { ids.set({ error: "Your avatar was saved, changed or discarded meanwhile, so nothing was added. Press again." }); return; }
    const p = addMany(s.draft, f.items, s.rules, gridCaps(s.rules)), wrong = [...f.errors, ...p.errors, cutText(typed)].filter(Boolean), done = p.added.length > 0 && !wrong.length && !s.busy && ids.input.value === typed; // busy: nothing is taken, and says so
    if (p.added.length) s.commit(p.assets);
    ids.set({ error: wrong.length ? wrong.join(". ") : null, ...(done ? { value: "" } : {}) });
  }, () => ids.set({ error: "The items couldn't be looked up. Try again." })).finally(() => add.set({ busy: false })); } });

  const box = disclosure({ label: "Currently wearing", open: remembered(), onToggle: (on) => { try { localStorage.setItem(OPEN, on ? "1" : "0"); } catch { /* storage is blocked */ } },
    body: () => h("div", { class: "stack" }, count, face.el, groups, disclosure({ label: "Advanced", body: () => h("div", { class: "stack" }, ids.el, h("div", null, add.el), layerBox) }).el) });
  s.watch(draw);
  return box.el;
}
