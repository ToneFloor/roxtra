// "Add to playlist" and "Hide this game" on the card you point at or tab to. One pair of buttons for the whole page: it goes where you are.
// The tile buttons of catalog-buying can bring their own two; then ours stay away.
import { h, type Feature, type On, type Start } from "../../../core";
import { enter } from "../../../ui";
import { reorder, tileButton } from "../../../ui/flow.shared";
import { iClose, iPlus } from "../../../ui/icons";
import { toast, undoable } from "../../../ui/toast.shared";
import { lists, LISTS } from "../lists/doors.shared";
import { changeHidden } from "../lists/store.shared";
import { gameOf, HOST, nameOf, UNIT } from "./gamecard.shared";
import { setMove } from "./view.shared";

const ours = (id: On, theirs: "discover.tilePlaylist" | "discover.tileHide"): On => ({ all: [id, { any: [{ id: "discover.tileButtons", not: true }, { id: theirs, not: true }] }] });
export const feature: Feature = { on: { any: [ours("discover.playlists", "discover.tilePlaylist"), ours("discover.hide", "discover.tileHide")] }, pages: ["charts"], when: { hover: UNIT } };

export const start: Start = (ctx) => {
  setMove(reorder);
  const theirs = (id: "discover.tilePlaylist" | "discover.tileHide") => ctx.get("discover.tileButtons") && ctx.get(id);
  // .rx-tile unsets everything with !important, so without ours the buttons inherit "none" and a press opens the game
  ctx.style(`${HOST}{position:relative}.rx-dc-tb{position:absolute;inset:6px 6px auto;z-index:3;display:flex;justify-content:space-between;pointer-events:none}.rx-dc-tb>.rx-tile{pointer-events:auto!important}`);
  const bad = (e: unknown) => toast({ text: e instanceof Error ? e.message : "Couldn't save", kind: "bad" });
  let card: Element | null = null, coming = 0;
  const add = tileButton({ icon: iPlus, label: "Add to playlist", onPress: () => {
    const game = card && gameOf(card);
    if (!game) return;
    coming++;
    lists.get().then((l) => l.add(add.el, game)).catch(bad).finally(() => { coming--; });
  } });
  const hide = tileButton({ icon: iClose, label: "Hide this game", onPress: () => {
    const on = card, game = card && gameOf(card); // which game it is now, not when the button was drawn
    if (!game) return;
    changeHidden({ type: "hide", universeId: game.universeId, name: game.name }).then(() => {
      if (card === on) leave();
      undoable(`${game.name || "Game"} hidden`, () => void changeHidden({ type: "unhide", universeId: game.universeId }).catch(bad));
    }, bad);
  } });
  const box = h("div", { class: "rx-dc-tb", [LISTS]: "" });
  // one of the two going on or off does not restart this file. Not `hidden`: the kit's tile button always shows
  const which = () => {
    const a = ctx.get("discover.playlists") && !theirs("discover.tilePlaylist"), b = ctx.get("discover.hide") && !theirs("discover.tileHide");
    if (a || b) box.replaceChildren(a ? add.el : h("i"), ...(b ? [hide.el] : [])); // neither: the file is on its way out
  };
  which();
  ctx.watch(["discover.playlists", "discover.hide", "discover.tileButtons", "discover.tilePlaylist", "discover.tileHide"], which);
  /** A popover that is open or on its way keeps the buttons where they are, also when it takes the focus: closing it gives the focus back to the plus.
   *  The focus only keeps them while the pointer is on no card: pointing at another card must still bring the buttons there. */
  const stays = (next: Element | null) => coming > 0 || add.el.getAttribute("aria-expanded") === "true" || (!next && box.contains(document.activeElement));
  function leave(): void { card = null; box.remove(); }
  const go = (e: { target: EventTarget | null }) => {
    const next = e.target instanceof Element ? e.target.closest(UNIT) : null;
    if ((next === card && box.isConnected) || stays(next)) return;
    const host = next?.matches(HOST) ? next : next?.querySelector(HOST);
    if (!next || !host || !gameOf(next)) { leave(); return; }
    card = next;
    const name = nameOf(next) || "this game";
    add.set({ label: `Add ${name} to a playlist` }); hide.set({ label: `Hide ${name}` });
    host.append(box);
    void enter(box, { from: "fade" });
  };
  ctx.on(document, "pointerover", go, { passive: true });
  ctx.on(document, "focusin", go);
  ctx.undo(leave);
  if (ctx.hit) go({ target: ctx.hit });
};
