// The window with a game's past events and how many went.
// Derived from RoValra (GPL-3.0) src/content/features/games/about/events.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { card } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { parseGoing, type GameEvent } from "./logic/events";
import { PIC, pic } from "./pic";
import { date } from "../../core/format";
import { whole } from "./words";

const CSS = `.k-cd{height:100%;padding:0;overflow:hidden}${PIC}.pic{width:100%;height:148px;aspect-ratio:auto;border-radius:0}.in{display:flex;flex-direction:column;height:132px;padding:12px}
.in :is(b,p,.when){overflow:hidden;text-overflow:ellipsis}.in :is(b,.when){white-space:nowrap}.in p{display:-webkit-box;margin:4px 0 0!important;-webkit-line-clamp:2;-webkit-box-orient:vertical}.went{min-height:16px;margin-top:auto}`;

export function showEvents(ctx: Ctx, events: readonly GameEvent[]): void {
  const stop = new AbortController(), box = h("div"), d = openDialog({ title: "Past events", body: box, css: CSS, onClose: () => stop.abort() });
  box.append(list<GameEvent>({ label: "Past events", items: events, key: (e) => e.id, row: (e) => tile(ctx, e), rowHeight: 280, gap: 12, minWidth: 240, scroller: d.body, signal: stop.signal }).el);
  ctx.undo(d.close);
}

function tile(ctx: Ctx, e: GameEvent): HTMLElement {
  const went = h("small", { class: "went muted num" });
  void read(ctx, `https://apis.roblox.com/virtual-events/v1/virtual-events/${e.id}/rsvps/counters`, { retry: false, parse: parseGoing }).then((n) => { if (n !== null) went.textContent = `${whole(n)} went`; }, () => {});
  return card({ label: e.title, href: `https://www.roblox.com/events/${e.id}`, body: [pic(e.picture ? thumb(ctx, "assets", e.picture, "768x432") : null),
    h("div", { class: "in" }, h("b", { title: e.title }, e.title), h("small", { class: "when muted" }, [e.end === null ? "" : `Ended ${date(e.end)}`, e.category].filter(Boolean).join(" · ")), e.text ? h("p", { class: "small" }, e.text) : null, went)] });
}
