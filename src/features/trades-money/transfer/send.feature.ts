// "Send Robux" on a profile, in the row with the friend counts. The button only opens a window; nothing leaves without the amount typed there and the kit's confirm.
import { h, type Feature, type Start } from "../../../core";
import { icon, real } from "../../../ui";
import { headerPill } from "../../profile/public";
import { whoIs } from "../net";

export const feature: Feature = { on: "plus.sendRobux", pages: ["profile"], when: { near: ".user-profile-header a.radius-circle" } };
export const start: Start = async (ctx) => {
  const to = ctx.page.id, me = await whoIs(ctx);
  if (!to || !me || me === to || ctx.signal.aborted) return;
  const send = h("button", { type: "button", "data-rx": "send-robux" }, icon("M20 4L10.5 13.5M20 4l-6 16-3.5-6.5L4 10z"), "Send Robux");
  send.addEventListener("click", (e) => { if (real(e)) void import("./window").then((m) => m.openTransfer(ctx, to, send)).catch(() => {}); });
  await headerPill(ctx, send, 3);
};
