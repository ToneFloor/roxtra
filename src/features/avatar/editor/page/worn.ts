// What you are trying on, under the 3D view: press a picture for what you can do with it. The plus takes a link or an id.
import { h } from "../../../../core";
import { button, icon } from "../../../../ui";
import { reorder } from "../../../../ui/flow.shared";
import { openMenu, openPopover, tooltip } from "../../../../ui/float.shared";
import { textField } from "../../../../ui/forms.shared";
import { iPlus } from "../../../../ui/icons";
import { canRefine } from "../../look/refine";
import { cutText, parseRefs } from "../../look/refs";
import type { WAsset } from "../../look/types";
import { failed, picture } from "../../view.shared";
import type { Editor } from "./app";
import { counts, isLayered, LIMITS, takeOff } from "./state";

export const catalogLink = (id: number | string, kind = "Asset"): string => `https://www.roblox.com/${kind === "Bundle" ? "bundles" : kind === "Look" ? "looks" : "catalog"}/${id}`;
export const openTab = (url: string): void => { window.open(url, "_blank", "noopener"); };

export function wornList(e: Editor): HTMLElement {
  const { ctx, store } = e, plus = h("button", { type: "button", class: "mini", "aria-label": "Add an item by link or ID" }), rest = h("button", { type: "button", class: "mini rest", hidden: true }), tray = h("div", { class: "tray", role: "group", "aria-label": "What this avatar wears" }), line = h("div", { class: "counts small muted" }), el = h("div", { class: "wear" }, h("div", { class: "side" }, plus, rest), tray, line);
  plus.append(icon(iPlus));
  tooltip(plus, "Add by link or ID");
  const tiles = new Map<number, HTMLElement>();
  /** Two rows show. What does not is counted, and a press goes there: further down, and from the end back to the start. */
  const count = () => { const n = [...tiles.values()].filter((t) => { const y = t.offsetTop + t.offsetHeight / 2 - tray.scrollTop; return y < 0 || y > tray.clientHeight; }).length; rest.hidden = !n; rest.textContent = `${n} more`; };
  rest.addEventListener("click", (ev) => { if (ev.isTrusted) tray.scrollTop = tray.scrollTop + tray.clientHeight < tray.scrollHeight - 1 ? tray.scrollTop + tray.clientHeight : 0; });
  const sizes = new ResizeObserver(count);
  tray.addEventListener("scrollend", count); sizes.observe(tray); ctx.undo(() => sizes.disconnect());
  const act = (a: WAsset, back: boolean) => {
    const b = tiles.get(a.id)!, more = canRefine(e.rules, a.assetType.id);
    openMenu(b, { label: a.name, items: [
      ...(more ? [{ label: "Move, turn, resize", onPress: () => e.view("adjust", a.id) }] : []),
      ...(isLayered(a.assetType.id) ? [{ label: "Layer order", onPress: () => e.view("layers") }] : []),
      { label: "Item page", onPress: () => openTab(catalogLink(a.id)) },
      { label: "Take off", onPress: () => back ? store.set({ ...store.doc, bg: null }) : store.edit(takeOff(store.look, [a.id])) },
    ] });
  };
  const tile = (a: WAsset, back = false) => {
    const b = h("button", { type: "button", class: "mini", "aria-label": `${a.name}, ${back ? "background" : a.assetType.name}` }, picture(ctx, "assets", a.id));
    b.addEventListener("click", (ev) => { if (ev.isTrusted) act(a, back); });
    tooltip(b, a.name);
    return b;
  };
  const draw = () => {
    if (!store.ready) return;
    const { look, bg } = store.doc, all: [WAsset, boolean][] = [...(bg ? [[bg, true] as [WAsset, boolean]] : []), ...look.assets.map((a): [WAsset, boolean] => [a, false])], ids = new Set(all.map(([a]) => a.id));
    const bad = new Set(e.issues().flatMap((i) => i.ids));
    if (all.length !== tiles.size || all.some(([a]) => !tiles.has(a.id))) void reorder(tray, () => {
      for (const [id, t] of [...tiles]) if (!ids.has(id)) { t.remove(); tiles.delete(id); }
      tray.prepend(...all.filter(([a]) => !tiles.has(a.id)).map(([a, back]) => { const t = tile(a, back); tiles.set(a.id, t); return t; })); // what was just put on is seen
    });
    count();
    for (const [id, t] of tiles) t.classList.toggle("bad", bad.has(id));
    const n = counts(look);
    line.hidden = !e.prefs?.counter && !(["accessories", "layered", "makeup"] as const).some((k) => n[k] > LIMITS[k]);
    line.replaceChildren(...([["accessories", "Accessories"], ["layered", "Layered"], ["makeup", "Makeup"]] as const).map(([k, t]) => h("span", { class: n[k] > LIMITS[k] ? "over-it num" : "num" }, `${t} ${n[k]}/${LIMITS[k]}`)));
  };
  store.on((_, why) => { if (why !== "live") draw(); }, ctx.signal); e.onPrefs(draw); // live: a slider moves, and the same things are worn
  plus.addEventListener("click", (ev) => { if (!ev.isTrusted || !e.loaded()) return;
    const out = h("div", { role: "status", class: "small" });
    const go = async (text: string) => {
      const refs = parseRefs(text);
      if (!refs.length) { field.set({ error: "Paste an item link, a bundle link or an ID" }); return; }
      field.set({ error: null }); ok.set({ busy: true }); out.replaceChildren();
      try { const bad = [cutText(text), ...(await (await import("./add")).addRefs(e, refs)).failed].filter(Boolean).join(" "); if (!bad) pop.close(); else if (open) out.textContent = bad; else e.say(bad, "bad"); }
      catch (x) { if (open) out.replaceChildren(failed("Couldn't load that.", x, () => void go(text))); else e.oops("Couldn't load that.", x); } finally { ok.set({ busy: false }); }
    };
    const field = textField({ label: "Item links or IDs", placeholder: "roblox.com/catalog/…", onSubmit: (v) => void go(v) }), ok = button({ label: "Put on", kind: "normal", onPress: () => void go(field.input.value) });
    const pop = openPopover(plus, { label: "Add an item", side: "up", body: h("div", { class: "form", style: { width: "300px" } }, field.el, out, h("div", { class: "actions" }, ok.el)) });
    let open = true; void pop.closed.then(() => { open = false; }); // what goes wrong after that is a message
    field.input.focus();
  });
  draw();
  return el;
}
