// CHANGES THE ACCOUNT, off by default: two buttons under the friends row, "Who can join me" and "Who sees me online" (privacybuttons.shared.ts).
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { mount } from "../../../ui";
import { homeBox } from "./box";
import { privacyButtons } from "./privacybuttons.shared";

export const feature: Feature = { on: "home.privacy", pages: ["home"], when: "dom" }; // it pushes the page: ready before Roblox draws it

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return;
  const host = h("section", { "data-rx": "privacy", "aria-label": "Quick privacy" }), root = mount(host, { signal: ctx.signal, closed: true, css: ".line{display:flex;flex-wrap:wrap;gap:8px;margin-left:-12px}" });
  root.box.append(h("div", { class: "line" }, privacyButtons(ctx, me)));
  await homeBox(ctx, host);
};
