// Asks before Roblox's own Unfriend on a profile goes through, and keeps people you removed yourself off the "no longer friends" list.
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
    if (!ctx.get("friends.confirmUnfriend")) { import("./unfriend-ask").then((m) => m.removed(me, user), () => {}); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (open) return;
    open = true;
    import("./unfriend-ask").then((m) => m.ask(ctx, el, me, user), () => {
      // the window could not be loaded: the browser's own question is better than none, and better than a dead button
      if (window.confirm("Unfriend this person?")) el.click();
    }).finally(() => { open = false; });
  }, { capture: true });
};
