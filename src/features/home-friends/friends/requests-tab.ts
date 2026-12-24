// The Requests tab once it is open: "Sent 3d ago" under Roblox's cards and the button beside the title.
import { h, type Ctx } from "../../../core";
import { dateTime } from "../../../core/format";
import { button, enter, mount, pageCss } from "../../../ui";
import { iPeople } from "../../../ui/icons";
import { CARD, cardId, onRequests, putUnderAt } from "./cards";
import { again, inbox, moreRequests, recheck } from "./inbox.shared";
import { requestSentText } from "./requests-model";

/** `others`: who was on the page when the address changed to this tab. Those are still the friends' cards, which have no date to wait for. */
export function showRequests(ctx: Ctx, me: number, others: ReadonlySet<number>): void {
  pageCss(".rx-rq-sent{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");

  // ── dates ──
  const cards = new Map<HTMLElement, { id: number; line: HTMLElement | null }>(), sent = new Map<number, number>(), looked = new Set<number>(); // a date stays right, whatever happens to the list. looked: not on the first page
  let visit = 0, busy = -1; // busy: the visit that is asking. Every visit asks for itself, an older one that slept after a lost answer ends when it wakes up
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
  /** The first page at every visit. For a card without a date that page again, as a request that came since stands there, and only then the next ones. */
  const fill = async () => {
    const now = visit;
    if (busy === now) return;
    busy = now;
    await ctx.again(async () => {
      while (now === visit && onRequests() && !ctx.signal.aborted) {
        const { all, complete, full } = inbox(), blank = [...cards.values()].map((c) => c.id).filter((i) => !others.has(i) && !sent.has(i)), came = blank.filter((i) => !looked.has(i));
        if (all.length && !blank.length) break;
        if (all.length && came.length) await recheck(ctx, [all[0]!.id]);
        else {
          if (complete && came.length) again(); // nobody was waiting then
          else if (complete || full) break;
          await moreRequests(ctx);
        }
        for (const i of came) looked.add(i);
        draw();
      }
    });
    if (busy === now) busy = -1;
    draw();
  };
  let due = false;
  const soon = () => { if (due) return; due = true; queueMicrotask(() => { due = false; if (!ctx.signal.aborted) { place(); draw(); void fill(); } }); }; // other cards can mean another tab
  ctx.each(CARD, (li) => {
    const c = { id: cardId(li), line: null as HTMLElement | null };
    if (!c.id) return;
    cards.set(li, c); soon();
    return () => { c.line?.remove(); if (cards.get(li) === c) cards.delete(li); panel?.look([c.id]); }; // answered, or Roblox turned its page
  }, { attrs: ["id"] });
  // Roblox wrote a card's words anew and threw our line out
  ctx.each(`${CARD} :is(.avatar-name,.avatar-card-label)`, (el) => { const li = el.closest<HTMLElement>(CARD), c = li && cards.get(li); if (c?.line && !c.line.isConnected) draw(); });

  // ── the panel's button, only on this tab ──
  let away: (() => Promise<void>) | null = null, panel: import("./requests-panel").Panel | null = null;
  const place = () => {
    const on = onRequests();
    if (on === !!away) return;
    if (!on) { void away?.(); away = null; panel?.close(); panel = null; return; }
    const host = h("span", { id: "rx-friends", style: "display:inline-block;vertical-align:middle;margin-left:16px" }), root = mount(host, { signal: ctx.signal });
    const b = button({ label: "All requests", icon: iPeople, size: "s", pressed: false, onPress: () => {
      if (panel) return panel.close(); // a second press closes it
      b.set({ busy: true });
      return import("./requests-panel").then((m) => { if (!onRequests() || ctx.signal.aborted) return; panel = m.openRequests(ctx, me); b.set({ pressed: true }); void panel.closed.then(() => { panel = null; b.set({ pressed: false }); }); }).finally(() => b.set({ busy: false }));
    } });
    root.box.append(b.el);
    const out = ctx.place(host, { at: "#content h1", where: "last" });
    away = () => out().then(root.destroy);
    void enter(host, { from: "fade" });
  };
  again(); // the list may be from an earlier visit
  let was = onRequests();
  ctx.url(() => { const on = onRequests(); if (on && !was) { again(); visit++; others = new Set([...cards.values()].map((c) => c.id)); } was = on; place(); soon(); }); // still here: an open window keeps its list
  ctx.undo(() => panel?.close());
  place();
}
