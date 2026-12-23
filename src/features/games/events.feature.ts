// "Past events", a quiet button in the header of Roblox's own Events block, or at the end of About when there is none. Upcoming events are Roblox's to show.
// A game without past events gets nothing.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { button, mount } from "../../ui";
import { ABOUT_WAIT, gameOf } from "./game.shared";
import { parseEvents, past } from "./logic/events";
import { page } from "./logic/read";

const HEAD = "#about .virtual-event-game-details-container > .container-header"; // seen on the signed-in page, 2026-12-22
export const feature: Feature = { on: "games.events", pages: ["game"], when: { near: `${HEAD}, [data-rx-slot="games/events"]` }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 56 } };
/** Roblox's page shows this one itself. */
const listed = (id: string) => !!document.querySelector(`#about :is(a[href$="/events/${id}"],a[href*="/events/${id}/"],a[href*="/events/${id}?"])`);

export const start: Start = async (ctx) => {
  ctx.style(ABOUT_WAIT);
  const game = await gameOf(ctx);
  if (!game) return;
  const now = Date.now(), url = `https://apis.roblox.com/virtual-events/v2/universes/${game.universeId}/experience-events?endsBefore=${encodeURIComponent(new Date(now).toISOString())}&visibility=public&limit=40`;
  const { all, more } = await read(ctx, url, { private: true, retry: false, parse: (r) => ({ all: past(parseEvents(r), now), more: page(r).next !== null }) }), events = () => all.filter((e) => !listed(e.id));
  if (!events().length) return;
  const host = h("div", { id: "rx-pastevents" }), head = () => document.querySelector<HTMLElement>(HEAD);
  mount(host, { signal: ctx.signal, css: ":host{display:block;float:right;margin:0}:host([data-end]){float:none;margin:12px -12px}" }).box.append(
    button({ label: "Past events", kind: "quiet", size: "s", onPress: () => import("./eventlist.shared").then((m) => m.showEvents(ctx, events(), more)) }).el);
  host.toggleAttribute("data-end", !head());
  ctx.place(host, { at: () => head() ?? ctx.slot, where: "last" });
  // Roblox drew its block after us, or again
  ctx.each<HTMLElement>(HEAD, (to) => { if (to.contains(host)) return; host.removeAttribute("data-end"); to.append(host); if (ctx.slot) ctx.slot.hidden = true; });
};
