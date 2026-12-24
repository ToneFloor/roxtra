// Starts the staged editor on Roblox's avatar page, and keeps the room it needs above Roblox's grid.
import { report, type Feature, type Start } from "../../../core";
import { ITEMS } from "../classic/page.shared";

export const feature: Feature = {
  on: "avatar.aved", pages: ["avatar"], when: { near: ".left-wrapper .avatar-thumbnail" },
  // the height of the recent items in editor.ts and recent.ts, measured by staged.browser.mjs. `:has`: no room on a page we don't know
  slot: { at: `body:has(.left-wrapper .redraw-avatar) ${ITEMS}`, where: "before", height: 376 },
};
const NOT_OPENED = "Roxtra's avatar editor did not start: Roblox's page looks different, or your avatar can't be read. Nothing on the page was changed.";
export const start: Start = async (ctx) => {
  const { slot, signal } = ctx;
  if (!ctx.get("aved.recent")) slot?.style.setProperty("min-height", "0"); // only as high as the adjust card, when that comes
  const opened = await import("./editor").then((editor) => editor.open(ctx));
  if (opened || signal.aborted) return;
  report("staged editor", new Error(NOT_OPENED));
};
