// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:154047-154075 (Mark all as read), 39866-39876
// "Mark all as read" next to the title of Roblox's chat (the closed bar and the open window have one header each). One press finds the unread
// chats and marks them, 20 at a time; pressing again stops it. Nothing is asked or sent before the press.
import { h, type Feature, type Start } from "../../../core";
import { read, viewer, write } from "../../../core/net";
import { button, mount } from "../../../ui";
import { done, mayHaveWorked } from "../net";
import { findUnread, listUrl, markAll, markedText, markUrl, metaUrl, readTotal } from "./model";

// Roblox's chat (2026-12-22): on Messages and Avatar its root has no #chat-container around it. Each header is a div.min-height-[48px] whose first child holds the title and the unread badge.
const TITLE = `:is(#chat-container,.react-chat-root) [class~="min-height-[48px]"]>:first-child>span.text-title-medium`, LABEL = "Mark all as read";
export const feature: Feature = { on: "chat.readAll", pages: "*", when: { near: TITLE } };

export const start: Start = (ctx) => {
  const buttons = new Set<ReturnType<typeof button>>();
  let run: AbortController | null = null, label = LABEL, back: (() => void) | null = null;
  const show = (text: string, title = "") => { label = text; for (const b of buttons) { b.set({ label: text }); b.el.title = title; } };
  const rest = (text: string) => { show(text); back?.(); back = ctx.after(4000, () => { if (!run) show(LABEL); }); };

  async function press(): Promise<void> {
    if (run) { run.abort(); show("Stopping…"); return; } // the request on its way is still waited for
    const me = viewer(); // the account whose chat is on screen: every request to change something names it
    if (!me) { rest("Log in first"); return; }
    const mine = run = new AbortController(), life = { signal: AbortSignal.any([ctx.signal, mine.signal]) }, STOP = "Press to stop";
    show("Looking…", STOP);
    try {
      const ask = (url: string) => read(life, url, { fresh: true, private: true, parse: (v) => v });
      const total = readTotal(await ask(metaUrl).catch(() => null)), found = total === 0 ? { ids: [], all: true } : await findUnread((cursor) => ask(listUrl(cursor)), total);
      const end = await markAll(found.ids, {
        send: (body) => done(write(life, markUrl, { as: me, body, parse: (v) => v })), // Stop also ends one that still waits to be sent; one that is on its way is waited for
        stop: () => life.signal.aborted, pause: (ms) => new Promise((ok) => void ctx.after(ms, () => ok(null))), mayHaveWorked,
        step: (n, all) => show(`Stop (${n} of ${all})`, STOP),
      });
      rest(markedText(end, found.all));
      if (end.done) { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); } // Roblox's chat counts again when the tab gets the focus
    } catch { if (!ctx.signal.aborted) rest(mine.signal.aborted ? "Stopped" : "Couldn't read your chats"); } finally { run = null; }
  }

  ctx.each(TITLE, (title) => {
    const host = h("div", { style: { flex: "none" } });
    for (const type of ["click", "keydown"] as const) host.addEventListener(type, (e) => e.stopPropagation()); // the header itself opens and closes the chat
    const root = mount(host, { signal: ctx.signal, css: ".rx{min-width:128px}" }), b = button({ label, kind: "quiet", size: "s", onPress: () => void press() });
    root.box.append(b.el); buttons.add(b);
    const out = ctx.place(host, { at: () => title.isConnected ? title.parentElement : null, where: "after" });
    return () => { buttons.delete(b); void out().then(root.destroy); };
  });
};
