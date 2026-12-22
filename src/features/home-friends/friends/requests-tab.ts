// The Requests tab once it is open: "Sent 3d ago" under Roblox's cards and the button beside the title.
import { h, type Ctx } from "../../../core";
import { dateTime } from "../../../core/format";
import { whoIs } from "../../../core/net";
import { button, enter, mount, pageCss } from "../../../ui";
import { iFilter } from "../../../ui/icons";
import { CARD, cardId, onRequests, putLast } from "./cards";
import { again, inbox, moreRequests } from "./inbox.shared";
import { requestSentText } from "./requests-model";

/** false: Roblox does not say who is signed in, so there is nothing to show yet. */
export async function showRequests(ctx: Ctx): Promise<boolean> {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return false;
  pageCss(".rx-rq-sent{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");

  // ── dates ──
  const cards = new Map<HTMLElement, { id: number; line: HTMLElement | null }>();
  let failed = false, busy = false;
  const draw = () => {
    const sent = new Map(inbox().all.map((r) => [r.id, r.sentAt])), on = onRequests();
    for (const [li, c] of cards) {
      const at = on ? sent.get(c.id) ?? 0 : 0, text = requestSentText(at, Date.now());
      if (!text) { c.line?.remove(); c.line = null; continue; }
      if (c.line) continue;
      c.line = h("div", { class: "rx-rq-sent", title: dateTime(at) }, text);
      putLast(li, c.line); void enter(c.line, { from: "fade" });
    }
  };
  /** The next page, only while a card on the page has no date yet. */
  const fill = async () => {
    if (busy || failed) return;
    busy = true;
    try {
      while (onRequests() && !ctx.signal.aborted && !inbox().complete && !inbox().full) {
        const known = new Set(inbox().all.map((r) => r.id));
        if (![...cards.values()].some((c) => !known.has(c.id))) break;
        await moreRequests(ctx);
        draw();
      }
    } catch { failed = true; } // Roblox's cards stay as they are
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
    const b = button({ label: "Filter", icon: iFilter, size: "s", onPress: () => {
      if (close) return;
      b.set({ busy: true });
      import("./requests-panel").then((m) => { if (!onRequests() || ctx.signal.aborted) return; const d = m.openRequests(ctx, me); close = () => d.close(); void d.closed.then(() => { close = null; }); }, () => { b.set({ label: "Could not open. Reload the page." }); }).finally(() => b.set({ busy: false }));
    } });
    root.box.append(b.el);
    away = ctx.place(host, { at: "#content h1", where: "last" });
    void enter(host, { from: "fade" });
  };
  ctx.url(() => { failed = false; again(); place(); soon(); });
  ctx.undo(() => close?.());
  place();
  return true;
}
