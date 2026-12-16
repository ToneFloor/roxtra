// One small confirm dialog in Roblox's own modal look (theme tokens from theme.ts). Used before actions that change the account
// (Unfriend, Cancel a friend request, bulk Unfriend). Resolves true only on a real (isTrusted) click or Enter on the confirm button:
// a page script that calls `.click()` on it cannot confirm for the user. Escape, a click outside or Cancel resolve false.
import { closeAnimated, h, injectStyle } from "./dom";

const CSS = `
#rx-confirm-bg{position:fixed;inset:0;z-index:100002;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-confirm-bg *{box-sizing:border-box}
#rx-confirm{width:min(420px,calc(100% - 24px));max-height:82vh;overflow:auto;padding:20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-confirm h2{margin:0 0 8px;font-size:18px;font-weight:700;color:var(--rx-text-strong)}
#rx-confirm .rx-cf-body{margin:0 0 16px;color:var(--rx-text)}
#rx-confirm .rx-cf-body ul{margin:8px 0 0;padding-left:18px;max-height:30vh;overflow:auto}
#rx-confirm .rx-cf-row{display:flex;justify-content:flex-end;gap:8px}
#rx-confirm button{min-height:34px;padding:0 16px;margin:0;border:0;border-radius:var(--rx-r2);font:inherit;font-weight:600;cursor:pointer}
#rx-confirm .rx-cf-no{background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line)}
#rx-confirm .rx-cf-yes{background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-confirm .rx-cf-yes.rx-cf-danger{background:var(--rx-neg);color:var(--rx-on-neg)}
`;

export type ConfirmOptions = { title: string; body: string | (Node | string)[]; confirm: string; cancel?: string; danger?: boolean };

export function confirmDialog(o: ConfirmOptions): Promise<boolean> {
  injectStyle("rx-confirm-style", CSS);
  document.getElementById("rx-confirm-bg")?.remove();
  return new Promise<boolean>((resolve) => {
    const prev = document.activeElement as HTMLElement | null;
    let done = false;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      closeAnimated(bg, { remove: true, backdrop: true });
      if (prev?.isConnected) try { prev.focus(); } catch { /* element refuses focus */ }
      resolve(v);
    };
    const no = h("button", { type: "button", class: "rx-cf-no", onclick: () => finish(false) }, o.cancel ?? "Cancel");
    const yes = h("button", { type: "button", class: `rx-cf-yes${o.danger ? " rx-cf-danger" : ""}`, onclick: (e: Event) => { if (e.isTrusted) finish(true); } }, o.confirm);
    const body = h("div", { class: "rx-cf-body", id: "rx-confirm-desc" }, ...(typeof o.body === "string" ? [o.body] : o.body));
    const box = h("div", { id: "rx-confirm", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "rx-confirm-title", "aria-describedby": "rx-confirm-desc" },
      h("h2", { id: "rx-confirm-title" }, o.title), body, h("div", { class: "rx-cf-row" }, no, yes));
    const bg = h("div", { id: "rx-confirm-bg" }, box);
    bg.addEventListener("mousedown", (e) => { if (e.target === bg) finish(false); });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); return; }
      if (e.key !== "Tab") return;
      const f = [no, yes];
      const i = f.indexOf(document.activeElement as HTMLButtonElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); yes.focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); no.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    document.body.append(bg);
    no.focus(); // the safe choice has focus
  });
}
