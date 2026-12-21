// The strip under the title: players now with this session's line, visits, favorites, likes, and a few facts. overviewmore.feature.ts does
// the rest (exact numbers, Details) when you point at it, so the UI kit does not load for a page nobody touches.
import { h, type Feature, type Start } from "../../core";
import { feedsOf, gameOf, MINUTE } from "./game.shared";
import { agoText } from "./logic/ago";
import { pushSample, readSamples, sparkPath, type GameStats, type Sample } from "./logic/stats";
import { Figure, figures, FIGURES, sessions, type FigureKey } from "./strip.shared";
import { GOOD, LINE, MUTED, STRONG } from "./words";

export const feature: Feature = {
  on: "games.overview", pages: ["game"], when: { appears: ".game-title-container" },
  slot: { at: ".game-title-container", where: "last", height: 164 }, // its full height: the numbers never push Play down
};

const CSS = `#rx-ov{max-width:300px;padding-top:12px;font-size:12px;line-height:16px;color:${MUTED}}
#rx-ov .rx-ov-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr}
#rx-ov .rx-ov-c{min-width:0;padding-left:12px;border-left:1px solid ${LINE}}#rx-ov .rx-ov-c:first-child{padding-left:0;border:0}
#rx-ov .rx-ov-pl{display:flex;align-items:center;gap:8px}#rx-ov b{display:block;height:24px;font-weight:700;font-size:18px;line-height:24px;color:${STRONG};font-variant-numeric:tabular-nums;white-space:nowrap}
#rx-ov svg{flex:none;width:40px;height:16px;overflow:visible;fill:none;stroke:${GOOD};stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
#rx-ov .rx-ov-like{display:flex;align-items:center;gap:8px;height:20px;margin-top:8px;font-variant-numeric:tabular-nums}
#rx-ov .rx-ov-bar{flex:1;height:4px;border-radius:4px;overflow:hidden;background:${LINE}}#rx-ov .rx-ov-bar>i{display:block;height:100%;border-radius:inherit;background:${GOOD}}
#rx-ov .rx-ov-meta{min-height:32px;margin-top:4px;overflow-wrap:anywhere}
#rx-ov .rx-ov-foot{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;min-height:32px;margin-top:4px}
#rx-ov-more{padding:0;border:0;background:none;font:inherit;font-weight:600;font-size:14px;line-height:32px;color:${STRONG};cursor:pointer}#rx-ov-more:hover{text-decoration:underline}#rx-ov-more:focus-visible{outline:2px solid;outline-offset:2px;border-radius:4px}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !ctx.slot) return;
  ctx.style(CSS);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 40 16"); svg.setAttribute("aria-hidden", "true"); svg.append(line);
  const cell = (key: FigureKey, extra?: Node) => {
    const value = h("b", null, "–");
    figures.set(key, new Figure(value));
    return h("div", { class: "rx-ov-c", "data-rx-fig": key }, extra ? h("div", { class: "rx-ov-pl" }, value, extra) : value, h("span", null, FIGURES[key]));
  };
  const fill = h("i", { style: { width: "0%" } }), bar = h("div", { class: "rx-ov-bar", role: "img", "aria-label": "Likes" }, fill), share = h("span"), like = h("div", { class: "rx-ov-like", hidden: true }, bar, share);
  const meta = h("div", { class: "rx-ov-meta" }), more = h("button", { id: "rx-ov-more", type: "button", "aria-expanded": "false" }, "Details");
  ctx.on(more, "click", (e) => { if (e.isTrusted) more.setAttribute("aria-expanded", String(more.getAttribute("aria-expanded") !== "true")); });
  ctx.slot.append(h("section", { id: "rx-ov", "aria-label": "Game overview" },
    h("div", { class: "rx-ov-grid" }, cell("playing", svg), cell("visits"), cell("favorites")), like, meta, h("div", { class: "rx-ov-foot" }, more, h("span", { id: "rx-ov-pt" }))));

  const { numbers, votes } = feedsOf(game.universeId), session = players(game.universeId);
  let stats: GameStats | null = null;
  const facts = () => {
    if (!stats) return;
    const g = stats, text = [g.maxPlayers ? `${g.maxPlayers} per server` : "", g.genre,
      g.created ? `Created ${new Date(g.created).toLocaleDateString(undefined, { year: "numeric", month: "short" })}` : "", g.updated ? `Updated ${agoText(g.updated, Date.now())}` : ""].filter(Boolean).join(" · ");
    if (meta.textContent !== text) meta.textContent = text;
  };
  numbers.follow(ctx, MINUTE, (n) => {
    stats = n.stats; facts();
    for (const key of Object.keys(FIGURES) as FigureKey[]) figures.get(key)!.show(stats[key]);
    line.setAttribute("d", sparkPath(session(stats.playing), 40, 16));
  });
  votes.follow(ctx, 5 * MINUTE, ({ likes }) => {
    like.hidden = !likes;
    if (!likes) return;
    fill.style.width = `${likes.pct}%`; share.textContent = `${likes.pct.toFixed(1)}% liked`;
  });
  ctx.every(30_000, facts);
};

/** The players of this visit, kept for this tab. Page scripts can write there too, so it is checked when read. */
function players(universeId: number): (now: number | null) => readonly Sample[] {
  const key = `rx.ov.sp.${universeId}`;
  let series: readonly Sample[] = [];
  try { series = readSamples(JSON.parse(sessionStorage.getItem(key) ?? "[]")); } catch { /* not ours */ }
  return (now) => {
    if (now !== null) {
      series = pushSample(series, Date.now(), now);
      try { sessionStorage.setItem(key, JSON.stringify(series)); } catch { /* full or blocked: the line starts over after a reload */ }
    }
    sessions.set(universeId, series);
    return series;
  };
}
