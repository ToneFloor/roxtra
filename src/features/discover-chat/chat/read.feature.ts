// "Mark all as read" in the header of Roblox's own chat. One press marks every unread chat of the account, a second one stops it.
import { h, type Feature, type Start } from "../../../core";
import { read, sleep, viewer, write } from "../../../core/net";
import { button, mount } from "../../../ui";
import { done, mayHaveWorked } from "../net";
import { findUnread, listUrl, markAll, markedText, markUrl, metaUrl, readTotal, type Marked, type MarkBody, type Unread } from "./model";

const TITLE = `:is(#chat-container,.react-chat-root) [class~="min-height-[48px]"]>:first-child>span.text-title-medium`;
export const feature: Feature = { on: "chat.readAll", pages: "*", when: { near: TITLE } };

const IDLE = { label: "Mark all as read", title: "" }, STAYS = 6000;
// 128 px is about the idle label: shorter words don't make the header jump. Longer ones are cut before they push Roblox's buttons out.
const CSS = ".k-btn.k-btn{display:flex;min-width:128px;max-width:100%}";
const OURS = ["click", "dblclick", "keydown", "keyup", "keypress", "pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"];

/** What the few words on the button leave out. */
function hint({ done: n, end, error }: Marked, all: boolean): string {
  const why = end !== "stopped" && error instanceof Error ? `${error.message.replace(/\.$/, "")}. ` : "";
  if (end === "unknown") return `${why}The last chats may be marked or not: look at the rest yourself.`;
  if (end === "refused") return `${why}${n ? "The other chats were not marked." : "Nothing was marked."}`;
  if (end === "stopped") return `You stopped it. ${n ? "The other chats were not marked." : "Nothing was marked."}`;
  return all ? "" : "Only your newest chats were checked. Older ones may still be unread.";
}

export const start: Start = (ctx) => {
  const buttons = new Set<ReturnType<typeof button>>();
  let now = IDLE, run: AbortController | null = null, forget = () => {};
  const draw = (b: ReturnType<typeof button>) => { b.set({ label: now.label }); b.el.title = now.title; };
  const say = (label: string, title: string) => { now = { label, title }; buttons.forEach(draw); };
  const result = (label: string, title: string) => { say(label, title); forget = ctx.after(STAYS, () => say(IDLE.label, IDLE.title)); };

  // switched off: the core waits for the button to fade before it ends ctx.signal, and no batch may go out meanwhile
  const off = () => ctx.signal.aborted || !ctx.get("chat.readAll");
  ctx.watch(["chat.readAll"], () => { if (off()) run?.abort(); });

  const look = async (life: { signal: AbortSignal }): Promise<Unread> => {
    const ask = (url: string, retry: boolean) => read(life, url, { parse: (v): unknown => v, fresh: true, private: true, retry });
    const total = await ask(metaUrl, false).then(readTotal, () => null); // only a shortcut: it goes on without
    if (total === 0) return { ids: [], all: true };
    return findUnread((cursor) => ask(listUrl(cursor), true), total);
  };

  const go = async (as: number, mine: AbortController) => {
    const life = { signal: AbortSignal.any([ctx.signal, mine.signal]) }, stop = () => life.signal.aborted;
    const send = (body: MarkBody) => done(write(life, markUrl, { as, body }));
    say("Looking for unread…", "Press to stop");
    try {
      const { ids, all } = await look(life);
      const r = await markAll(ids, {
        send, stop, mayHaveWorked,
        pause: (ms) => sleep(life, ms).catch(() => {}), // cut short by a stop: markAll asks right after
        step: (n, of) => { if (!stop()) say(`Stop (${n} of ${of})`, "Marking your chats as read. Press to stop."); },
      });
      // Roblox's chat counts its badges again when the tab gets the focus
      if (r.done || r.end === "unknown") window.dispatchEvent(new Event("focus"));
      return [markedText(r, all), hint(r, all)] as const;
    } catch {
      return stop() ? ["Stopped", "Nothing was marked."] as const : ["Couldn't read chats", "Roblox didn't send your chat list. Nothing was marked. Press to try again."] as const;
    }
  };
  const press = () => {
    if (run) { if (!run.signal.aborted) { run.abort(); say("Stopping…", "Waiting for what was already sent"); } return; }
    forget();
    const as = viewer();
    if (as === null) return result("Log in first", "Roblox doesn't say who is logged in on this page.");
    // not given back to the button: it would take no second press meanwhile
    void go(as, run = new AbortController()).then(([label, title]) => { run = null; if (!off()) result(label, title); });
  };

  const join = (title: Element) => {
    const b = button({ label: now.label, kind: "quiet", size: "s", onPress: press });
    const room = h("div", { style: { flex: "0 1 auto", alignSelf: "center", minWidth: "128px" } });
    // the header is a button of Roblox: it must not hear what happens in our room
    OURS.forEach((type) => room.addEventListener(type, (e) => e.stopPropagation()));
    const { box, destroy } = mount(room, { signal: ctx.signal, css: CSS });
    box.append(b.el);
    buttons.add(b);
    draw(b); // drawn during a run: the words and the hint of that run
    const leave = ctx.place(room, { at: title.parentElement!, where: "after" });
    return () => {
      buttons.delete(b);
      void leave().then(destroy);
    };
  };
  ctx.each(TITLE, join);
};
