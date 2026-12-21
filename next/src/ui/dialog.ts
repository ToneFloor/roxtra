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
.k-md.k-side{inset:0 0 0 auto;width:min(400px,100%);padding:12px}.k-md.k-side[popover]{place-items:stretch}
.k-wn:focus-visible{outline:none}
.k-wn.k-s{width:min(400px,100%)}.k-wn.k-l{width:min(760px,100%)}
.k-wn>.k-sheet{position:absolute;inset:0;border-radius:inherit;background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);transform-origin:0 0}
.k-wn>:not(.k-sheet){position:relative}
.k-wn>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 12px 8px 24px;min-height:56px}
.k-wn>.k-bd{flex:1;min-height:0;padding:4px 24px 24px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.k-wn>footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 24px 20px}
.k-ask{display:block;margin-top:16px;font-weight:600;color:var(--rx-text-strong)}.k-word{display:block;width:100%;height:40px;margin-top:6px!important;padding:0 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-hover);font-weight:400}
.k-wn>.k-bd:has(+footer){padding-bottom:12px}`;

const deep = (): Element | null => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };

export const openDialog: OpenDialog = (o) => {
  const host = h("div"), back = deep(), id = uid(), side = o.at === "side";
  host.style.cssText = "display:block!important;content-visibility:visible!important"; // no page or theme pack rule can hide it
  use(CSS);
  document.body.append(host);
  const root = mount(host, { closed: o.closed, css: o.css });
  const body = h("div", { class: "k-bd" }, o.body), x = iconButton({ icon: iClose, label: "Close", onPress: () => close() });
  const win = h("div", { class: `k-wn k-${o.size ?? "m"}`, tabindex: -1 }, h("div", { class: "k-sheet" }), o.at === "top" ? h("h2", { class: "sr", id }, o.title) : h("header", null, h("h2", { id }, o.title), x.el), body, o.actions?.length ? h("footer", null, ...o.actions) : null);
  const scrim = h("div", { class: "k-sc", hidden: side }), el = h("dialog", { class: `k-md k-${o.at ?? "middle"}`, "aria-labelledby": id }, scrim, win);
  let done = () => {}, open = true;
  const closed = new Promise<void>((r) => { done = r; });
  const me = { box: el as HTMLElement, closing: new Set<() => void>() };
  const close = () => {
    if (!open) return;
    open = false;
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
  if (!side) windows.push(me);
  attr(el.querySelector("[autofocus],[data-rx-first]") ?? win, "autofocus", ""); // the window itself, not its Close button: no tip pops up
  if (side) { el.popover = "manual"; el.showPopover(); } else el.showModal();
  void run([{ el: scrim, from: { o: 0 }, ms: MS.slow }]);
  if (o.from) void morph(win, o.from); else void run([{ el: win, from: side ? { x: 24, o: 0 } : { sx: 0.96, sy: 0.96, o: 0 }, ms: MS.slow, ease: EASE.enter }]);
  return { el, root, body, closed, close } satisfies Dialog;
};

/** A theme pack or a page can set any --rx-* colour. A confirm nobody can read is worse than one that ignores the theme. */
const PLAIN = `.rx.k-plain{--rx-surface-1:#fff;--rx-surface-2:#fff;--rx-text:#494d5a;--rx-text-strong:#202227;--rx-text-muted:#5d6275;--rx-primary:#202227;--rx-on-primary:#fff;--rx-neg:#a8231b;--rx-on-neg:#fff;--color-action-standard-background:#e4e5e9;--rx-focus:#202227;color:#494d5a}`;
let paint: CanvasRenderingContext2D | null = null;
function rgba(c: string): number[] { paint ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true }); if (!paint) return [0, 0, 0, 0]; paint.clearRect(0, 0, 1, 1); paint.fillStyle = "#0000"; paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data]; }
const light = (c: number[]) => { const [r = 0, g = 0, b = 0] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(back: string, front: string): number {
  const b = rgba(back), f = rgba(front);
  if ((b[3] ?? 0) < 250 || (f[3] ?? 0) < 250) return 0; // see-through counts as unreadable
  const x = light(b), y = light(f);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const readable = (...pairs: (Element | null)[][]) => pairs.every(([b, f]) => !!b && !!f && contrast(getComputedStyle(b).backgroundColor, getComputedStyle(f).color) >= 4.5);

/** Everything of the page that sits in the browser's top layer, where it could be drawn over our window. */
const tops = () => new Set(document.querySelectorAll(":popover-open,:modal,:fullscreen"));

/** In a frame, the page around it can fade or cover us, and only the browser can tell. Firefox can't: there it counts as seen. */
function uncoveredFrame(el: Element, until: Promise<void>): () => boolean {
  if (window === window.top) return () => true;
  let ok = false;
  const io = new IntersectionObserver((all) => { ok = (all.at(-1) as { isVisible?: boolean } | undefined)?.isVisible ?? true; }, { trackVisibility: true, delay: 100 } as IntersectionObserverInit);
  io.observe(el);
  void until.then(() => io.disconnect());
  return () => ok;
}

export const confirm: Confirm = (o) => new Promise((resolve) => {
  let yes = false;
  let opened = performance.now(), under = tops();
  const word = o.word ? h("input", { type: "text", class: "k-word", autocomplete: "off", spellcheck: "false" }) : null;
  word?.addEventListener("input", (e) => { if (e.isTrusted && seen(word)) ok.set({ disabled: word.value.trim().toUpperCase() !== o.word?.toUpperCase() }); });
  const no = button({ label: o.cancel ?? "Cancel", onPress: () => d.close() });
  const ok = button({ label: o.confirm, kind: o.danger ? "danger" : "primary", disabled: !!word, onPress: (e) => {
    // almost fully faded in, and not the second half of a double click that was meant for the button underneath
    if (!real(e, 0.95) || (e.detail > 1 && performance.now() - opened < 400)) return;
    // something came up over the question, or its colours changed: show it on top and readable first, and ask for a new press
    const plain = d.root.box.classList.contains("k-plain"), now = tops();
    if ([...now].some((t) => !under.has(t))) { const w = d.el as HTMLDialogElement; under = now; w.close(); w.showModal(); no.el.focus(); opened = performance.now(); return; }
    if (!plain && !clear()) return;
    if (!open()) { if (!d.body.contains(note)) d.body.append(note); return; }
    yes = true; d.close();
  } });
  if (o.danger) ok.el.classList.add("k-fill");
  (word ?? no.el).setAttribute("data-rx-first", ""); // the safe choice has the focus
  const options: DialogOptions = { title: o.title, size: "s", closed: true, css: PLAIN, body: word ? [o.body, h("label", { class: "k-ask" }, `Type ${o.word} to continue`, word)] : o.body, actions: [no.el, ok.el], onClose: () => resolve(yes) };
  const d = openDialog(options);
  d.el.setAttribute("role", "alertdialog");
  const clear = () => { const s = d.el.querySelector(".k-sheet"), good = readable([s, d.el.querySelector("h2")], [s, d.body], [ok.el, ok.el]); if (!good) d.root.box.classList.add("k-plain"); return good; };
  clear();
  const open = uncoveredFrame(d.el.querySelector(".k-wn") ?? d.el, d.closed), note = h("p", { class: "k-ask", role: "alert" }, "Something on the page covers this window. That press did not count.");
});
