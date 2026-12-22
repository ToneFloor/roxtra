// What is behind Details: exact dates, how the players changed while you are here, ids to copy, Creator Hub for managers.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { button, mount } from "../../ui";
import { collapse } from "../../ui/flow.shared";
import { iCheck } from "../../ui/icons";
import { feedsOf, gameOf, managed, MINUTE, type Game } from "./game.shared";
import { exactText } from "./logic/ago";
import { creatorHub } from "./logic/manage";
import { sessionDelta, sparkPath } from "./logic/stats";
import { sessions } from "./strip.shared";
import { whole } from "./words";

export const feature: Feature = { on: "games.overview", pages: ["game"], when: { hover: "#rx-ov-more" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  let host: HTMLElement | null = null;
  ctx.each<HTMLElement>("#rx-ov-more", (b) => {
    const open = b.getAttribute("aria-expanded") === "true";
    if (open && !host) { host = more(ctx, game); ctx.place(host, { at: "#rx-ov", where: "last" }); }
    if (host) void collapse(host, open);
  }, { attrs: ["aria-expanded"] });
};

const CSS = `dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:0;padding:8px 0;font-size:12px;line-height:16px}dt{color:var(--rx-text-muted)}dd{margin:0;color:var(--rx-text-strong)}.acts{display:flex;flex-wrap:wrap;gap:4px;margin:0 -12px;padding-bottom:8px}
svg.line{width:40px;height:16px;margin-left:8px;vertical-align:top;overflow:visible;fill:none;stroke:var(--rx-pos);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}`;
function more(ctx: Ctx, game: Game): HTMLElement {
  const host = h("div", { hidden: true }), list = h("dl"), acts = h("div", { class: "acts" }, copy(ctx, "Copy place ID", game.placeId), copy(ctx, "Copy universe ID", game.universeId));
  const fact = (name: string, ...value: (string | Node)[]) => [h("dt", null, name), h("dd", { class: "num" }, ...value)];
  mount(host, { signal: ctx.signal, css: CSS }).box.append(list, acts);
  const draw = () => {
    const g = numbers.value?.stats, series = sessions.get(game.universeId) ?? [], change = sessionDelta(series);
    list.replaceChildren(...fact("Created", g?.created ? exactText(g.created) : "Unknown"), ...fact("Updated", g?.updated ? exactText(g.updated) : "Unknown"),
      ...change === null ? [] : fact(`Since ${new Date(series[0]![0]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, `${change > 0 ? "+" : ""}${whole(change)} players`, spark(sparkPath(series, 40, 16))),
      ...fact("Place ID", String(game.placeId)), ...fact("Universe ID", String(game.universeId)));
  };
  const { numbers } = feedsOf(game.universeId);
  draw(); numbers.follow(ctx, MINUTE, draw);
  void ctx.again(async () => { // asked only when someone looks
    if (!await managed(ctx, game.universeId)) return;
    const hub = creatorHub(game.universeId);
    acts.append(button({ label: "Creator Hub", kind: "quiet", size: "s", href: hub.overview }).el, button({ label: "Analytics", kind: "quiet", size: "s", href: hub.analytics }).el);
  });
  return host;
}
function spark(d: string): SVGElement {
  const [svg, line] = ["svg", "path"].map((n) => document.createElementNS("http://www.w3.org/2000/svg", n)) as [SVGElement, SVGElement];
  svg.setAttribute("viewBox", "0 0 40 16"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("line"); line.setAttribute("d", d); svg.append(line);
  return svg;
}
function copy(ctx: Ctx, label: string, id: number): HTMLElement {
  let back = () => {};
  const b = button({ label, kind: "quiet", size: "s", onPress: () => {
    const say = (text: string, icon: string | null) => { back(); b.set({ label: text, icon }); back = ctx.after(1500, () => b.set({ label, icon: null })); };
    void navigator.clipboard.writeText(String(id)).then(() => say("Copied", iCheck), () => say("Couldn't copy", null));
  } });
  return b.el;
}
