// The window with a game's past events. Pictures and numbers are asked for the cards on screen only.
import { h, type Ctx } from "../../core";
import { date, number } from "../../core/format";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { card } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { late } from "./late";
import { parseGoing, type GameEvent } from "./logic/events";
import { PIC, pic } from "./pic";

const ROW = 288; // picture 144, then 20 + 18 + 36 + 18 of text with its gaps and padding
const CSS = `${PIC}.k-cd{height:100%;padding:0;overflow:hidden}.in{display:flex;flex-direction:column;gap:4px;height:100%;padding-bottom:12px}.in>.pic{width:100%;height:144px;margin-bottom:4px;aspect-ratio:auto;border-radius:0}.in>:not(.pic){margin:0 12px!important;overflow:hidden}
.in>:is(b,small){flex:none;text-overflow:ellipsis;white-space:nowrap}.in>p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-size:13px;line-height:18px}.in>.went{margin-top:auto!important;min-height:18px}`;

/** `more`: Roblox has older ones too. */
export function showEvents(ctx: Ctx, events: readonly GameEvent[], more: boolean): void {
  const stop = new AbortController(), life = { name: ctx.name, signal: AbortSignal.any([ctx.signal, stop.signal]) };
  const tile = (e: GameEvent): HTMLElement => {
    const went = h("small", { class: "went muted" });
    void late(life, went, () => read(life, `https://apis.roblox.com/virtual-events/v1/virtual-events/${e.id}/rsvps/counters`, { maxAge: 300_000, retry: false, parse: parseGoing })).then((n) => { if (n !== null) went.textContent = `${number(n)} went`; });
    return card({ label: e.title, href: `https://www.roblox.com/events/${e.id}`, body: h("div", { class: "in", title: e.title }, pic(e.picture ? late(life, went, () => thumb(life, "assets", e.picture!, "768x432")) : null), h("b", null, e.title),
      h("small", { class: "muted" }, [e.end === null ? "" : `Ended ${date(e.end)}`, e.category].filter(Boolean).join(" · ")), e.text ? h("p", null, e.text) : null, went) });
  };
  const box = h("div"), d = openDialog({ title: "Past events", body: box, size: "l", css: CSS, signal: ctx.signal, onClose: () => stop.abort() });
  box.append(list({ label: "Past events", items: events, key: (e) => e.id, row: tile, rowHeight: ROW, gap: 12, minWidth: 240, scroller: d.body, signal: life.signal }).el, more ? h("p", { class: "muted", style: { marginTop: "12px" } }, `Only the ${number(events.length)} newest are shown.`) : "");
}
