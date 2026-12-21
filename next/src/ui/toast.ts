import type { Toast } from "./api";
import { button, iconButton } from "./button";
import { windows } from "./dialog";
import { h } from "./dom";
import { icon, iCheck, iClose, iWarn } from "./icons";
import { exit } from "./motion/enter";
import { reorder } from "./motion/layout";
import { mount, use } from "./style";

const CSS = `
.k-ts{position:fixed;inset:auto 0 calc(24px + var(--rx-dock,0px));display:flex;flex-direction:column;align-items:center;gap:8px;width:auto;margin:0;padding:0 12px;border:0;background:none;overflow:visible;pointer-events:none;color:inherit}
.k-ts>div{display:flex;align-items:center;gap:10px;min-height:48px;max-width:min(460px,100%);padding:4px 8px 4px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);pointer-events:auto}
.k-ts .k-good{color:var(--rx-pos)}.k-ts .k-bad{color:var(--rx-neg)}
.k-ts .k-tx{flex:1;min-width:0;padding:8px 0}`;

let page: HTMLElement | null = null;
/** The stack lives in the top window while one is open (everything outside is out of reach) and on the page otherwise. */
function region(): HTMLElement {
  use(CSS);
  const top = windows.at(-1), old = top?.box.querySelector<HTMLElement>(":scope > .k-ts") ?? (top ? null : page);
  if (old?.isConnected) return old;
  const el = h("div", { class: "k-ts", role: "region", "aria-label": "Messages from ROXTRA" });
  if (top) {
    top.box.append(el);
    top.closing.add(() => { const left = [...el.children]; if (left.length) region().append(...left); });
  } else {
    const host = h("div");
    document.body.append(host);
    el.popover = "manual";
    mount(host).box.append(el);
    page = el;
  }
  return el;
}

export const toast: Toast = (o) => {
  const at = region(), bad = o.kind === "bad";
  let t = 0, open = true;
  const wait = () => { clearTimeout(t); if (o.ms !== 0) t = window.setTimeout(close, o.ms ?? 5000); };
  const act = o.action, line = h("div", null, o.text), el = h("div", { role: bad ? "alert" : "status" }, o.kind && o.kind !== "info" ? h("span", { class: `k-${o.kind}` }, icon(bad ? iWarn : iCheck)) : null, h("div", { class: "k-tx" }, line, o.body),
    act ? button({ label: act.label, kind: "quiet", size: "s", onPress: () => { close(); act.onPress(); } }).el : null, iconButton({ icon: iClose, label: "Close message", size: "s", onPress: () => close() }).el);
  function close(): void {
    if (!open) return;
    open = false; clearTimeout(t);
    const stack = el.parentElement;
    if (!stack) return;
    void reorder(stack, () => el.remove());
    if (stack === page) setTimeout(() => { if (page && !page.querySelector(":scope > :not([data-rx-leaving])")) { ((page.getRootNode() as Partial<ShadowRoot>).host as HTMLElement | undefined)?.remove(); page = null; } }, 400);
  }
  // never disappears while someone reads it or is about to press it
  el.addEventListener("pointerenter", () => clearTimeout(t));
  el.addEventListener("pointerleave", wait);
  el.addEventListener("focusin", () => clearTimeout(t));
  el.addEventListener("focusout", wait);
  if (at.popover && !at.matches(":popover-open")) at.showPopover();
  void reorder(at, () => at.append(el));
  const all = [...at.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.inert);
  for (const c of all.slice(0, -3)) void exit(c, { to: "fade" }); // three at most
  wait();
  return { close, set(p) { line.textContent = p.text; wait(); } };
};
