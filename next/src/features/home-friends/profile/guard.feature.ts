// Asks before an Unfriend on a profile, sends it for the person in the question, and keeps people you removed yourself off the "no longer friends" list.
// The click is held here; the question and what follows are fetched then. Only the words on a button say what it is, so English only.
import type { Feature, Start } from "../../../core";
import { viewer } from "../../../core/net";
import { BUTTONS, HEADER, labelOf, target } from "./header";
import { isUnfriendLabel } from "./labels";

export const feature: Feature = { on: { any: ["friends.confirmUnfriend", "friends.unfriendNotice"] }, pages: ["profile"], when: { near: HEADER } };

export const start: Start = (ctx) => {
  let open = false;
  ctx.on(document, "click", (e) => {
    const el = e.isTrusted && e.target instanceof Element ? e.target.closest<HTMLElement>(BUTTONS) : null, user = target(), me = viewer();
    if (!el || !user || !me || user === me || !isUnfriendLabel(labelOf(el))) return;
    // read at the press, so a flip of the setting counts at once. The other setting is not read: whom you removed is saved either way
    if (!ctx.get("friends.confirmUnfriend")) { import("./unfriend-ask").then((m) => m.removed(me, user), () => {}); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (open) return;
    open = true;
    import("./unfriend-ask").then((m) => m.ask(ctx, me, user), () => {
      window.alert("ROXTRA could not open its question, so nobody was removed. Reload the page and try again."); // never without our own window
    }).finally(() => { open = false; });
  }, { capture: true });
};
