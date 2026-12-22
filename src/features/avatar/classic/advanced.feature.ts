// "Advanced" as its own link under Roblox's Redraw line, for people who turned the quick tools off.
import { h, type Feature, type Start } from "../../../core";
import { mount } from "../../../ui";
import { disclosure } from "../../../ui/flow.shared";
import { VIEW_CSS } from "../view.shared";
import { advanced, ADVANCED_CSS, reporter } from "./advancedPanel.shared";
import { redrawLine } from "./page.shared";

export const feature: Feature = { on: { all: ["avatar.advanced", { id: "avatar.quick", not: true }] }, pages: ["avatar"], when: { near: ".redraw-avatar, #avatar-react-container, #horizontal-tabs" } };
export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-adv" }), root = mount(host, { signal: ctx.signal, closed: true, css: VIEW_CSS + ADVANCED_CSS }), { el, say } = reporter(ctx);
  root.box.append(disclosure({ label: "Advanced", body: () => [advanced(ctx, say), el] }).el);
  ctx.place(host, { at: redrawLine });
};
