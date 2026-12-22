// "Created Oct 31, 2014" under the owner's name.
import { h, type Feature, type Start } from "../../core";
import { created } from "./api";
import { utcDate } from "./format";

const OWNER = ".profile-header-details-owner-name";
export const feature: Feature = { on: "groups.createdDate", pages: ["communities"], when: { near: OWNER }, slot: { at: OWNER, where: "after", height: 18 } };
export const start: Start = async (ctx) => {
  if (!ctx.page.id || !ctx.slot) return;
  const date = utcDate(await created(ctx, ctx.page.id));
  if (date) ctx.slot.append(h("div", { class: "rx-gx-created text-caption-medium content-muted" }, `Created ${date}`)); // nothing: the space goes away
};
