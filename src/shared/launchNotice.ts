// "Opening Roblox…": one small notice, bottom left (shared/dock.ts), after a click on one of ROXTRA's own launch buttons (Home Quick Play, the server
// browser's Join and quick join, Queue to join). It shows only what the caller already knows from the page (no request) and never says
// the game opened: the browser gives no signal back. Not focused on open, never swallows keys (Esc also closes it), closes by itself.
// Streamer Mode: friend names are left out when the "friends" part is hidden. Its own module (build.mjs lazy "content/launch-notice"):
// page bundles carry only launch.ts.
import { h, injectStyle, closeAnimated } from "./dom";
import { dock } from "./dock";
import { loadSettings, watchSettings, type Settings } from "./settingsCore";

/** auto = Roblox picks the server; server = one the user (or a quick join) picked; friend = Queue to join, presence just confirmed the seat. */
export type Launch = { kind: "auto" | "server" | "friend"; title?: string; thumb?: string; names?: string[]; region?: string };

const ID = "rx-launch";
const SHOW_MS = 8000, HINT_MS = 3000;
const ACCENT = "var(--rx-emph)"; // the user's accent, else the neutral emphasis colour (never Roblox's blue)
const CSS = `
#${ID}{z-index:10050!important;box-sizing:border-box;width:min(360px,calc(100vw - 32px));display:flex;gap:12px;align-items:center;padding:12px 44px 12px 12px;overflow:hidden;border-radius:12px;border:1px solid var(--rx-line);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-2);color:var(--rx-text-muted);font:400 12px/16px var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#${ID}>img{flex:none;width:56px;height:56px;border-radius:8px;object-fit:cover}
#${ID} .rx-ln-t{flex:1;min-width:0}
#${ID} .rx-ln-t>*{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} b{font:700 14px/20px var(--rx-font);color:var(--rx-text-strong)}
#${ID} .rx-ln-g{font-size:13px;line-height:18px;color:var(--rx-text-strong)}
#${ID} .rx-ln-t>.rx-ln-h{margin-top:4px;white-space:normal}
#${ID} .rx-ln-t>[hidden]{display:none}
#${ID} .rx-ln-x{position:absolute;top:8px;right:8px;width:28px;height:28px;display:grid;place-items:center;margin:0;padding:0;border:0;border-radius:var(--rx-r1);background:none;color:var(--rx-text-muted);cursor:pointer}
#${ID} .rx-ln-x::before,#${ID} .rx-ln-x::after{content:"";grid-area:1/1;width:12px;height:1.5px;border-radius:1px;background:currentColor;transform:rotate(45deg)}
#${ID} .rx-ln-x::after{transform:rotate(-45deg)}
#${ID} .rx-ln-x:hover{background:var(--rx-surface-3);color:var(--rx-text-strong)}
#${ID} .rx-ln-x:focus-visible{outline:2px solid var(--rx-emph);outline-offset:1px}
#${ID} .rx-ln-bar{position:absolute;left:0;right:0;bottom:0;height:3px;overflow:hidden;background:var(--rx-surface-3)}
#${ID} .rx-ln-bar::before{content:"";position:absolute;top:0;bottom:0;left:0;width:100%;opacity:.45;background:${ACCENT};animation:rx-ln-sweep 1.4s var(--rx-ease) infinite}
@keyframes rx-ln-sweep{from{width:34%;opacity:1;transform:translateX(-100%)}to{width:34%;opacity:1;transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){#${ID} .rx-ln-bar::before{animation:none}}
`;

/** True when Streamer Mode hides friends' names (same rule as streamer.ts enabledParts, without pulling its selector list into every bundle). */
export function namesHidden(s: Settings): boolean {
  const p = s["streamer.preset"];
  return p === "streaming" || p === "recording" || (p === "custom" && s["streamer.p.friends"] === true);
}

const clean = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** The one detail line. Automatic never claims a place or a person; a friend is named only when the caller has Roblox's word for it. */
export function launchLine(l: Launch, hideNames: boolean): string {
  if (l.kind === "auto") return "Automatic server";
  const names = hideNames ? [] : (l.names ?? []).map(clean).filter(Boolean);
  const count = (l.names ?? []).filter((n) => clean(n)).length;
  let who: string;
  if (l.kind === "friend") who = names[0] ? `Joining ${names[0]}` : "Joining your friend";
  else if (names.length) who = `Server with ${names.length <= 2 ? names.join(", ") : `${names[0]}, ${names[1]} +${names.length - 2}`}`;
  else who = count ? `Server with ${count > 1 ? "friends" : "a friend"}` : "Selected server";
  const region = clean(l.region);
  return region ? `${who} · ${region}` : who;
}

let closeT = 0, hintT = 0;
let shown: Launch | null = null, watching = false;
/** Streamer Mode turned on (or off) while the notice is open: rewrite its detail line. */
function rewatch() {
  if (watching) return;
  watching = true;
  watchSettings((s) => { const d = shown && document.querySelector(`#${ID} .rx-ln-d`); if (shown && d) d.textContent = launchLine(shown, namesHidden(s)); });
}
function close() {
  clearTimeout(closeT); clearTimeout(hintT);
  document.removeEventListener("keydown", onKey);
  shown = null;
  closeAnimated(document.getElementById(ID), { remove: true });
}
function onKey(e: KeyboardEvent) { if (e.key === "Escape" && !e.defaultPrevented) close(); } // no preventDefault: Esc still reaches the page

function render(l: Launch, hideNames: boolean, s?: Settings) {
  const info = s?.["games.joinInfo"] === true, showMs = info ? 30_000 : SHOW_MS; // server details arrive after the game starts
  injectStyle("roxtra-launch", CSS);
  clearTimeout(closeT); clearTimeout(hintT);
  document.getElementById(ID)?.remove(); // one notice: a new launch replaces the old one at once
  const title = clean(l.title);
  const hint = h("span", { class: "rx-ln-h", hidden: true }, "Nothing yet? Look for your browser’s “Open Roblox” prompt.");
  const el = h("section", { id: ID, role: "status", "aria-label": "Roblox launch" },
    l.thumb ? h("img", { src: l.thumb, alt: "" }) : null,
    h("div", { class: "rx-ln-t" }, h("b", null, "Opening Roblox…"), title ? h("span", { class: "rx-ln-g", title }, title) : null,
      h("span", { class: "rx-ln-d" }, launchLine(l, hideNames)), hint),
    h("button", { type: "button", class: "rx-ln-x", "aria-label": "Dismiss", title: "Dismiss (Esc)", onclick: close }),
    h("span", { class: "rx-ln-bar", "aria-hidden": "true" }));
  // hover or focus keeps it open; leaving starts the full time again
  const arm = () => { clearTimeout(closeT); if (el.isConnected && !el.matches(":hover,:focus-within")) closeT = window.setTimeout(close, showMs); };
  el.addEventListener("pointerenter", () => clearTimeout(closeT));
  el.addEventListener("pointerleave", arm);
  el.addEventListener("focusin", () => clearTimeout(closeT));
  el.addEventListener("focusout", () => setTimeout(arm));
  dock(el, "left"); // bottom left, clear of Roblox's chat, the left menu and other ROXTRA cards (dock.ts)
  document.addEventListener("keydown", onKey);
  shown = l; rewatch();
  hintT = window.setTimeout(() => { hint.hidden = false; }, HINT_MS);
  arm();
  const target = (globalThis as { __rxJoin?: PromiseLike<import("./launch").JoinTarget | null> }).__rxJoin;
  if (info && s && target) void (import(/* @vite-ignore */ chrome.runtime.getURL("content/joininfo-ui.js")) as Promise<typeof import("../content/joinInfo")>)
    .then((m) => m.attach(el, target, s)).catch(() => {});
}

/** Loaded through launch.ts. Never launches anything. Unreadable settings hide names (the safe side). */
export function showLaunch(l: Launch): void {
  void loadSettings().then((s) => render(l, namesHidden(s), s), () => render(l, true));
}
