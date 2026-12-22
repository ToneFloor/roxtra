// An item page Roblox answers with "not found". A normal page never gets further than this.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "items.hidden", pages: ["item", "bundle"], when: { near: ".request-error-page-content,.default-error-page,.error-page-container" } };
export const start: Start = async (ctx) => (await import("./item-card")).show(ctx);
