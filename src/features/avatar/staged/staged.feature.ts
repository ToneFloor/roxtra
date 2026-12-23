// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (avatar editor redesign).
// The staged editor around a live 3D picture, off by default. When the full editor is on, Roblox's page is hidden and this never starts.
import { report, type Feature, type Start } from "../../../core";
/** Room for the recent items above Roblox's grid, or the grid jumps when they come: 24 around them, 40 the search, 72 the tabs, 240 the list. */
export const feature: Feature = { on: "avatar.aved", pages: ["avatar"], when: { near: ".left-wrapper .avatar-thumbnail" }, slot: { at: "body:has(.left-wrapper .redraw-avatar) .right-wrapper > .tab-content", where: "before", height: 376 } };
export const start: Start = async (ctx) => {
  if (ctx.slot && !ctx.get("aved.recent")) ctx.slot.style.minHeight = "0";
  const { open } = await import("./editor");
  if (!await open(ctx) && !ctx.signal.aborted) report("staged editor", new Error("Roblox's editor looks different, or the avatar couldn't be read"));
};
