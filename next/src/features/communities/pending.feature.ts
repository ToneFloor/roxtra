// "Pending requests" at the end of the Communities list. Nothing at all when there are none. One request per page.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { pendingRequests } from "./api";

const BOX = ".groups-list-sidebar .groups-list-items-container";
export const feature: Feature = { on: "groups.pendingRequests", pages: ["communities"], when: { near: BOX } };
export const start: Start = async (ctx) => {
  if (!viewer()) return;
  const all = await pendingRequests(ctx);
  if (!all.length) return;
  // the order keeps it last when the list itself is sorted; data-rx-row keeps list.feature.ts away from it
  ctx.place(h("div", { class: "rx-gx-pending", "data-rx-row": "1", style: { order: "100001", marginTop: "16px" } },
    h("div", { class: "groups-list-heading text-caption-large rx-gx-pend", style: { padding: "12px 8px 4px" } }, "Pending requests"),
    ...all.map((p) => h("a", { class: "groups-list-item rx-gx-pend", href: `/communities/${p.id}/` }, h("span", { class: "groups-list-item-thumbnail" }), h("div", { class: "group-list-item-info" }, p.name)))), { at: BOX, where: "last" });
};
