// Which piece of layered clothing goes over which. The outermost is on top.
import { h } from "../../../../../core";
import { emptyState } from "../../../../../ui/flow.shared";
import { icon, iconButton } from "../../../../../ui";
import { iDown, iGrip, iUp } from "../../../../../ui/icons";
import { sortable } from "../../../../../ui/list.shared";
import { LAYER_HINT } from "../../../look/groups";
import { layerSequence, moveLayer, placeLayer } from "../../../look/plan";
import { picture } from "../../../view.shared";
import type { Screen } from "../app";

export const screen: Screen = (e, ctx) => {
  const { store } = e, list = h("div", { class: "order", role: "list" }), el = h("div", { class: "form" });
  const seq = () => layerSequence(store.look.assets).reverse();
  const put = (assets: ReturnType<typeof moveLayer>) => { if (assets) store.edit({ assets }); };
  sortable(list, { grip: ".grip", signal: ctx.signal, label: (x) => x.dataset["name"] ?? "", onMove: (from, to) => { const s = seq().reverse().map((a) => a.id), n = s.length - 1, id = s[n - from]; if (id) put(placeLayer(store.look.assets, s, id, n - to)); } });
  let last = "";
  const draw = () => {
    const all = seq(), key = all.map((a) => a.id).join();
    if (key === last && el.childNodes.length) return;
    last = key;
    if (!all.length) { el.replaceChildren(emptyState({ title: "No layered clothing", text: "Put on a jacket, sweater, dress or another layered piece first." })); return; }
    list.replaceChildren(...all.map((a, i) => h("div", { role: "listitem", "data-name": a.name }, h("button", { type: "button", class: "grip", "aria-label": `Move ${a.name}` }, icon(iGrip)), h("span", { class: "mini" }, picture(ctx, "assets", a.id)), h("span", { class: "what" }, a.name),
      iconButton({ icon: iUp, label: "Further out", kind: "quiet", size: "s", disabled: i === 0, onPress: () => put(moveLayer(store.look.assets, a.id, "out")) }).el, iconButton({ icon: iDown, label: "Further in", kind: "quiet", size: "s", disabled: i === all.length - 1, onPress: () => put(moveLayer(store.look.assets, a.id, "in")) }).el)));
    if (!list.isConnected) el.replaceChildren(h("p", { class: "muted small" }, LAYER_HINT), list);
  };
  store.on(draw, ctx.signal);
  draw();
  return el;
};
