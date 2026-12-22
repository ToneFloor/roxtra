// The events of a game, upcoming and past, with how many are going. For the tab and for the end of About.
// Derived from RoValra (GPL-3.0) src/content/features/games/about/events.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../core";
import { dateTime } from "../../core/format";
import { thumb } from "../../core/lookups";
import { read, viewer } from "../../core/net";
import { button, mount } from "../../ui";
import { badge, card, emptyState, rollingNumber, segments, skeleton, swap } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { join } from "../servers/public";
import { isLive, parseEvents, parseGoing, past, upcoming, type GameEvent } from "./logic/events";
import { parseUniverse } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { PIC, pic } from "./pic";
import { date, whole } from "./words";

export const EVENTS = "https://apis.roblox.com/virtual-events";
const MOST = 40, ROW = 304;
const CSS = `:host{display:block;padding:12px 0}.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-bottom:16px}
.k-cd{height:100%;padding:0;overflow:hidden}${PIC}.pic{width:100%;height:148px;aspect-ratio:auto;border-radius:0}.in{display:flex;flex-direction:column;height:156px;padding:12px}
.in :is(b,p){overflow:hidden;text-overflow:ellipsis}.in b{white-space:nowrap}.in .when{display:flex;align-items:center;gap:8px;min-height:20px;white-space:nowrap}.in p{display:-webkit-box;margin:4px 0 0!important;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.foot{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px;margin-top:auto}`;

type Lists = Record<"soon" | "past", GameEvent[] | null>; // null: Roblox didn't answer
/** false: there is nothing to show, and `always` is off. */
export async function showEvents(ctx: Ctx, host: HTMLElement, always: boolean): Promise<boolean> {
  const place = placeIdFromPath(ctx.page.path), box = mount(host, { signal: ctx.signal, css: CSS }).box;
  if (!place) return false;
  const load = async (): Promise<boolean> => {
    void swap(box, skeleton("box", { height: ROW }));
    let { soon, past } = await ask(ctx, place);
    if (!always) soon = soon && soon.filter((e) => !listed(e.id)); // About: Roblox has a block of its own there
    if (ctx.signal.aborted || !always && !soon?.length && !past?.length) return false;
    void swap(box, !soon && !past ? emptyState({ title: "Couldn't load events", text: "Roblox didn't answer.", action: button({ label: "Retry", onPress: () => void load() }).el })
      : soon?.length === 0 && past?.length === 0 ? emptyState({ title: "This experience has no events" }) : view(ctx, place, { soon, past }));
    return true;
  };
  return load();
}

/** Roblox's page links this event itself. What we draw is in a shadow root, so it is never found here. */
const listed = (id: string) => !!document.querySelector(`#about :is(a[href$="/events/${id}"],a[href*="/events/${id}/"],a[href*="/events/${id}?"])`);

async function ask(ctx: Ctx, place: number): Promise<Lists> {
  const now = Date.now(), iso = encodeURIComponent(new Date(now).toISOString()), get = (url: string) => read(ctx, url, { private: true, retry: false, parse: parseEvents }).catch(() => null);
  // the experience behind the address, not the one the page names: an event can be answered from here
  const u = await read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { retry: false, parse: parseUniverse }).catch(() => null);
  if (!u) return { soon: null, past: null };
  const [active, old] = await Promise.all([get(`${EVENTS}/v1/universes/${u}/virtual-events?fromUtc=${iso}`), get(`${EVENTS}/v2/universes/${u}/experience-events?endsBefore=${iso}&visibility=public&limit=${MOST}`)]);
  return { soon: active && upcoming(active, now), past: old && past(old, active ?? [], now) };
}

function view(ctx: Ctx, place: number, lists: Lists): HTMLElement {
  let now: keyof Lists = lists.soon?.length || !lists.past?.length ? "soon" : "past";
  const none = h("div"), grid = list<GameEvent>({ label: "Events", items: [], key: (e) => e.id, row: (e) => tile(ctx, e, place, now === "past"), rowHeight: ROW, gap: 12, minWidth: 260, signal: ctx.signal });
  const draw = () => {
    const show = lists[now], what = now === "past" ? "past" : "upcoming";
    grid.items(show ?? []);
    void swap(none, show?.length ? null : show ? emptyState({ title: `No ${what} events` }) : emptyState({ title: `Couldn't load ${what} events`, text: "Reload the page to try again." }));
  };
  ctx.watch(["games.eventNotify"], () => grid.refresh());
  draw();
  return h("div", null, h("div", { class: "top" }, h("h2", null, "Events"),
    segments({ label: "Events", value: now, choices: [{ value: "soon", label: "Upcoming" }, { value: "past", label: "Past" }], onChange: (v) => { now = v; draw(); } }).el), grid.el, none);
}

function tile(ctx: Ctx, e: GameEvent, place: number, over: boolean): HTMLElement {
  const live = !over && isLive(e, Date.now()), at = over ? e.end : e.start, going = h("small", { class: "muted num" }), foot = h("div", { class: "foot" }, going);
  let count: { n: number; set(n: number): void } | null = null;
  void read(ctx, `${EVENTS}/v1/virtual-events/${e.id}/rsvps/counters`, { retry: false, parse: parseGoing }).then((n) => {
    if (n === null) return;
    const roll = rollingNumber(n, (v) => `${whole(v)} ${over ? "went" : "going"}`);
    count = { n, set(to) { this.n = to; roll.set({ value: to }); } };
    going.append(roll.el);
  }, () => {});
  if (live) foot.append(button({ label: "Join", size: "s", onPress: (press) => void join({ kind: "public", placeId: e.placeId ?? place }, { press, notice: { kind: "auto", title: e.title } }) }).el);
  else if (!over && viewer() !== null && ctx.get("games.eventNotify")) void import("./notify").then((m) => foot.append(m.notifyButton(ctx, e, (by) => count?.set(Math.max(0, count.n + by)))));
  const when = at === null ? "" : over ? `Ended ${date(at)}` : dateTime(at);
  return card({ label: e.title, href: `https://www.roblox.com/events/${e.id}`, body: [pic(e.picture ? thumb(ctx, "assets", e.picture, "768x432") : null),
    h("div", { class: "in" }, h("b", { title: e.title }, e.title), h("small", { class: "when muted" }, live ? badge("Live now", { tone: "good", dot: true }) : when, e.category && (live || when) ? `${live ? "" : "· "}${e.category}` : e.category), e.text ? h("p", { class: "small" }, e.text) : null, foot)] });
}
