import type { Confirm, Dialog, DialogOptions, OpenDialog } from "./api";
import { iClose } from "./icons";
import { attr, button, EASE, h, iconButton, mount, MS, real, run, seen, uid, use, windows } from "./index";
import { morph, unmorph } from "./motion/morph";

const CSS = `
dialog.k-md{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:24px 12px;border:0;background:none;color:inherit;overflow:hidden;overscroll-behavior:contain}
dialog.k-md[open],dialog.k-md:popover-open{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center}
dialog.k-md::backdrop{background:none}
.k-md>.k-sc{position:absolute;inset:0;background:var(--rx-scrim)}
.k-wn{position:relative;display:flex;flex-direction:column;width:min(480px,100%);max-height:100%;border-radius:var(--rx-r3);color:var(--rx-text)}
.k-md.k-top{align-items:start;padding-top:min(12vh,120px)}.k-md.k-top .k-wn{max-height:min(70vh,100%)}
.k-md.k-side{inset:0 auto 0 0;width:min(400px,100%);padding:12px}.k-md.k-side[popover]{place-items:stretch}
.k-wn:focus-visible{outline:none}
.k-wn.k-s{width:min(400px,100%)}.k-wn.k-l{width:min(760px,100%)}
.k-wn>.k-sheet{position:absolute;inset:0;border-radius:inherit;background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);transform-origin:0 0}
.k-wn>:not(.k-sheet,.k-fl){position:relative}
.k-wn>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 12px 8px 24px;min-height:56px}
.k-wn>.k-bd{flex:1;min-height:0;padding:4px 24px 24px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.k-wn>footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 24px 20px}
.k-ask{display:block;margin-top:16px;font-weight:600;color:var(--rx-text-strong)}.k-word{display:block;width:100%;height:40px;margin-top:6px!important;padding:0 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-hover);font-weight:400}
.k-wn>.k-bd:has(+footer){padding-bottom:12px}`;

const deep = (): Element | null => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };

function open(o: DialogOptions & { sealed?: boolean }): Dialog {
  const host = h("div"), back = deep(), id = uid(), side = o.at === "side";
  host.style.cssText = "display:block!important;content-visibility:visible!important"; // no page or theme pack rule can hide it
  use(CSS);
  document.body.append(host);
  const root = mount(host, { closed: o.closed, css: o.css, sealed: o.sealed });
  const body = h("div", { class: "k-bd" }, o.body), x = iconButton({ icon: iClose, label: "Close", onPress: () => close() });
  const win = h("div", { class: `k-wn k-${o.size ?? "m"}`, tabindex: -1 }, h("div", { class: "k-sheet" }), o.at === "top" ? h("h2", { class: "sr", id }, o.title) : h("header", null, h("h2", { id }, o.title), x.el), body, o.actions?.length ? h("footer", null, ...o.actions) : null);
  const scrim = h("div", { class: "k-sc", hidden: side }), el = h("dialog", { class: `k-md k-${o.at ?? "middle"}`, "aria-labelledby": id }, scrim, win);
  let done = () => {}, up = true;
  const closed = new Promise<void>((r) => { done = r; });
  const me = { box: el as HTMLElement, closing: new Set<() => void>() };
  const close = () => {
    if (!up) return;
    up = false;
    away.disconnect();
    if (!side) windows.splice(windows.indexOf(me), 1);
    for (const f of me.closing) f();
    // no longer modal, so the page works again at once; as a popover it stays on top while it fades
    if (!side) { el.close(); el.popover = "manual"; }
    el.inert = true; el.style.pointerEvents = "none";
    if (host.isConnected && !side) el.showPopover();
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    void run([{ el: scrim, to: { o: 0 }, ms: MS.base }]);
    void unmorph(win, o.from, root.destroy);
    o.onClose?.(); done();
  };
  el.addEventListener("cancel", (e) => { e.preventDefault(); if (e.target === el) close(); });
  el.addEventListener("close", () => { if (!el.open) close(); }); // closed by the browser itself
  scrim.addEventListener("pointerdown", (e) => { if (e.isTrusted && e.button === 0) close(); });
  if (side) el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  el.addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }, true); // the key that opened it is still down
  root.box.append(el);
  // taken away by the page, or by the signal of whoever opened it: whoever waits for an answer gets one
  const away = new MutationObserver(() => { if (!host.isConnected) close(); });
  for (const n of [document.body, document.documentElement]) away.observe(n, { childList: true });
  if (!side) windows.push(me);
  attr(el.querySelector("[autofocus],[data-rx-first]") ?? win, "autofocus", ""); // the window itself, not its Close button: no tip pops up
  if (side) { el.popover = "manual"; el.showPopover(); } else el.showModal();
  void run([{ el: scrim, from: { o: 0 }, ms: MS.slow }]);
  if (o.from) void morph(win, o.from); else void run([{ el: win, from: side ? { x: -24, o: 0 } : { sx: 0.96, sy: 0.96, o: 0 }, ms: MS.slow, ease: EASE.enter }]);
  return { el, root, body, closed, close };
}
export const openDialog: OpenDialog = (o) => open(o);

/** Everything of the page in the browser's top layer, where it could be drawn over our window. */
const tops = () => new Set(document.querySelectorAll(":popover-open,:modal,:fullscreen"));

// The page around us is not trusted. It can't click for the user or read this window, so what is left is making someone press "Buy" without
// seeing it: cover it, repaint it, shrink it, or move the button under the pointer. So the window shares no style with the page (sealed), the
// browser tells us when any of it is not visible (also from inside a frame), and the button sleeps until it all stood still for a moment.
export const confirm: Confirm = (o) => new Promise((resolve) => {
  let yes = false, typed = !o.word, byHand = false, moved = performance.now(), since = Infinity, timer = 0, raised = 0, was = "", under = tops();
  const word = o.word ? h("input", { type: "text", class: "k-word", autocomplete: "off", spellcheck: "false" }) : null;
  // a page can put text in with execCommand; only typing and pasting announce themselves first
  word?.addEventListener("beforeinput", (e) => { byHand = e.isTrusted; });
  word?.addEventListener("input", () => { if (!byHand) word.value = ""; byHand = false; typed = word.value.trim().toUpperCase() === o.word?.toUpperCase(); arm(); });
  const no = button({ label: o.cancel ?? "Cancel", onPress: () => d.close() });
  const ok = button({ label: o.confirm, kind: o.danger ? "danger" : "primary", disabled: true, onPress: (e) => {
    if (!ready(e)) return;
    // the browser reports a cover a little late: only if nothing was reported just after the press either. Any change in between calls arm(), which forgets this press
    clearTimeout(timer); timer = window.setTimeout(() => { if (onTop()) { yes = true; d.close(); } }, 150);
  } });
  if (o.danger) ok.el.classList.add("k-fill");
  (word ?? no.el).setAttribute("data-rx-first", ""); // the safe choice has the focus
  const note = h("p", { class: "k-ask", role: "alert" }, "Something on the page covered this window. Read it again before you go on.");
  const d = open({ title: o.title, size: "s", sealed: true, body: word ? [o.body, h("label", { class: "k-ask" }, `Type ${o.word} to continue`, word)] : o.body, actions: [no.el, ok.el], onClose: () => { io.disconnect(); ro.disconnect(); removeEventListener("resize", settle); clearTimeout(timer); resolve(yes); } });
  const el = d.el as HTMLDialogElement, win = el.querySelector<HTMLElement>(".k-wn") ?? el;
  el.setAttribute("role", "alertdialog");

  const shape = () => [innerWidth, innerHeight, win.offsetLeft, win.offsetTop, win.offsetWidth, win.offsetHeight, ok.el.offsetLeft, ok.el.offsetTop].join();
  /** The page can zoom us to nothing: undo it. */
  const zoomed = () => { const z = (el as { currentCSSZoom?: number }).currentCSSZoom ?? 1, st = d.root.host.style; if (Math.abs(z - 1) < 0.02) return false; st.setProperty("zoom", String((Number(st.zoom) || 1) / z), "important"); return true; };
  /** Half a second after it opened, moved or came back up, and seen for a moment. */
  const awake = () => Math.max(moved + 500, since + 150);
  const arm = () => { clearTimeout(timer); const left = awake() - performance.now(); ok.set({ disabled: !typed || left > 0 }); if (left > 0 && left < Infinity) timer = window.setTimeout(arm, left + 1); };
  const settle = () => { zoomed(); was = shape(); moved = performance.now(); arm(); };
  const raise = () => {
    if (++raised > 5) { d.close(); return; } // a page that keeps doing it gets a no
    if (!d.body.contains(note)) d.body.append(note);
    el.close(); el.showModal(); under = tops(); settle();
  };
  const onTop = () => {
    const late = io.takeRecords();
    if (late.length) told(late);
    if (since === Infinity || !d.el.isConnected) return false;
    if (el.matches(":modal") && ![...tops()].some((t) => !under.has(t))) return true;
    raise(); return false;
  };
  const ready = (e: MouseEvent) => {
    if (!onTop()) return false;
    if (performance.now() - e.timeStamp > 250) { settle(); return false; } // the page stood still: what was on screen at the press is not known
    if (zoomed() || shape() !== was) { settle(); return false; }
    return e.timeStamp >= awake() && real(e);
  };
  const told = (all: IntersectionObserverEntry[]) => {
    const e = all.at(-1) as (IntersectionObserverEntry & { isVisible?: boolean }) | undefined, had = since < Infinity;
    since = e?.isIntersecting && (e.isVisible ?? true) ? performance.now() : Infinity; // Firefox can't tell: there only what tops() sees is noticed
    if ((had && since === Infinity) || !el.matches(":modal")) raise(); else arm();
  };
  const io = new IntersectionObserver(told, { trackVisibility: true, delay: 100 } as IntersectionObserverInit), ro = new ResizeObserver(settle);
  io.observe(win); ro.observe(win); addEventListener("resize", settle);
});
