import type { Confirm, Dialog, DialogOptions, OpenDialog } from "./api";
import { button, iconButton } from "./button";
import { h, uid } from "./dom";
import { textField } from "./field";
import { real } from "./guard";
import { iClose } from "./icons";
import { morph, unmorph } from "./motion/enter";
import { EASE, MS, run } from "./motion/engine";
import { mount, use } from "./style";

const CSS = `
dialog.md{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:24px 12px;border:0;background:none;color:inherit;overflow:hidden;overscroll-behavior:contain}
dialog.md[open],dialog.md:popover-open{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center}
dialog.md::backdrop{background:none}
.md>.sc{position:absolute;inset:0;background:var(--rx-scrim)}
.wn{position:relative;display:flex;flex-direction:column;width:min(480px,100%);max-height:100%;border-radius:var(--rx-r3);color:var(--rx-text)}
.wn.s{width:min(400px,100%)}.wn.l{width:min(760px,100%)}
.wn>.sheet{position:absolute;inset:0;border-radius:inherit;background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);transform-origin:0 0}
.wn>:not(.sheet){position:relative}
.wn>header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 12px 8px 24px;min-height:56px}
.wn>.bd{flex:1;min-height:0;padding:4px 24px 24px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.wn>footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:12px 24px 20px}
.wn>.bd:has(+footer){padding-bottom:12px}`;

/** Open windows, last one on top. Toasts move into the top one, because everything outside a modal window is out of reach. */
export const windows: { box: HTMLElement; closing: Set<() => void> }[] = [];

const deep = (): Element | null => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };

export const openDialog: OpenDialog = (o) => {
  const host = h("div"), back = deep(), id = uid();
  use(CSS);
  document.body.append(host);
  const root = mount(host, { closed: o.closed, css: o.css });
  const body = h("div", { class: "bd" }, o.body), x = iconButton({ icon: iClose, label: "Close", onPress: () => close() });
  const win = h("div", { class: `wn ${o.size ?? "m"}` }, h("div", { class: "sheet" }), h("header", null, h("h2", { id }, o.title), x.el), body, o.actions?.length ? h("footer", null, ...o.actions) : null);
  const scrim = h("div", { class: "sc" }), el = h("dialog", { class: "md", "aria-labelledby": id }, scrim, win);
  let done = () => {}, open = true;
  const closed = new Promise<void>((r) => { done = r; });
  const me = { box: el as HTMLElement, closing: new Set<() => void>() };
  const close = () => {
    if (!open) return;
    open = false;
    windows.splice(windows.indexOf(me), 1);
    for (const f of me.closing) f();
    // no longer modal, so the page works again at once; as a popover it stays on top while it fades
    el.close(); el.popover = "manual"; el.inert = true; el.style.pointerEvents = "none";
    if (host.isConnected) el.showPopover();
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    void run([{ el: scrim, to: { o: 0 }, ms: MS.base }]);
    void unmorph(win, o.from, root.destroy);
    o.onClose?.(); done();
  };
  el.addEventListener("cancel", (e) => { e.preventDefault(); if (e.target === el) close(); });
  el.addEventListener("close", () => close()); // closed by the browser itself
  scrim.addEventListener("pointerdown", (e) => { if (e.isTrusted && e.button === 0) close(); });
  el.addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }, true); // the key that opened it is still down
  root.box.append(el);
  windows.push(me);
  el.showModal();
  if (!body.contains(root.box.getRootNode() instanceof ShadowRoot ? (root.box.getRootNode() as ShadowRoot).activeElement : null)) (el.querySelector<HTMLElement>("[data-rx-first]") ?? x.el).focus({ preventScroll: true });
  void run([{ el: scrim, from: { o: 0 }, ms: MS.slow }]);
  if (o.from) void morph(win, o.from); else void run([{ el: win, from: { sx: 0.96, sy: 0.96, o: 0 }, ms: MS.slow, ease: EASE.enter }]);
  return { el, root, body, closed, close } satisfies Dialog;
};

export const confirm: Confirm = (o) => new Promise((resolve) => {
  let yes = false;
  const opened = performance.now();
  const word = o.word ? textField({ label: `Type ${o.word} to continue`, onInput: (v) => ok.set({ disabled: v.trim().toUpperCase() !== o.word?.toUpperCase() }) }) : null;
  const no = button({ label: o.cancel ?? "Cancel", onPress: () => d.close() });
  const ok = button({ label: o.confirm, kind: o.danger ? "danger" : "primary", disabled: !!word, onPress: (e) => {
    // almost fully faded in, and not the second half of a double click that was meant for the button underneath
    if (!real(e, 0.95) || (e.detail > 1 && performance.now() - opened < 400)) return;
    yes = true; d.close();
  } });
  if (o.danger) ok.el.classList.add("fill");
  (word?.input ?? no.el).setAttribute("data-rx-first", ""); // the safe choice has the focus
  const options: DialogOptions = { title: o.title, size: "s", closed: true, body: word ? [o.body, h("div", { style: "margin-top:16px" }, word.el)] : o.body, actions: [no.el, ok.el], onClose: () => resolve(yes) };
  const d = openDialog(options);
  d.el.setAttribute("role", "alertdialog");
});
