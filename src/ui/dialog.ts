import { framed } from "./framed";
import { hides, type Part } from "../core";
import { DIGITS } from "../core/digits";
import { elsewhere } from "../core/pages";
import type { Confirm, Dialog, DialogOptions, OpenDialog } from "./api";
import { iClose } from "./icons";
import { attr, button, EASE, h, iconButton, mount, MS, real, run, uid, use, windows } from "./index";
import { morph, unmorph } from "./motion/morph";

const CSS = `
dialog.k-md{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:24px 12px;border:0;background:none;color:inherit;overflow:hidden;overscroll-behavior:contain}
dialog.k-md[open],dialog.k-md:popover-open{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center}
dialog.k-md.k-fr{padding:12px 12px 56px}
dialog.k-md::backdrop{background:none}
.k-md>.k-sc{position:absolute;inset:0;background:var(--rx-scrim)}
.k-wn{position:relative;display:flex;flex-direction:column;width:min(480px,100%);max-height:100%;border-radius:var(--rx-r3);color:var(--rx-text)}
dialog.k-md.k-top{align-items:start;padding-top:min(12vh,120px)}.k-md.k-top .k-wn{max-height:min(70vh,100%)}
.k-md.k-side{inset:0 auto 0 0;width:min(400px,100%);padding:12px}.k-md.k-side[popover]{place-items:stretch}
.k-wn:focus-visible{outline:none}
.k-wn.k-s{width:min(400px,100%)}.k-wn.k-l{width:min(760px,100%)}.k-wn.k-xl{width:min(1120px,100%)}
.k-wn>.k-sheet{position:absolute;inset:0;border-radius:inherit;background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);transform-origin:0 0}
.k-wn>:not(.k-sheet,.k-fl){position:relative}
.k-wn>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 12px 8px 24px;min-height:56px}
.k-wn>.k-bd{flex:1;min-height:0;padding:4px 24px 24px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.k-wn>footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 24px 20px}
.k-ask{display:block;margin-top:16px;font-weight:600;color:var(--rx-text-strong)}.k-word{display:block;width:100%;height:40px;margin-top:6px!important;padding:0 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-hover);font-weight:400}
.k-wn>.k-bd:has(+footer){padding-bottom:12px}`;

const deep = (): Element | null => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };

/** The window at the side. There is one place for it, so the next one closes it. */
let aside: (() => void) | null = null;

function open(o: DialogOptions & { sealed?: boolean }): Dialog {
  const host = h("div"), back = deep(), id = uid(), side = o.at === "side";
  if (side) aside?.();
  host.style.cssText = "display:block!important;visibility:visible!important;content-visibility:visible!important"; // no page or theme pack rule can hide it
  use(CSS);
  document.body.append(host);
  const root = mount(host, { closed: o.closed, css: o.css, sealed: o.sealed });
  const body = h("div", { class: "k-bd" }, o.body), x = iconButton({ icon: iClose, label: "Close", onPress: () => close() });
  const win = h("div", { class: `k-wn k-${o.size ?? "m"}`, tabindex: -1 }, h("div", { class: "k-sheet" }), o.at === "top" ? h("h2", { class: "sr", id }, o.title) : h("header", null, h("h2", { id }, o.title), x.el), body, o.actions?.length ? h("footer", null, ...o.actions) : null);
  const scrim = h("div", { class: "k-sc", hidden: side }), el = h("dialog", { class: `k-md k-${o.at ?? "middle"}${framed.seen ? " k-fr" : ""}`, "aria-labelledby": id }, scrim, win);
  let done = () => {}, up = true;
  const closed = new Promise<void>((r) => { done = r; });
  const me = { box: el as HTMLElement, closing: new Set<() => void>() };
  const close = () => {
    if (!up) return;
    up = false;
    away.disconnect(); o.signal?.removeEventListener("abort", close);
    if (side) aside = null; else { windows.splice(windows.indexOf(me), 1); navigation.removeEventListener("currententrychange", moved); }
    // no longer modal, so the page works again at once; as a popover it stays on top while it fades
    if (!side) { el.close(); el.popover = "manual"; }
    el.inert = true; el.style.pointerEvents = "none";
    const here = host.parentNode === document.body;
    if (here && !side) el.showPopover();
    for (const f of me.closing) f(); // after it, or the scrim that fades would cover the messages that stay
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    if (here) { void run([{ el: scrim, to: { o: 0 }, ms: MS.base }]); void unmorph(win, o.from, root.destroy); } else root.destroy();
    o.onClose?.(); done();
  };
  const moved = (e: NavigationCurrentEntryChangeEvent) => { if (elsewhere(e)) close(); };
  el.addEventListener("cancel", (e) => { e.preventDefault(); if (e.target === el) close(); });
  el.addEventListener("close", () => { if (!el.open) close(); }); // closed by the browser itself
  // not only through `cancel`: a window of Roblox's that is still open under ours takes the key first and calls it off
  el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  el.addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }, true); // the key that opened it is still down
  if (side) { const top = Math.max(0, document.getElementById("header")?.getBoundingClientRect().bottom ?? 0); el.style.top = `${top}px`; el.style.height = `calc(100% - ${top}px)`; } // Roblox's top bar stays free
  root.box.append(el);
  // taken away or moved elsewhere by the page, or ended by the signal of whoever opened it: whoever waits for an answer gets one
  const away = new MutationObserver(() => { if (host.parentNode !== document.body) close(); });
  for (const n of [document.body, document.documentElement, document]) away.observe(n, { childList: true });
  if (o.signal?.aborted) queueMicrotask(close); else o.signal?.addEventListener("abort", close); // over before it began: not inside this call, confirm() is not ready for it yet
  if (side) aside = close; else { windows.push(me); navigation.addEventListener("currententrychange", moved); } // a panel at the side may stay while the user walks through pages
  attr(el.querySelector("[autofocus],[data-rx-first]") ?? win, "autofocus", ""); // the window itself, not its Close button: no tip pops up
  if (side) { el.popover = "manual"; el.showPopover(); } else el.showModal();
  const born = performance.now(); // whoever pressed twice, because nothing had happened yet, would close the window that just came
  scrim.addEventListener("pointerdown", (e) => { if (e.isTrusted && e.button === 0 && e.timeStamp - born > 400) close(); });
  void run([{ el: scrim, from: { o: 0 }, ms: MS.slow }]);
  if (o.from) void morph(win, o.from); else void run([{ el: win, from: side ? { x: -24, o: 0 } : { sx: 0.96, sy: 0.96, o: 0 }, ms: MS.slow, ease: EASE.enter }]);
  return { el, root, body, closed, close };
}
export const openDialog: OpenDialog = (o) => open(o);

/** The page can zoom us to nothing: undo it. True when there was something to undo. */
export function unzoom(host: HTMLElement, el: Element): boolean {
  const z = (el as { currentCSSZoom?: number }).currentCSSZoom ?? 1, st = host.style;
  if (Math.abs(z - 1) < 0.02) return false;
  st.setProperty("zoom", String((Number(st.zoom) || 1) / z), "important");
  return true;
}

/** Everything of the page in the browser's top layer, where it could be drawn over our window. */
const tops = () => new Set(document.querySelectorAll(":popover-open,:modal,:fullscreen"));

// The page around us is not trusted. It can't click for the user or read this window, so what is left is making someone press "Buy" without
// seeing it: cover it, repaint it, shrink it, or move the button under the pointer. So the window shares no style with the page (sealed), the
// browser tells us when any of it is not visible (also from inside a frame), and the button sleeps until it all stood still for a moment.
// It is looked at in every frame the page draws, and a page that draws none for a while could show anything: that counts as moved.
// shortcut: a cover that only the compositor moves, back out of the way for every frame we look at, is not seen. Upgrade when a browser reports it.

let questions = 0;
/** An "are you sure?" is open. A slow computer needs its frames for that: anything that draws all the time waits. */
export const asking = (): boolean => questions > 0;

export const confirm: Confirm = (o) => new Promise((resolve) => {
  questions++;
  let yes = false, typed = !o.word, byHand = false, moved = performance.now(), shown = moved, since = Infinity, timer = 0, raised = 0, was = "", under = tops(), blind = false, last = performance.now(), next = 0, slow = 0;
  const hidden = new Set<HTMLElement>();
  const word = o.word ? h("input", { type: "text", class: "k-word", autocomplete: "off", spellcheck: "false" }) : null;
  // a page can put text in with execCommand; only typing and pasting announce themselves first
  word?.addEventListener("beforeinput", (e) => { byHand = e.isTrusted; });
  word?.addEventListener("input", () => { if (!byHand) word.value = ""; byHand = false; typed = word.value.trim().toUpperCase() === o.word?.toUpperCase(); arm(); });
  const no = button({ label: o.cancel ?? "Cancel", onPress: () => d.close() });
  const ok = button({ label: o.confirm, kind: o.danger ? "danger" : "primary", disabled: true, onPress: (e) => {
    if (!ready(e)) return;
    // the browser reports a cover a little late: only if nothing was reported just after the press either. Any change in between calls arm(), which forgets this press
    clearTimeout(timer); timer = window.setTimeout(() => { if (onTop()) { yes = true; d.close(); } }, seen ? 320 : 150); // in a frame: longer than the 0.3 s the answers may be apart, so one from after the press counts
  } });
  if (o.danger) ok.el.classList.add("k-fill");
  (word ?? no.el).setAttribute("data-rx-first", ""); // the safe choice has the focus
  const note = h("p", { class: "k-ask", role: "alert" }, "Something on the page covered this window. Read it again before you go on.");
  const d = open({ title: o.title, size: "s", sealed: true, signal: o.signal, body: word ? [o.body, h("label", { class: "k-ask" }, `Type ${o.word} to continue`, word)] : o.body, actions: [no.el, ok.el], onClose: () => { questions--; cancelAnimationFrame(next); gone.abort(); io.disconnect(); ro.disconnect(); removeEventListener("resize", settle); clearTimeout(timer); for (const t of hidden) try { t.showPopover(); } catch { /* gone, or open again */ } resolve(yes); } });
  const el = d.el as HTMLDialogElement, win = el.querySelector<HTMLElement>(".k-wn") ?? el;
  el.setAttribute("role", "alertdialog");

  const shape = () => [innerWidth, innerHeight, win.offsetLeft, win.offsetTop, win.offsetWidth, win.offsetHeight, ok.el.offsetLeft, ok.el.offsetTop].join();
  const zoomed = () => unzoom(d.root.host, el);
  /** mask() reads a --name the page can set. In here its value comes from the setting alone; not read yet: hidden. */
  const masks = () => { for (const m of d.body.querySelectorAll<HTMLElement>("[data-rx-private]")) {
    const part = m.dataset.rxPrivate as Part; let on = true;
    try { on = hides(part); } catch { /* stays hidden */ }
    const v = !on ? "none" : DIGITS.includes(part) ? "opacity(0)" : "blur(9px)";
    if (m.style.filter !== v) m.style.setProperty("filter", v, "important");
  } };
  /** No frame for over 0.1 s: what was on screen meanwhile is not known. A computer that is always that slow gets 0.25 s, or the button would never wake. */
  const stopped = () => { if (performance.now() - last <= (slow > 8 ? 250 : 100)) return false; slow++; last = performance.now(); settle(); return true; };
  /** Where the browser can't report covers, the page's popovers go away until we are done: one shown again, now over us, would look the same to us. */
  const below = () => { if (blind) for (const t of document.querySelectorAll<HTMLElement>(":popover-open")) { hidden.add(t); t.hidePopover(); } };
  /** Half a second after it opened, moved or came back up, and seen for a moment. */
  const awake = () => Math.max(moved + 500, since + 150);
  const arm = () => { clearTimeout(timer); const left = awake() - performance.now(); ok.set({ disabled: !typed || left > 0 }); if (left > 0 && left < Infinity) timer = window.setTimeout(arm, left + 1); };
  const settle = () => { zoomed(); was = shape(); moved = performance.now(); arm(); };
  const raise = () => {
    if (++raised > 5) { d.close(); return; } // a page that keeps doing it gets a no
    if (!d.body.contains(note)) d.body.append(note);
    el.close(); el.showModal(); below(); under = tops(); settle();
  };
  const gone = new AbortController(), seen = framed.seen?.(win, gone.signal);
  /** In a frame: the answer changed, so a press from before it doesn't count. */
  const asked = () => {
    if (!seen) return false;
    const s = seen() ?? Infinity, now = performance.now();
    if (s < Infinity) shown = now; else if (now - shown > 1500 && !d.body.contains(note)) d.body.append(note);
    if (s === since) return false;
    since = s; settle(); return true; // half a second again, as when it moves
  };
  const onTop = () => {
    if (stopped() || asked()) return false;
    const late = io.takeRecords();
    if (late.length) told(late);
    if (since === Infinity || !d.el.isConnected) return false;
    if (el.matches(":modal") && ![...tops()].some((t) => !under.has(t) || (blind && t.matches(":popover-open")))) return true;
    raise(); return false;
  };
  const ready = (e: MouseEvent) => {
    if (!onTop()) return false;
    if (performance.now() - e.timeStamp > 250) { settle(); return false; } // the page stood still: what was on screen at the press is not known
    if (zoomed() || shape() !== was) { settle(); return false; }
    return e.timeStamp >= awake() && real(e);
  };
  const told = (all: IntersectionObserverEntry[]) => {
    const had = since < Infinity, now = all.every((e) => e.isIntersecting && ((e as { isVisible?: boolean }).isVisible ?? true)); // Firefox can't tell: there only what tops() sees is noticed
    if (!blind && all.some((e) => (e as { isVisible?: boolean }).isVisible === undefined)) { blind = true; below(); }
    if (seen) { if (!el.matches(":modal")) raise(); return; }
    if (now !== had) since = now ? performance.now() : Infinity;
    if ((had && !now) || !el.matches(":modal")) raise(); else if (now !== had) arm();
  };
  /** Every frame. Watching anew makes the browser look at this very frame; by itself it looks ten times a second, and a page can hide in between. */
  const look = () => {
    next = requestAnimationFrame(look);
    masks(); asked();
    if (blind) onTop(); else if (!stopped()) { const late = io.takeRecords(); if (late.length) told(late); }
    last = performance.now();
    if (el.open) { io.unobserve(win); io.observe(win); } // not when that look was the last one
  };
  const io = new IntersectionObserver(told, { trackVisibility: true, delay: 100 } as IntersectionObserverInit), ro = new ResizeObserver(settle);
  ro.observe(win); addEventListener("resize", settle); look();
});
