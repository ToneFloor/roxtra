// Roblox shows an error on a pass's page: what the pass's own public record says.
// Derived from RoValra (GPL-3.0) src/content/features/games/gamePassViewer.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../core";

const ERROR = ".request-error-page-content,.default-error-page,.error-page-container";
export const feature: Feature = { on: { all: ["games.restricted", "games.restrictedPasses"] }, pages: ["pass"], when: { near: ERROR } };
export const start: Start = async (ctx) => {
  const id = Number(/^\/game-pass\/(\d+)/.exec(ctx.page.path)?.[1]);
  if (id) await (await import("./closed")).pass(ctx, id, () => { const e = document.querySelector(ERROR); return e?.closest(".request-error-page-content") ?? e; });
};
