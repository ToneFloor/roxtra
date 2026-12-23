// What is in an outfit, a bundle or a look. Each piece can be put on by itself.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { skeleton } from "../../../../../ui/flow.shared";
import { openDialog } from "../../../../../ui/window.shared";
import type { Look } from "../../../look/types";
import { picture, failed, VIEW_CSS } from "../../../view.shared";
import { setOf } from "../add";
import type { Editor } from "../app";
import { cardEl, mark } from "../cards";
import type { Card } from "../lists";
import { CSS } from "../style";
import { EMOTE, isOn, press, wearAll } from "../wear";

export function contents(e: Editor, c: Pick<Card, "kind" | "id" | "name" | "type">): void { showLook(e, c.name, () => setOf(e.ctx, c)); }
export function showLook(e: Editor, title: string, get: () => Promise<Look>): void {
  const stop = new AbortController(), box = h("div", null, skeleton("box", { height: 200 }));
  let look: Look | null = null;
  const all = button({ label: "Put everything on", disabled: true, onPress: () => { if (look) { e.store.set(wearAll(e.store.doc, look)); win.close(); } } });
  const win = openDialog({ title, body: box, actions: [all.el], size: "m", closed: true, css: VIEW_CSS + CSS.replace(":host{display:block;height:100%}\n.rx{height:100%;", ".rx{"), onClose: () => stop.abort() });
  const load = () => get().then((l) => {
    if (stop.signal.aborted) return;
    look = l; all.set({ disabled: l.assets.every((a) => a.assetType.id === EMOTE) });
    const cards = l.assets.map((a) => ({ a, el: cardEl(e, { name: a.name, line: a.assetType.name, pic: picture(e.ctx, "assets", a.id), on: isOn(e.store.look, a.id), press: () => { const d = press(e.store.doc, a); if (d) e.store.set(d); else e.stage.act({ emote: a.id }, e.store.look.type); } }) }));
    e.store.on(() => { for (const x of cards) mark(x.el, isOn(e.store.look, x.a.id)); }, stop.signal);
    box.replaceChildren(l.assets.length ? h("div", { class: "items" }, cards.map((x) => x.el)) : h("p", { class: "muted" }, "Nothing is left in it."));
  }, (x: unknown) => { if (!stop.signal.aborted) box.replaceChildren(failed("Couldn't load this.", x, () => { box.replaceChildren(skeleton("box", { height: 200 })); void load(); })); });
  void load();
}
