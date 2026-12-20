// content/avatar-app.js: puts the ROXTRA Avatar Editor (extension page avatar/page/index.html = src/avatarapp, RoAvatar's editor, GPL-3.0)
// in place of Roblox's editor on /my/avatar. Imported by pages/avatar.ts only while avatar.studio is on (default OFF).
// Safety: Roblox's editor is only HIDDEN (one attribute on <html>), never removed or changed, so "Use Roblox's editor" brings it back at
// once, and so does every failure: the editor page must say {rxav:"ready"} within READY_MS, and anything else ({rxav:"fail"}, a load
// error, silence) removes the frame and shows Roblox's editor again. Messages are accepted only from our own frame and extension origin.
import { h, injectStyle } from "../shared/dom";

const READY_MS = 30_000;
const ATTR = "data-rx-avapp";
const CSS = `
html[${ATTR}] #avatar-react-container{display:none!important}
html[${ATTR}=all] #content>:not(#rx-avapp){display:none!important}
#rx-avapp{margin:8px 0 0;font:14px/1.4 var(--rx-font);color:var(--rx-text)}
#rx-avapp .rx-avapp-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:6px 2px 8px}
#rx-avapp .rx-avapp-bar b{color:var(--rx-text-strong);font-size:15px}
#rx-avapp .rx-avapp-bar b::before{content:"";display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:var(--rx-brand);vertical-align:1px}
#rx-avapp .rx-avapp-bar span{flex:1;min-width:160px;color:var(--rx-text-muted);font-size:12px}
#rx-avapp button{cursor:pointer;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:6px 14px;background:var(--rx-surface-1);color:var(--rx-text-strong);font:600 13px var(--rx-font)}
#rx-avapp button:hover{background:var(--rx-hover)}
#rx-avapp button:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
#rx-avapp iframe{display:block;width:100%;height:calc(100vh - 150px);min-height:560px;border:0;border-radius:var(--rx-r3);background:var(--rx-surface-0);color-scheme:normal}
#rx-avapp[data-state=loading] iframe{visibility:hidden}
#rx-avapp .rx-avapp-wait{padding:40px 0;text-align:center;color:var(--rx-text-muted)}
#rx-avapp[data-state=ready] .rx-avapp-wait{display:none}
.rx-avapp-note{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0;padding:8px 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.4 var(--rx-font)}
.rx-avapp-note span{flex:1}
.rx-avapp-note button{cursor:pointer;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 12px;background:var(--rx-surface-2);color:var(--rx-text-strong);font:600 12px var(--rx-font)}
`;

export type AppHost = {
  /** Roblox's editor is back (switch, failure or timeout): start ROXTRA's classic /my/avatar features. Called at most once per mount. */
  onRoblox: (why: "switch" | "fail") => void;
};
let cur: { el: HTMLElement; done: (why: "switch" | "fail", text?: string) => void } | null = null;

const content = () => document.getElementById("content");
const theme = () => (document.body.classList.contains("light-theme") ? "light" : "dark");

/** A small line above Roblox's editor (after a failure, or to open ours again). */
function note(text: string, reopen: (() => void) | null): void {
  document.querySelector(".rx-avapp-note")?.remove();
  const n = h("div", { class: "rx-avapp-note", role: "status", "data-rx": "avapp-note" }, h("span", null, text),
    reopen ? h("button", { type: "button", "data-rx": "avapp-reopen", onclick: (e: Event) => { if ((e as MouseEvent).isTrusted) { n.remove(); reopen(); } } }, "Open the ROXTRA editor") : null);
  const c = content();
  if (c) c.prepend(n); else document.body.prepend(n);
}

/** Frame the ROXTRA editor in place of Roblox's. Returns false (and touches nothing) when the page has no #content to put it in. */
export function mountApp(host: AppHost): boolean {
  const c = content();
  if (!c || cur) return !!cur;
  injectStyle("rx-avapp-css", CSS);
  const origin = new URL(chrome.runtime.getURL("")).origin;
  const src = chrome.runtime.getURL(`avatar/page/index.html?theme=${theme()}`);
  const frame = h("iframe", { src, title: "ROXTRA Avatar Editor", "data-rx": "avapp-frame", allow: "clipboard-write" });
  const back = h("button", { type: "button", "data-rx": "avapp-roblox", title: "Show Roblox's own avatar editor (nothing is saved or changed)" }, "Use Roblox's editor");
  const el = h("section", { id: "rx-avapp", "data-state": "loading", "aria-label": "ROXTRA Avatar Editor" },
    h("div", { class: "rx-avapp-bar" }, h("b", null, "ROXTRA Avatar Editor"), h("span", null, "Changes are a preview until you press Save. Turn it off in ROXTRA settings (Avatar) to always get Roblox's editor."), back),
    h("div", { class: "rx-avapp-wait", role: "status" }, "Loading the ROXTRA editor…"),
    frame);
  let saved = false, timer = 0;
  const onMsg = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    const m = e.data as { rxav?: unknown; why?: unknown } | null;
    if (m?.rxav === "ready") { clearTimeout(timer); el.dataset.state = "ready"; }
    else if (m?.rxav === "fail") done("fail", "The ROXTRA editor could not load, so Roblox's editor is shown.");
    else if (m?.rxav === "saved") saved = true;
  };
  const done = (why: "switch" | "fail", text?: string) => {
    if (cur?.el !== el) return;
    cur = null; clearTimeout(timer);
    removeEventListener("message", onMsg);
    el.remove();
    document.documentElement.removeAttribute(ATTR);
    // Roblox's hidden editor still shows the avatar from before a Save: reload once (this tab only) so it shows the saved one
    if (why === "switch" && saved) { sessionStorage.setItem("rx-avapp-roblox", "1"); location.reload(); return; }
    note(text ?? "Showing Roblox's editor.", why === "switch" ? () => { if (mountApp(host)) document.querySelector(".rx-avapp-note")?.remove(); } : null);
    host.onRoblox(why);
  };
  back.addEventListener("click", (e) => { if (e.isTrusted) done("switch"); });
  frame.addEventListener("error", () => done("fail", "The ROXTRA editor could not load, so Roblox's editor is shown."));
  addEventListener("message", onMsg);
  timer = window.setTimeout(() => done("fail", "The ROXTRA editor took too long to load, so Roblox's editor is shown."), READY_MS);
  document.documentElement.setAttribute(ATTR, document.getElementById("avatar-react-container") ? "" : "all");
  c.prepend(el);
  cur = { el, done };
  return true;
}

/** For tests and the page bundle: is the ROXTRA editor in the page? */
export const appShown = () => !!cur?.el.isConnected;
