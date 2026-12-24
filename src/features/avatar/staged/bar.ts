// Under the staged editor's picture: undo, redo, views, Save.
import { h, type Ctx } from "../../../core";
import { button, iconButton } from "../../../ui";
import { openMenu, openPopover } from "../../../ui/float.shared";
import { textField } from "../../../ui/forms.shared";
import { iDown, iEye, iFull, iRedo, iUndo } from "../../../ui/icons";
import { checkOutfitName, createOutfitStep, MAX_OUTFIT_NAME, preview, send, viewer } from "../api/avatar.shared";
import type { Report } from "../classic/advancedPanel.shared";
import type { Model } from "./model";
import type { Stage } from "./state";

export function makeBar(ctx: Ctx, s: Stage, m: Model, say: Report): HTMLElement {
  const undo = iconButton({ icon: iUndo, label: "Undo", kind: "quiet", onPress: () => s.undo() }), redo = iconButton({ icon: iRedo, label: "Redo", kind: "quiet", onPress: () => s.redo() });
  const discard = button({ label: "Discard", kind: "quiet", onPress: () => s.discard() }), save = button({ label: "Save", kind: "primary", onPress: () => { void s.save(); } });
  const views = iconButton({ icon: iEye, label: "View", kind: "quiet", onPress: () => { openMenu(views.el, { label: "View", items: [
    { label: "Saved 2D picture", checked: m.isFlat(), onPress: () => m.flatten(!m.isFlat()) },
    { label: "Framed like the thumbnail", checked: m.isFramed(), onPress: () => m.frame(!m.isFramed()) },
    { label: "Backdrop and floor", checked: m.el.classList.contains("scene"), onPress: () => { m.el.classList.toggle("scene"); } }, "line",
    { label: "Reset view", onPress: () => m.reset() }] }); } });
  const full = iconButton({ icon: iFull, label: "Full screen", kind: "quiet", onPress: () => { if (document.fullscreenElement) void document.exitFullscreen(); else void m.el.requestFullscreen().catch(() => {}); } });
  const more = iconButton({ icon: iDown, label: "More ways to save", onPress: () => {
    const name = textField({ label: "Name of the new outfit", placeholder: "Outfit name", maxLength: MAX_OUTFIT_NAME, onInput: () => name.set({ error: null }), onSubmit: () => { void make(); } });
    const go = button({ label: "Save as outfit", onPress: () => { void make(); } }), pop = openPopover(more.el, { label: "Save as outfit", body: h("div", { class: "stack" }, name.el, h("div", null, go.el)) });
    let busy = false;
    async function make(): Promise<void> {
      const wrong = checkOutfitName(name.input.value), me = viewer(), text = name.input.value.trim();
      if (wrong || !me) { name.set({ error: wrong ?? "Log in to Roblox first." }); return; }
      if (busy) return; // Enter in the field does not ask the button
      const edit = s.edit(); // as it is at the press: trying on goes on while this waits
      busy = true; go.set({ busy });
      const r = await send(ctx, me, async () => { const p = await preview(ctx, edit); return "error" in p ? p : createOutfitStep(text, p.out); });
      if (r.state === "refused" && name.el.isConnected) { busy = false; go.set({ busy }); name.set({ error: r.why }); return; } // the name stays, to try again
      pop.close();
      if (r.state === "done") say(`Saved the outfit "${text}".${s.dirty() ? " Your avatar itself is not saved yet." : ""}`, "good");
      else say(r.state === "unknown" ? "Roblox did not answer, so the outfit may be saved. Look in Avatars before you try again." : r.why, "bad");
    }
  } });
  const state = h("span", { class: "small muted" });
  s.watch(() => {
    const d = s.dirty();
    undo.set({ disabled: !s.canUndo }); redo.set({ disabled: !s.canRedo }); discard.set({ disabled: s.busy || !d });
    save.set({ busy: s.busy, disabled: !d && !s.busy }); more.set({ disabled: s.busy });
    state.textContent = d && !s.busy ? "Not saved" : "";
  });
  return h("div", { class: "row bar" }, undo.el, redo.el, views.el, full.el, h("div", { class: "ends" }, state, discard.el, save.el, more.el));
}
/** Ctrl+Z and Ctrl+Y, but not while typing. */
export function keys(ctx: Ctx, el: HTMLElement, s: Stage): void {
  ctx.on(el, "keydown", (e) => {
    const t = e.composedPath()[0], k = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || (t instanceof HTMLElement && t.matches("input:not([type=range],[type=checkbox]),textarea"))) return;
    if (k === "z" && !e.shiftKey) { e.preventDefault(); s.undo(); } else if (k === "y" || k === "z") { e.preventDefault(); s.redo(); }
  });
}
