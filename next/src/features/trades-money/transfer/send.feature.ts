// "Send Robux" on a profile. The button only opens a window; nothing leaves without the amount typed there and the kit's confirm.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, mount } from "../../../ui";
import { whoIs } from "../net";

const HEAD = ".user-profile-header-info";
export const feature: Feature = { on: "plus.sendRobux", pages: ["profile"], when: { near: HEAD } };
export const start: Start = async (ctx) => {
  const to = ctx.page.id, me = await whoIs(ctx);
  if (!to || !me || me === to || ctx.signal.aborted) return;
  const host = h("div", { style: { display: "inline-block", margin: "8px 8px 0 0", verticalAlign: "top" } }); // beside other small buttons there, whichever comes first
  const send = button({ label: "Send Robux", size: "s", onPress: () => { send.set({ busy: true }); void import("./window").then((m) => { send.set({ busy: false }); return m.openTransfer(ctx, to, send.el); }).catch(() => send.set({ busy: false })); } });
  mount(host, { signal: ctx.signal, closed: true }).box.append(send.el);
  ctx.place(host, { at: HEAD, where: "last" });
  void enter(host, { from: "fade" });
};
