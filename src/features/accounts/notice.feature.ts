// A calm reminder in Roblox's login card, under its heading: look at the address before you type a password. The words are ROXTRA's own.
import { h, type Feature, type Start } from "../../core";
import { enter, icon, mount } from "../../ui";
import { iShield } from "../../ui/icons";

const SLOT = '[data-rx-slot="accounts/notice"]'; // Inside the card: Roblox lays out what stands around it as a row, and a note there pushed the card aside (seen signed out, 2026-12-25: Roblox shows one of two designs)
export const feature: Feature = { on: "ui.loginNotice", pages: ["other"], when: { near: SLOT }, slot: { at: "#login-base :is(.login-header,#login-foundation-heading)", where: "after", height: 68 } };

export const start: Start = (ctx) => {
  if (!ctx.slot) return;
  const note = h("div", { class: "note", role: "note" }, icon(iShield, 20), h("div", null, h("b", null, "Is this www.roblox.com?"), h("div", { class: "small muted" }, "Look at the address bar before you type your password. Never paste a code or cookie someone sent you.")));
  // no width of its own: the card is as wide as what is in it
  mount(ctx.slot, { signal: ctx.signal, css: ".note{display:flex;gap:8px;width:0;min-width:100%;padding:4px 0 12px;text-align:start}" }).box.append(note);
  void enter(note, { from: "fade" });
};
