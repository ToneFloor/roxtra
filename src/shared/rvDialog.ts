// A small modal for the RoValra ports (passes, hidden experiences, bulk removals, status): theme tokens, Escape / outside click /
// close button. confirmDialog (z-index 100002) stacks above it. Returns the body to fill and a close function.
import { closeAnimated, h, injectStyle } from "./dom";

const CSS = `
.rx-dlg-bg{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-dlg-bg *{box-sizing:border-box}
.rx-dlg{display:flex;flex-direction:column;width:min(720px,calc(100% - 24px));max-height:82vh;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
.rx-dlg header{display:flex;align-items:center;gap:12px;padding:16px 20px 8px}
.rx-dlg h2{margin:0;flex:1;min-width:0;font-size:18px;font-weight:700;color:var(--rx-text-strong)}
.rx-dlg .rx-dlg-body{overflow:auto;padding:8px 20px 20px}
.rx-dlg button,.rx-dlg select,.rx-dlg input[type=text]{font:600 13px/1 var(--rx-font);min-height:32px;padding:0 12px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:var(--rx-text-strong)}
.rx-dlg button{cursor:pointer}
.rx-dlg button:disabled{opacity:.5;cursor:default}
.rx-dlg button.rx-danger{background:var(--rx-neg);color:var(--rx-on-neg);border-color:transparent}
.rx-dlg .rx-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
.rx-dlg .rx-msg{padding:12px 0;color:var(--rx-text-muted)}
.rx-dlg .rx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.rx-dlg .rx-cell{display:flex;flex-direction:column;gap:4px;min-width:0;text-decoration:none!important;color:var(--rx-text-strong)!important}
.rx-dlg .rx-cell img{width:100%;aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-3)}
.rx-dlg .rx-cell b,.rx-dlg .rx-cell span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-dlg .rx-cell span{font-size:12px;color:var(--rx-text-muted)}
.rx-dlg .rx-list{display:flex;flex-direction:column;gap:4px}
.rx-dlg .rx-row{display:flex;align-items:center;gap:10px;padding:6px 8px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);cursor:pointer;margin:0;font-weight:400}
.rx-dlg .rx-row input{width:16px;height:16px;accent-color:var(--rx-primary);flex:none;margin:0}
.rx-dlg .rx-row img{width:32px;height:32px;border-radius:var(--rx-r1);background:var(--rx-surface-3);flex:none}
.rx-dlg .rx-row>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-dlg .rx-row small{color:var(--rx-text-muted);flex:none}
`;

export type Dialog = { body: HTMLElement; bg: HTMLElement; close(): void };

export function openDialog(title: string, onClose?: () => void): Dialog {
  injectStyle("rx-dlg-style", CSS);
  document.querySelector(".rx-dlg-bg")?.remove();
  const body = h("div", { class: "rx-dlg-body" });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    closeAnimated(bg, { remove: true, backdrop: true });
    onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || document.getElementById("rx-confirm-bg")) return;
    e.preventDefault(); e.stopPropagation(); close();
  };
  const x = h("button", { type: "button", "aria-label": "Close", onclick: close }, "✕");
  const bg = h("div", { class: "rx-dlg-bg" }, h("div", { class: "rx-dlg", role: "dialog", "aria-modal": "true", "aria-label": title }, h("header", null, h("h2", null, title), x), body));
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(bg);
  x.focus();
  return { body, bg, close };
}
