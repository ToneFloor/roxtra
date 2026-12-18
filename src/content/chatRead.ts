// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:154047-154075 (Mark all as read: collect unread conversation ids, then mark-conversations), 39866-39876
// Chat extras (lazy module content/chat-ui.js, loaded by coreidle.ts only while a chat setting is on and someone is signed in):
//  - "Mark all as read" in the header of Roblox's own chat (the "Chat" bar and the opened chat window), right after the title.
//    One click lists your conversations (Roblox's own platform-chat-api, 20 per page, stops once every unread message Roblox
//    counts is found) and marks the unread ones read in batches of 20, one call at a time. Nothing floats over the chat.
//  - "Hide chat unread badges": CSS only, on the chat header count and the conversation header badge.
// Markup (Roblox ReactChat bundle, 2026-12-15 build): the chat lives in #chat-container. Both headers are
// `div.min-height-[48px]` whose first child holds `span.text-title-medium` ("Chat") and the unread `.foundation-web-badge`.
// Cost: one childList+subtree observer on #chat-container only (coalesced to one frame), no polling, no requests until the click.
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import * as C from "../shared/chatread";

const ROOT = "#chat-container";
const HEADER = '[class~="min-height-[48px]"]';
const BADGES = `${ROOT} ${HEADER} .foundation-web-badge,${ROOT} .react-chat-dialog-unread-badge{display:none!important}`;
const CSS = `
.rx-chat-read{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;box-sizing:border-box;height:28px;margin:0;padding:0 10px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:transparent;color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);white-space:nowrap;cursor:pointer}
.rx-chat-read:hover{background:var(--rx-hover)}
.rx-chat-read:active{background:var(--rx-press)}
.rx-chat-read:disabled{opacity:.65;cursor:default}
.rx-chat-read svg{flex:none;width:14px;height:14px;color:var(--rx-brand)}
`;
const LABEL = "Mark all as read";

let s: Settings = {};
let root: Element | null = null;
let mo: MutationObserver | null = null;
let raf = 0;
let busy = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function tick(): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("fill", "none");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", "M1.5 8.5l3 3 6-7M7.5 11.5l1 0 6-7"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "1.8");
  p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  svg.append(p);
  return svg;
}

function setLabel(b: HTMLButtonElement, text: string): void {
  b.replaceChildren(tick(), text);
}

function button(): HTMLButtonElement {
  const b = h("button", { type: "button", class: "rx-chat-read", title: "Mark every chat conversation as read", "aria-label": LABEL });
  setLabel(b, LABEL);
  b.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); // the "Chat" bar itself opens/closes the chat on click
    if (e.isTrusted) void markAll();
  });
  b.addEventListener("keydown", (e) => e.stopPropagation()); // Enter/Space must not toggle the bar
  return b;
}

function allButtons(): HTMLButtonElement[] {
  return root ? [...root.querySelectorAll<HTMLButtonElement>(".rx-chat-read")] : [];
}

function ensure(): void {
  raf = 0;
  if (!root) return;
  const want = s["chat.readAll"] !== false;
  for (const head of root.querySelectorAll<HTMLElement>(HEADER)) {
    const title = head.firstElementChild;
    const ok = !!title?.querySelector(":scope > span.text-title-medium");
    const mine = head.querySelector<HTMLElement>(":scope > .rx-chat-read");
    if (!want || !ok) { mine?.remove(); continue; }
    if (!mine) title!.after(button()); // [title + badge][Mark all as read][Roblox's buttons]
  }
}
const schedule = () => { raf ||= requestAnimationFrame(ensure); };

async function markAll(): Promise<void> {
  if (busy) return;
  busy = true;
  const show = (t: string, disabled: boolean) => { for (const b of allButtons()) { setLabel(b, t); b.disabled = disabled; } };
  show("Marking…", true);
  let msg = LABEL;
  try {
    const uid = await viewerId();
    if (!uid) { msg = "Log in first"; return; }
    const total = C.readTotal(await rbx<unknown>(C.metaUrl, { ttl: 0, fresh: true, private: true }).catch(() => null));
    const ids = total === 0 ? [] : await C.collectUnread((cursor) => rbx<unknown>(C.listUrl(cursor), { ttl: 0, fresh: true, private: true }), total);
    if (!ids.length) { msg = "No unread chats"; return; }
    const bodies = C.markBodies(ids);
    for (let i = 0; i < bodies.length; i++) {
      if (i) await sleep(C.MARK_GAP_MS);
      await rbx<unknown>(C.markUrl, { method: "POST", body: bodies[i], ttl: 0, fresh: true, expectedViewer: uid });
    }
    msg = `${ids.length} marked read`;
    // Roblox's chat re-reads its counts when the tab regains focus (React Query): ask it to do that now
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  } catch {
    msg = "Could not mark, try again";
  } finally {
    show(msg, false);
    if (msg !== LABEL) setTimeout(() => { if (!busy) show(LABEL, false); }, 2500);
    busy = false;
  }
}

function apply(next: Settings): void {
  s = next;
  injectStyle("rx-chat-badges", s["chat.noBadges"] === true ? BADGES : "");
  if (root) schedule();
}

async function start(): Promise<void> {
  if (!document.querySelector('meta[name="user-data"][data-userid]')) return; // logged out: no chat
  apply(await loadSettings());
  watchSettings(apply);
  root = await waitFor(ROOT, 30000);
  if (!root) return;
  injectStyle("rx-chat-read-style", CSS);
  mo = new MutationObserver(schedule);
  mo.observe(root, { childList: true, subtree: true }); // the chat only: Roblox mounts and re-mounts its headers in here
  ensure();
}
void start();
