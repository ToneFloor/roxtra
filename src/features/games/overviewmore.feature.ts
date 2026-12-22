// Exact numbers on the overview strip, numbers that roll, and what is behind Details: dates, ids to copy, Creator Hub for managers.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { button, mount } from "../../ui";
import { tooltip } from "../../ui/float.shared";
import { collapse, ROLL, rollingNumber } from "../../ui/flow.shared";
import { iCheck } from "../../ui/icons";
import { feedsOf, gameOf, managed, type Game } from "./game.shared";
import { exactText } from "./logic/ago";
import { creatorHub } from "./logic/manage";
import { compact, sessionDelta } from "./logic/stats";
import { figures, FIGURES, sessions } from "./strip.shared";
import { plural, whole } from "./words";

export const feature: Feature = { on: "games.overview", pages: ["game"], when: { hover: "#rx-ov" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const { numbers, votes } = feedsOf(game.universeId);
  ctx.style(`${ROLL}#rx-ov .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`); // the strip stands in Roblox's page
  for (const [key, f] of figures) {
    if (f.value !== null) {
      const roll = rollingNumber(f.value, compact);
      f.el.replaceChildren(roll.el);
      f.paint = (value) => roll.set({ value });
    }
    if (!f.el.closest("[data-rx-fig]")) continue;
    tooltip(f.el.closest<HTMLElement>("[data-rx-fig]")!, () => {
      if (f.value === null) return "";
      const text = `${whole(f.value)} ${FIGURES[key].toLowerCase()}`, series = key === "playing" ? sessions.get(game.universeId) ?? [] : [], change = sessionDelta(series);
      return change === null ? text : `${text}, ${change >= 0 ? "+" : ""}${whole(change)} since ${new Date(series[0]![0]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    });
  }
  const like = document.querySelector<HTMLElement>("#rx-ov .rx-ov-like");
  if (like) tooltip(like, () => { const l = votes.value?.likes; return l ? `${plural(l.up, "like")} · ${plural(l.down, "dislike")}` : ""; });

  let host: HTMLElement | null = null;
  ctx.each<HTMLElement>("#rx-ov-more", (b) => {
    const open = b.getAttribute("aria-expanded") === "true";
    if (open && !host) { host = more(ctx, game, numbers.value?.stats ?? null); ctx.place(host, { at: "#rx-ov", where: "last" }); }
    if (host) void collapse(host, open);
  }, { attrs: ["aria-expanded"] });
};

const CSS = `dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:0;padding:8px 0;font-size:12px;line-height:16px}dt{color:var(--rx-text-muted)}dd{margin:0;color:var(--rx-text-strong)}.acts{display:flex;flex-wrap:wrap;gap:4px;margin:0 -12px;padding-bottom:8px}`;
function more(ctx: Ctx, game: Game, g: { created: number | null; updated: number | null } | null): HTMLElement {
  const host = h("div", { hidden: true }), acts = h("div", { class: "acts" }, copy(ctx, "Copy place ID", game.placeId), copy(ctx, "Copy universe ID", game.universeId));
  const fact = (name: string, value: string) => [h("dt", null, name), h("dd", { class: "num" }, value)];
  mount(host, { signal: ctx.signal, css: CSS }).box.append(h("dl", null, fact("Created", g?.created ? exactText(g.created) : "Unknown"), fact("Updated", g?.updated ? exactText(g.updated) : "Unknown"), fact("Place ID", String(game.placeId)), fact("Universe ID", String(game.universeId))), acts);
  void managed(ctx, game.universeId).then((yes) => { // asked only when someone looks
    if (!yes) return;
    const hub = creatorHub(game.universeId);
    acts.append(button({ label: "Creator Hub", kind: "quiet", size: "s", href: hub.overview }).el, button({ label: "Analytics", kind: "quiet", size: "s", href: hub.analytics }).el);
  });
  return host;
}
function copy(ctx: Ctx, label: string, id: number): HTMLElement {
  let back = () => {};
  const b = button({ label, kind: "quiet", size: "s", onPress: () => {
    const say = (text: string, icon: string | null) => { back(); b.set({ label: text, icon }); back = ctx.after(1500, () => b.set({ label, icon: null })); };
    void navigator.clipboard.writeText(String(id)).then(() => say("Copied", iCheck), () => say("Couldn't copy", null));
  } });
  return b.el;
}
