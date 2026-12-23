// A pass page that only shows an error: what the pass's public record says, in Roblox's error page. The card itself is in closed.ts.
import type { Feature, Start } from "../../core";

const ERROR = ".request-error-page-content, .default-error-page, .error-page-container";
export const feature: Feature = { on: { all: ["games.restricted", "games.restrictedPasses"] }, pages: ["pass"], when: { near: ERROR } };

export const start: Start = async (ctx) => {
  const id = Number(/^\/game-pass\/(\d+)/.exec(ctx.page.path)?.[1]);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const { pass } = await import("./closed");
  await pass(ctx, id, () => { const at = document.querySelector(ERROR); return at?.closest(".request-error-page-content") ?? at; });
};
