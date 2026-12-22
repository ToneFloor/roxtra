// The line under the title: the way into Details and your own playtime. Roblox's like bar and stats table show the numbers, so they are not here again.
// overviewmore.feature.ts does what is behind Details, so the UI kit does not load for a page nobody touches.
import { h, type Feature, type Start } from "../../core";
import { feedsOf, gameOf, MINUTE } from "./game.shared";
import { pushSample, readSamples, type Sample } from "./logic/stats";
import { sessions } from "./strip.shared";
import { MUTED, STRONG } from "./words";

export const feature: Feature = {
  on: "games.overview", pages: ["game"], when: { appears: ".game-title-container" },
  slot: { at: ".game-title-container", where: "last", height: 32 }, // its full height: it never pushes Play down
};

const CSS = `#rx-ov{max-width:300px;font-size:12px;line-height:16px;color:${MUTED}}
#rx-ov .rx-ov-foot{display:flex;flex-wrap:wrap;align-items:center;gap:0 12px;min-height:32px}
#rx-ov-more{padding:0;border:0;background:none;font:inherit;font-weight:600;font-size:14px;line-height:32px;color:${STRONG};cursor:pointer}#rx-ov-more:hover{text-decoration:underline}#rx-ov-more:focus-visible{outline:2px solid;outline-offset:2px;border-radius:4px}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !ctx.slot) return;
  ctx.style(CSS);
  const more = h("button", { id: "rx-ov-more", type: "button", "aria-expanded": "false" }, "Details");
  ctx.on(more, "click", (e) => { if (e.isTrusted) more.setAttribute("aria-expanded", String(more.getAttribute("aria-expanded") !== "true")); });
  ctx.slot.append(h("section", { id: "rx-ov", "aria-label": "Game overview" }, h("div", { class: "rx-ov-foot" }, more, h("span", { id: "rx-ov-pt" }))));
  const session = players(game.universeId);
  feedsOf(game.universeId).numbers.follow(ctx, MINUTE, (n) => session(n.stats.playing));
};

/** Notes the players of this visit, kept for this tab. Page scripts can write there too, so it is checked when read. */
function players(universeId: number): (now: number | null) => void {
  const key = `rx.ov.sp.${universeId}`;
  let series: readonly Sample[] = [];
  try { series = readSamples(JSON.parse(sessionStorage.getItem(key) ?? "[]")); } catch { /* not ours */ }
  return (now) => {
    if (now !== null) {
      series = pushSample(series, Date.now(), now);
      try { sessionStorage.setItem(key, JSON.stringify(series)); } catch { /* full or blocked: the line starts over after a reload */ }
    }
    sessions.set(universeId, series);
  };
}
