// A calm reminder above Roblox's login form: look at the address before you type a password. The words are ROXTRA's own.
// The idea is RoValra's (GPL-3.0), src/content/features/scamprevention/loginBanner.js @4c2206d, https://github.com/NotValra/RoValra.
import { h, type Feature, type Start } from "../../core";
import { enter, icon, mount } from "../../ui";
import { iShield } from "../../ui/icons";

const SLOT = '[data-rx-slot="accounts/notice"]'; // Roblox's login page, looked at signed out on 2026-12-21
export const feature: Feature = { on: "ui.loginNotice", pages: ["other"], when: { near: SLOT }, slot: { at: "#login-base .login-section", where: "before", height: 96 } };

export const start: Start = (ctx) => {
  if (!ctx.slot) return;
  const note = h("div", { class: "note", role: "note" }, icon(iShield, 20), h("div", null, h("b", null, "Is this www.roblox.com?"), h("div", { class: "small muted" }, "Look at the address bar before you type your password. Never paste a code or cookie someone sent you.")));
  mount(ctx.slot, { signal: ctx.signal, css: ".note{display:flex;gap:8px;width:271px;max-width:100%;box-sizing:border-box;margin:0 auto;padding:0 12px 12px}" }).box.append(note);
  void enter(note, { from: "fade" });
};
