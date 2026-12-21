import type { Toast } from "./api";
import { beside, dock } from "./dock";
import { iCheck, iClose, iWarn } from "./icons";
import { button, h, icon, iconButton, use } from "./index";

const CSS = `
.k-ts{display:flex;align-items:center;gap:10px;min-height:48px;width:max-content;max-width:min(460px,100%);padding:4px 8px 4px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2)}
.k-ts>.k-good{color:var(--rx-pos)}.k-ts>.k-bad{color:var(--rx-neg)}
.k-ts>.k-tx{flex:1;min-width:0;padding:8px 0}`;

const open = new WeakMap<HTMLElement, () => void>();
export const toast: Toast = (o) => {
  use(CSS);
  const bad = o.kind === "bad", act = o.action, line = h("div", null, o.text);
  let t = 0, up = true;
  const wait = () => { clearTimeout(t); if (up && o.ms !== 0) t = window.setTimeout(close, o.ms ?? 5000); };
  const el = h("div", { class: "k-ts", role: bad ? "alert" : "status" }, o.kind && o.kind !== "info" ? h("span", { class: `k-${o.kind}` }, icon(bad ? iWarn : iCheck)) : null, h("div", { class: "k-tx" }, line, o.body),
    act ? button({ label: act.label, kind: "quiet", size: "s", onPress: () => { close(); act.onPress(); } }).el : null, iconButton({ icon: iClose, label: "Close message", size: "s", onPress: () => close() }).el);
  // never disappears while someone reads it or is about to press it
  for (const k of ["pointerenter", "focusin"]) el.addEventListener(k, () => clearTimeout(t));
  for (const k of ["pointerleave", "focusout"]) el.addEventListener(k, wait);
  const gone = dock(el, "middle");
  function close(): void { if (!up) return; up = false; clearTimeout(t); gone(); }
  open.set(el, close);
  for (const old of beside(el).filter((c) => open.has(c)).slice(3)) open.get(old)?.(); // three at most
  wait();
  return { close, set(p) { line.textContent = p.text; wait(); } };
};
