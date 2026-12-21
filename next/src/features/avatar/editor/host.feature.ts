// Puts the full editor in place of Roblox's on /my/avatar. Roblox's editor is only hidden, never removed or changed: "Use Roblox's editor", an error or
// 30 seconds of silence bring it back at once. The editor is our own page in a frame; Roblox's scripts can't reach into it.
import { h, type Feature, type Start } from "../../../core";
import { send } from "../../../core/messages";
import { readSay, type Hello } from "./link";
import { closed, newToken, opened, PAGE } from "./open";

export const feature: Feature = { on: "avatar.studio", pages: ["avatar"], when: "now" };

const WAIT = 30_000, MAX_LOADS = 6, ATTR = "data-rx-avapp", ROBLOX = "avatar-react-container", BACK = "rx-avapp-roblox";
const CSS = `html[${ATTR}] #${ROBLOX},html[${ATTR}=all] #content>:not(#rx-avapp){display:none!important}
html[${ATTR}] .content:has(>#rx-avapp){max-width:none!important;width:100%!important}#rx-avapp{display:block;margin:0}`;
const INNER = `iframe{position:relative;display:block;width:100%;height:calc(100vh - 72px);min-height:560px;border:0;background:none;color-scheme:normal}
p{position:absolute;inset:0;height:120px;margin:0;padding-top:80px;text-align:center;font:14px/20px var(--rx-font,sans-serif);color:var(--rx-text-muted,#888)}:host([data-state=ready]) p{display:none}`;
const anchor = () => document.getElementById(ROBLOX);
const mark = (v: string | null) => { if (v === null) document.documentElement.removeAttribute(ATTR); else document.documentElement.setAttribute(ATTR, v); };
/** The account this page was drawn for. The worker asks Roblox again before every change. */
const shown = (m: Element | null): number => { const n = Number(m?.getAttribute("data-userid")); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

export const start: Start = async (ctx) => {
  ctx.style(CSS);
  const note = (text: string, again: (() => void) | null) => import("./note").then((m) => m.note(ctx, () => anchor() ?? document.getElementById("content"), text, again));
  if (sessionStorage.getItem(BACK)) { sessionStorage.removeItem(BACK); void note("Showing Roblox's editor.", () => void open()); return; }
  ctx.undo(() => mark(null));
  await open();

  async function open(): Promise<void> {
    mark("");
    const me = shown(await ctx.find('meta[name="user-data"]', 5_000)), box = me ? await ctx.find(`#${ROBLOX}`, 4_000) ?? document.getElementById("content") : null;
    if (ctx.signal.aborted) return;
    if (!box) return mark(null); // signed out, or a page we don't know: Roblox's own stays
    const own = new URL(chrome.runtime.getURL("/")), origin = `${own.protocol}//${own.host}`, token = newToken(), off = new AbortController(), o = { signal: AbortSignal.any([ctx.signal, off.signal]) };
    const theme = document.body.classList.contains("light-theme") ? "light" : "dark", frame = h("iframe", { title: "ROXTRA avatar editor", allow: "clipboard-write" }), el = h("section", { id: "rx-avapp", "data-state": "loading", "aria-label": "ROXTRA avatar editor" });
    el.attachShadow({ mode: "closed" }).append(h("style", null, INNER), h("p", { role: "status" }, "Loading the ROXTRA editor…"), frame);
    let saved = false, loads = 0;
    const take = ctx.place(el, { at: () => anchor() ?? document.getElementById("content"), where: box.id === ROBLOX ? "before" : "first" });
    if (box.id !== ROBLOX) mark("all");
    const end = (why: "switch" | "fail", text: string) => {
      if (off.signal.aborted) return;
      off.abort(); void take(); mark(null); void send(closed, {}).catch(() => {});
      // Roblox's hidden editor still shows the avatar from before a Save
      if (why === "switch" && saved) { sessionStorage.setItem(BACK, "1"); location.reload(); return; }
      void note(text, () => void open());
    };
    const failed = "The ROXTRA editor could not load, so this is Roblox's editor.", late = ctx.after(WAIT, () => { if (el.dataset["state"] !== "ready") end("fail", "The ROXTRA editor took too long to load, so this is Roblox's editor."); });
    frame.addEventListener("load", () => { // also when Roblox redraws the page and the frame starts again
      if (!frame.getAttribute("src")) return;
      if (++loads > MAX_LOADS) return end("fail", failed);
      frame.contentWindow?.postMessage({ rxEditor: "open", token, me, theme, tester: ctx.get("avatar.ugcTester") } satisfies Hello, origin); // to our own page only: Roblox's scripts never see the code
    }, o);
    ctx.on(window, "message", (e) => {
      const m = off.signal.aborted || e.source !== frame.contentWindow || e.origin !== origin ? null : readSay(e.data);
      if (m?.rxEditor === "ready") { late(); el.dataset["state"] = "ready"; }
      else if (m?.rxEditor === "saved") saved = true;
      else if (m?.rxEditor === "roblox") end("switch", "Showing Roblox's editor.");
      else if (m?.rxEditor === "fail") end("fail", failed);
      else if (m?.rxEditor === "tester") void import("./tester").then((t) => t.open(ctx, m.items)).catch(() => {});
    });
    // the worker answers the frame only once it knows the code
    const ok = await send(opened, { token }).catch(() => false);
    if (off.signal.aborted || ctx.signal.aborted) return;
    if (!ok) return end("fail", failed);
    ctx.undo(() => { if (!off.signal.aborted) { off.abort(); void send(closed, {}).catch(() => {}); } });
    frame.src = `${chrome.runtime.getURL(PAGE)}?t=${theme}`;
  }
};
