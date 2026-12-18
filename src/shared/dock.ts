// Placement for ROXTRA UI that has to float (toasts, status badges, fallback launchers, panels opened from them).
// Preferred: put the entry point IN the page (shared/inpage.ts `inPage`: a native-looking button next to the page title or in Roblox's own toolbar).
// Only when no spot is found does it float (`dock`), and floating things keep clear of:
//  - Roblox's chat (#chat-container: the collapsed "Chat" bar and the opened chat window, bottom right; markup in live-selectors.md),
//  - the left navigation column (#left-navigation-container, when it is a visible column),
//  - each other: docked elements stack (bottom up, per side) and never overlap.
// Cost: one ResizeObserver on the chat container (+ its direct children) and on the docked elements themselves, one childList-only
// observer on the chat container (no subtree), a click listener on the chat container (open/close), and window resize. No page-wide
// observers, no polling. Every ROXTRA bundle on the page shares ONE registry (globalThis.__roxtraDock), so a launch notice from a lazy
// module stacks above a badge from another bundle.
// Usage (also for the avatar page): page bundles call `inPage(el, { at, side })` or `dockLater(el, side)` from shared/inpage.ts, which
// load this file as its own lazy module (content/dock.js) only when something really floats. Lazy modules that float things anyway
// (toasts, the launch notice, the layout editor) import `dock(el, side)` from here directly. dock appends el to body if it is not in
// the page yet. All copies share one registry, so they stack together.
import { injectStyle, waitFor } from "./dom";

export type Side = "left" | "right" | "center";
export type Box = { left: number; top: number; right: number; bottom: number };
export type Want = { w: number; h: number; side: Side };

export const MARGIN = 16, GAP = 8;
const CHAT = "#chat-container";
const NAV = "#left-navigation-container";

const hits = (a: Box, b: Box, gap: number) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
const box = (left: number, bottom: number, w: number, h: number): Box => ({ left, top: bottom - h, right: left + w, bottom });

/** One item: first it rises above whatever it hits; when it no longer fits vertically it moves sideways past the tallest
 *  blocker (right items go left, left items go right) and tries again. `center` items keep their horizontal centre and only rise.
 *  null when there is no free spot. */
function fit(view: { w: number; h: number }, obs: Box[], it: Want, m: number, gap: number): Box | null {
  const w = Math.min(it.w, Math.max(0, view.w - 2 * m)), h = it.h;
  let x = it.side === "left" ? m : it.side === "right" ? view.w - m - w : (view.w - w) / 2;
  for (let shift = 0; shift < 8; shift++) {
    let bottom = view.h - m, blocker: Box | null = null;
    for (let i = 0; i < 64; i++) {
      const r = box(x, bottom, w, h);
      const hit = obs.filter((o) => hits(r, o, gap)).sort((a, b) => a.top - b.top)[0];
      if (!hit) return r;
      if (!blocker || hit.bottom - hit.top > blocker.bottom - blocker.top) blocker = hit;
      bottom = hit.top - gap;
      if (bottom - h < m) break;
    }
    if (!blocker || it.side === "center") return null;
    x = it.side === "right" ? blocker.left - gap - w : blocker.right + gap;
    if (x < m || x + w > view.w - m) return null;
  }
  return null;
}

/** Pure placement. Items are placed in order, bottom up on their side; each placed item becomes an obstacle for the next ones.
 *  `hard` (Roblox's chat) is never covered. When there is no clean spot, an item may cover `soft` boxes (the left menu) first, then
 *  other ROXTRA floaters; only a window too small for anything gives the base spot (bottom corner of its side). */
export function placeAll(view: { w: number; h: number }, hard: Box[], items: Want[], m = MARGIN, gap = GAP, soft: Box[] = []): Box[] {
  const ok = (o: Box) => o.right > o.left && o.bottom > o.top;
  const H = hard.filter(ok), S = soft.filter(ok), placed: Box[] = [];
  for (const it of items) {
    const w = Math.min(it.w, Math.max(0, view.w - 2 * m));
    const base = box(it.side === "left" ? m : it.side === "right" ? view.w - m - w : (view.w - w) / 2, view.h - m, w, it.h);
    placed.push(fit(view, [...H, ...S, ...placed], it, m, gap) ?? fit(view, [...H, ...placed], it, m, gap) ?? fit(view, H, it, m, gap) ?? base);
  }
  return placed;
}

/** The chat's visible boxes: the container and its children down to two levels (collapsed bar, opened window, a second
 *  conversation window). Wrappers that cover most of the screen and empty boxes are skipped. */
export function chatBoxes(view: { w: number; h: number }): Box[] {
  const root = document.querySelector(CHAT);
  if (!root) return [];
  const out: Box[] = [];
  const add = (el: Element, depth: number) => {
    if (out.length >= 24) return;
    const r = el.getBoundingClientRect();
    const seen = !("checkVisibility" in el) || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (seen && r.width >= 2 && r.height >= 2 && r.width * r.height < view.w * view.h * 0.6 && r.bottom > 0 && r.top < view.h && r.right > 0 && r.left < view.w) {
      out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    if (depth < 2) for (const c of el.children) add(c, depth + 1);
  };
  add(root, 0);
  return out;
}

/** The left navigation column, when it is one (logged out it is an empty full-width strip of height 0). */
function navBox(view: { w: number; h: number }): Box[] {
  const r = document.querySelector(NAV)?.getBoundingClientRect();
  return r && r.height > 120 && r.width > 0 && r.width < view.w * 0.5 ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : [];
}

const CSS = `
.rx-docked{position:fixed!important;top:auto!important;margin:0!important}
:where(.rx-docked){z-index:9999}
.rx-docked>.rx-pill{min-height:36px!important;padding:0 16px!important;font:700 14px/1 var(--rx-font)!important;box-shadow:var(--rx-shadow-2)!important}`;

type Entry = { el: HTMLElement; side: Side };
type Reg = { v: number; items: Entry[]; ro: ResizeObserver | null; chat: Element | null; mo: MutationObserver | null; queued: boolean; wired: boolean };
const VERSION = 2;

function reg(): Reg {
  const g = globalThis as unknown as { __roxtraDock?: Reg };
  if (g.__roxtraDock?.v === VERSION) return g.__roxtraDock;
  return (g.__roxtraDock = { v: VERSION, items: [], ro: null, chat: null, mo: null, queued: false, wired: false });
}

/** Re-place every docked element (after the current task; calls in the same task coalesce). Not tied to animation frames:
 *  a background or throttled tab still gets the right spots. */
export function redock(): void {
  const R = reg();
  if (R.queued) return;
  R.queued = true;
  queueMicrotask(() => { R.queued = false; placeNow(); });
}

function placeNow(): void {
  const R = reg();
  R.items = R.items.filter((e) => e.el.isConnected && e.el.classList.contains("rx-docked"));
  if (R.wired && document.querySelector(CHAT) !== R.chat) watchChat(); // Roblox replaced (or first drew) the chat container
  const view = { w: document.documentElement.clientWidth || innerWidth, h: innerHeight };
  const shown = R.items.filter((e) => !e.el.hidden && e.el.getClientRects().length);
  const want = shown.map((e) => ({ w: e.el.offsetWidth, h: e.el.offsetHeight, side: e.side }));
  const spots = placeAll(view, chatBoxes(view), want, MARGIN, GAP, navBox(view));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  shown.forEach(({ el, side }, i) => {
    const r = spots[i], s = el.style;
    const before = s.bottom ? el.getBoundingClientRect() : null; // null = first spot: no glide
    s.bottom = `${Math.round(view.h - r.bottom)}px`;
    // horizontal centring stays with the element's own CSS (toasts use translateX(-50%))
    if (side === "right") { s.right = `${Math.round(view.w - r.right)}px`; s.left = "auto"; }
    else if (side === "left") { s.left = `${Math.round(r.left)}px`; s.right = "auto"; }
    if (!before || still) return;
    const now = el.getBoundingClientRect(), dx = before.left - now.left, dy = before.top - now.top;
    // glide to the new spot: the individual `translate` property, so the element's own transform and animations are untouched
    if (Math.abs(dx) + Math.abs(dy) > 1) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
  });
}

function watchChat(): void {
  const R = reg();
  const chat = document.querySelector(CHAT);
  if (!chat || chat === R.chat || !R.ro) return;
  R.chat = chat;
  R.ro.observe(chat);
  for (const c of chat.children) R.ro.observe(c);
  R.mo?.disconnect();
  R.mo = new MutationObserver(() => { for (const c of chat.children) R.ro!.observe(c); redock(); });
  R.mo.observe(chat, { childList: true });
  // opening/closing animates: look again when it has settled (two bounded checks per click, not a poll)
  chat.addEventListener("click", () => { redock(); setTimeout(redock, 250); setTimeout(redock, 600); }, { passive: true });
  redock();
}

function wire(): void {
  const R = reg();
  if (R.wired) return;
  R.wired = true;
  R.ro = new ResizeObserver(() => redock());
  addEventListener("resize", redock, { passive: true });
  if (!document.querySelector(CHAT)) void waitFor(CHAT, 20000).then(() => watchChat());
  watchChat();
}

/** Float `el` on `side`, clear of the chat, the left navigation and other docked elements. Re-placed when any of them changes size.
 *  Returns a function that stops docking (the element keeps its last spot). Removing the element from the page also undocks it. */
export function dock(el: HTMLElement, side: Side = "right"): () => void {
  injectStyle("roxtra-dock", CSS);
  const R = reg();
  wire();
  el.classList.remove("rx-inpage");
  el.classList.add("rx-docked");
  if (!el.isConnected) document.body.append(el);
  if (!R.items.some((e) => e.el === el)) R.items.push({ el, side });
  R.ro!.observe(el);
  el.style.bottom = ""; // first spot without a glide, later moves glide
  placeNow();
  return () => { R.items = R.items.filter((e) => e.el !== el); R.ro?.unobserve(el); el.classList.remove("rx-docked"); redock(); };
}
