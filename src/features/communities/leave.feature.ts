// "Leave communities" above the Communities list. The button only opens a window; nothing is asked or changed before that.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { button, mount } from "../../ui";
import { isListPath } from "./leaving";

const SIDE = ".groups-list-sidebar";
export const feature: Feature = { on: "groups.bulkLeave", pages: ["communities"], when: { near: SIDE } };
export const start: Start = (ctx) => {
  const me = viewer();
  if (!me || !isListPath(location.pathname)) return;
  const host = h("div", { id: "rx-gx-leave", "data-rx-row": "1", style: { padding: "8px" } });
  const open = button({ label: "Leave communities…", size: "s", wide: true, onPress: () => { void import("./leave-window").then((m) => { if (!ctx.signal.aborted) m.show(ctx, me); }); } });
  mount(host, { signal: ctx.signal, closed: true }).box.append(open.el);
  ctx.place(host, { at: SIDE, where: "first" });
};
