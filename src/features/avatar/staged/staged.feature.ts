// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (avatar editor redesign).
// The staged editor around a live 3D picture, off by default. When the full editor is on, Roblox's page is hidden and this never starts.
import { report, type Feature, type Start } from "../../../core";
export const feature: Feature = { on: "avatar.aved", pages: ["avatar"], when: { near: ".left-wrapper .avatar-thumbnail" } };
export const start: Start = async (ctx) => {
  const { open } = await import("./editor");
  if (!await open(ctx) && !ctx.signal.aborted) report("staged editor", new Error("Roblox's editor looks different, or the avatar could not be read"));
};
