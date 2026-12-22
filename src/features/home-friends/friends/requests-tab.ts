// The Requests tab once it is open: "Sent 3d ago" under Roblox's cards and the button beside the title.
import { h, type Ctx } from "../../../core";
import { dateTime } from "../../../core/format";
import { button, enter, mount, pageCss } from "../../../ui";
import { iFilter } from "../../../ui/icons";
import { CARD, cardId, onRequests, putUnderAt } from "./cards";
import { again, inbox, moreRequests } from "./inbox.shared";
import { requestSentText } from "./requests-model";

export function showRequests(ctx: Ctx, me: number): void {
  pageCss(".rx-rq-sent{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");

  // ── dates ──
  const cards = new Map<HTMLElement, { id: number; line: HTMLElement | null }>(), sent = new Map<number, number>(); // a date stays right, whatever happens to the list
  let busy = false;
  const draw = () => {
    for (const r of inbox().all) sent.set(r.id, r.sentAt);
    const on = onRequests();
    for (const [li, c] of cards) {
      const at = on ? sent.get(c.id) ?? 0 : 0, text = requestSentText(at, Date.now());
      if (!text) { c.line?.remove(); c.line = null; continue; }
      if (c.line?.isConnected) { if (c.line.textContent !== text) { c.line.textContent = text; c.line.title = dateTime(at); } continue; } // asked again since
      c.line = h("div", { class: "rx-rq-sent", title: dateTime(at) }, text);
      putUnderAt(li, c.line); void enter(c.line, { from: "fade" });
    }
  };
  /** The first page at every visit, the next one only while a card on the page has no date yet. */
  const fill = async () => {
    if (busy) return;
    busy = true;
    try {
      while (onRequests() && !ctx.signal.aborted && !inbox().complete && !inbox().full) {
        if (inbox().all.length && [...cards.values()].every((c) => sent.has(c.id))) break;
        await moreRequests(ctx);
        draw();
      }
    } catch { ctx.after(20_000, soon); } // Roblox's cards stay as they are until then
    busy = false; draw();
  };
  let due = false;
  const soon = () => { if (due) return; due = true; queueMicrotask(() => { due = false; if (!ctx.signal.aborted) { place(); draw(); void fill(); } }); }; // other cards can mean another tab
  ctx.each(CARD, (li) => {
    const c = { id: cardId(li), line: null as HTMLElement | null };
    if (!c.id) return;
    cards.set(li, c); soon();
    return () => { c.line?.remove(); if (cards.get(li) === c) cards.delete(li); };
  }, { attrs: ["id"] });

  // ── the panel's button, only on this tab ──
  let away: (() => Promise<void>) | null = null, close: (() => void) | null = null;
  const place = () => {
    const on = onRequests();
    if (on === !!away) return;
    if (!on) { void away?.(); away = null; close?.(); close = null; return; }
    const host = h("span", { id: "rx-friends", style: "display:inline-block;vertical-align:middle;margin-left:16px" }), root = mount(host, { signal: ctx.signal });
    const b = button({ label: "All requests", icon: iFilter, size: "s", pressed: false, onPress: () => {
      if (close) return close(); // a second press closes it
      b.set({ busy: true });
      import("./requests-panel").then((m) => { if (!onRequests() || ctx.signal.aborted) return; const d = m.openRequests(ctx, me); close = d.close; b.set({ label: "All requests", pressed: true }); void d.closed.then(() => { close = null; b.set({ pressed: false }); }); }).catch(() => { b.set({ label: "Couldn't open. Try again." }); }).finally(() => b.set({ busy: false }));
    } });
    root.box.append(b.el);
    away = ctx.place(host, { at: "#content h1", where: "last" });
    void enter(host, { from: "fade" });
  };
  again(); // the list may be from an earlier visit
  let was = onRequests();
  ctx.url(() => { const on = onRequests(); if (on && !was) again(); was = on; place(); soon(); }); // still here: an open window keeps its list
  ctx.undo(() => close?.());
  place();
}
