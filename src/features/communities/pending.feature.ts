// "Pending requests" at the end of the Communities list. Nothing at all when there are none. One request per page.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { pendingRequests } from "./api";
import { biggest, BOX, followRows, SIDE, theirRows } from "./list-box";

export const feature: Feature = { on: "groups.pendingRequests", pages: ["communities"], when: { near: `${SIDE} ${BOX}` } };
export const start: Start = async (ctx) => {
  if (!viewer()) return;
  const all = await pendingRequests(ctx);
  if (!all.length || ctx.signal.aborted) return;
  // the order keeps them last when the list itself is sorted; data-rx-row keeps list.feature.ts away from them
  const parts = [h("div", { class: "groups-list-heading rx-gx-pend" }, "Pending requests"),
    ...all.map((p) => h("a", { class: "groups-list-item rx-gx-pend", href: `/communities/${p.id}/` }, h("span", { class: "groups-list-item-thumbnail" }), h("div", { class: "group-list-item-info" }, p.name)))];
  parts.forEach((el, i) => { el.dataset["rxRow"] = "1"; el.style.order = String(100001 + i); });
  ctx.style(".rx-gx-pend.groups-list-heading{margin-top:16px;border-top:1px solid var(--rx-line);padding-top:12px}");
  /** Straight in the list that holds the rows, and last there. */
  const settle = () => {
    const side = ctx.signal.aborted ? null : document.querySelector<HTMLElement>(SIDE), list = side && biggest(side, theirRows(side));
    if (!list || parts.every((el, i) => list.children[list.children.length - parts.length + i] === el)) return;
    list.append(...parts);
  };
  ctx.undo(() => { for (const el of parts) el.remove(); });
  followRows(ctx, settle);
  settle();
};
