// The framed editor on /my/avatar: puts our page in Roblox's editor's place, hands it its one-time code, and takes it away again when it fails, says
// nothing for 30 seconds, or the user wants Roblox's editor. Apart from host.feature.ts, because only the hiding has to be there before the first paint.
import { h, type Ctx } from "../../../core";
import { send } from "../../../core/messages";
import { viewer } from "../../../core/net";
import { readSay, type Hello, type Seen } from "./link";
import { BACK, closed, newToken, opened, PAGE, ROBLOX, type Mark } from "./open";

const WAIT = 30_000, MAX_LOADS = 6;
const INNER = `div{position:relative}i{position:absolute;pointer-events:none}iframe{position:relative;display:block;width:100%;height:calc(100vh - var(--top,72px));min-height:440px;border:0;background:none;color-scheme:normal}
p{position:absolute;inset:0;height:120px;margin:0;padding-top:80px;text-align:center;font:14px/20px var(--rx-font,sans-serif);color:var(--rx-text-muted,#888)}:host([data-state=ready]) p{display:none}`;
const anchor = () => document.getElementById(ROBLOX);
const note = (ctx: Ctx, text: string, mark: Mark, first = () => {}) => import("./note").finally(first).then((m) => m.note(ctx, () => anchor() ?? document.getElementById("content"), text, () => void open(ctx, mark)));
/** The page was loaded again to show Roblox's editor. */
export const stay = (ctx: Ctx, mark: Mark): Promise<void> => note(ctx, "Showing Roblox's editor.", mark);

export async function open(ctx: Ctx, mark: Mark): Promise<void> {
  mark("");
  const box = await ctx.find(`#${ROBLOX}`, 15_000) ?? document.getElementById("content"), me = viewer(); // the account this page was drawn for. The worker asks Roblox again before every change
  if (ctx.signal.aborted) return;
  if (!box || !me) return mark(null); // signed out, or a page we don't know: Roblox's own stays
  const own = new URL(chrome.runtime.getURL("/")), origin = `${own.protocol}//${own.host}`, token = newToken(), off = new AbortController(), o = { signal: AbortSignal.any([ctx.signal, off.signal]) };
  const theme = document.body.classList.contains("light-theme") ? "light" : "dark", frame = h("iframe", { title: "ROXTRA avatar editor", allow: "clipboard-write" }), el = h("section", { id: "rx-avapp", "data-state": "loading", "aria-label": "ROXTRA avatar editor" });
  const inner = h("div", null, h("p", { role: "status" }, "Loading your avatar…"), frame); // the page can move `el`, but not what is in it
  el.attachShadow({ mode: "closed" }).append(h("style", null, INNER), inner);
  let saved = false, loads = 0;
  // Can the user see the place where the frame has a button that sends? A see-through box lies exactly there, and Chrome says when something covers, fades
  // or shrinks it. The frame can't ask that itself (page/visible.ts). Firefox has no such check: there the browser's own click rules are all there is
  let x = 0, y = 0, beat = 0;
  const places = new Map<number, { tell(moved: boolean): void; end(): void }>(), clear = (id: number) => { places.get(id)?.end(); places.delete(id); if (!places.size) { clearInterval(beat); beat = 0; } }, clearAll = () => { for (const id of [...places.keys()]) clear(id); };
  const watch = (id: number, at: [number, number, number, number] | null) => {
    clear(id);
    if (!at || places.size >= 8) return;
    const [left, top, width, height] = at.map((n) => `${n}px`), box = h("i", { style: { left: left!, top: top!, width: width!, height: height! } });
    let ok = false;
    const say = (yes: boolean) => frame.contentWindow?.postMessage({ rxEditor: "seen", token, id, ok: yes } satisfies Seen, origin);
    const io = new IntersectionObserver((es) => {
      const x = es[es.length - 1] as IntersectionObserverEntry & { isVisible?: boolean };
      say(ok = x.isIntersecting && x.intersectionRatio > 0.99 && (x.isVisible ?? true));
      // Chrome sometimes says "covered" once without a cover, and then looks again only when the page changes: Save would stay dead. So ask again
      if (!ok && x.isIntersecting) ctx.after(300, () => { if (box.isConnected) { io.unobserve(box); io.observe(box); } });
    }, { threshold: [0, 0.5, 1], trackVisibility: true, delay: 100 } as IntersectionObserverInit);
    inner.append(box); io.observe(box);
    beat ||= window.setInterval(look, 100);
    places.set(id, { tell(moved) { if (moved) say(false); say(ok); }, end() { io.disconnect(); box.remove(); } });
  };
  // The page can also push the whole frame, so that a button lands under the pointer: then every place starts anew. The repeated answer says that the page isn't standing still
  const look = () => {
    if (document.hidden) return;
    const r = frame.getBoundingClientRect(), moved = Math.abs(r.x - x) >= 2 || Math.abs(r.y - y) >= 2;
    if (moved) { x = r.x; y = r.y; }
    for (const p of places.values()) p.tell(moved);
  };
  // Roblox's header is one line high in a wide window and two in a small one: all of our frame, with Save at its end, fits below it
  const fit = () => { const y = el.getBoundingClientRect().top + scrollY; if (y > 0) inner.style.setProperty("--top", `${Math.round(y) + 12}px`); };
  const take = ctx.place(el, { at: () => anchor() ?? document.getElementById("content")?.firstElementChild ?? null, where: "before" });
  fit(); // now, not when the frame has loaded: it would shrink a second later
  if (box.id !== ROBLOX) mark("all");
  const end = (why: "switch" | "fail", text: string) => {
    if (off.signal.aborted) return;
    off.abort(); clearAll(); void send(closed, {}).catch(() => {});
    // Roblox's hidden editor still shows the avatar from before a Save
    if (why === "switch" && saved) { sessionStorage.setItem(BACK, "1"); location.reload(); return; }
    // after ours left: beside it, Roblox's would start a screen lower and jump up. And together with the line, which would push it down
    void take().then(() => note(ctx, text, mark, () => mark(null)));
  };
  const failed = "Couldn't load the ROXTRA editor, so this is Roblox's editor.", late = ctx.after(WAIT, () => { if (el.dataset["state"] !== "ready") end("fail", "The ROXTRA editor took too long to load, so this is Roblox's editor."); });
  ctx.on(window, "resize", fit);
  frame.addEventListener("load", () => { // also when Roblox redraws the page and the frame starts again
    if (!frame.getAttribute("src")) return;
    clearAll(); fit();
    if (++loads > MAX_LOADS) return end("fail", failed);
    frame.contentWindow?.postMessage({ rxEditor: "open", token, me, theme, tester: ctx.get("avatar.ugcTester") } satisfies Hello, origin); // to our own page only: Roblox's scripts never see the code
  }, o);
  ctx.on(window, "message", (e) => {
    const m = off.signal.aborted || e.source !== frame.contentWindow || e.origin !== origin ? null : readSay(e.data);
    if (m?.rxEditor === "bar") { if (e.isTrusted) watch(m.id, m.at); } // a page script can make up a message "from" the frame, but not a real one
    else if (m?.rxEditor === "ready") { late(); el.dataset["state"] = "ready"; }
    else if (m?.rxEditor === "saved") saved = true;
    else if (m?.rxEditor === "roblox") end("switch", "Showing Roblox's editor.");
    else if (m?.rxEditor === "fail") end("fail", failed);
    else if (m?.rxEditor === "unread") end("fail", `The ROXTRA editor couldn't load your avatar, so this is Roblox's editor. ${m.why}`); // decision 46: an editor without an avatar is a dead end
    else if (m?.rxEditor === "tester") void import("./tester").then((t) => t.open(ctx, m.items)).catch(() => import("../../../ui/toast.shared").then((t) => t.toast({ text: "Couldn't open this. Try again.", kind: "bad" })));
  });
  // the worker answers the frame only once it knows the code
  const ok = await send(opened, { token }).catch(() => false);
  if (off.signal.aborted || ctx.signal.aborted) return;
  if (!ok) return end("fail", failed);
  ctx.undo(clearAll);
  ctx.undo(() => { if (!off.signal.aborted) { off.abort(); void send(closed, {}).catch(() => {}); } });
  const others = new URLSearchParams(location.search).get("avatarHistory"); // 0.8.0's link to "View others"
  frame.src = `${chrome.runtime.getURL(PAGE)}?t=${theme}${others ? "&avatarHistory=1" : ""}`;
}
