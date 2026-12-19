// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:294700-294760 (handlePrivateServerInvite: confirm before a private server link launches), main-2.js:21530-21600 (taking the link code out of the address)
// "Confirm before joining private server links" (games.psConfirm): core.ts took ?privateServerLinkCode= out of the address before Roblox
// could launch it and kept the link in sessionStorage (rx.psInvite). This lazy module (content/psconfirm-ui.js, imported by pages/game.ts
// only when such a link is waiting) asks first. Join (a trusted click) = Roblox's own launch through ROXTRA's launcher (shared/launch.ts
// joinGame: auth ticket + roblox-player: with the link code); if no ticket comes back, the link is opened again with a one-time pass
// (rx.psAllow) that core.ts honours, so Roblox's page launches it. Cancel = stay on the game page. No request until Join.
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { joinGame, showLaunch } from "../shared/launch";

const CSS = `
#rx-psc-bg{position:fixed;inset:0;z-index:100000;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-psc{width:min(420px,calc(100% - 24px));padding:20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:400 14px/1.45 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-psc h2{margin:0 0 6px;font:700 18px/1.25 var(--rx-font);color:var(--rx-text-strong)}
#rx-psc p{margin:0 0 16px;color:var(--rx-text-muted)}
#rx-psc .rx-psc-acts{display:flex;gap:8px;justify-content:flex-end}
#rx-psc button{font:600 14px var(--rx-font);padding:8px 16px;border-radius:var(--rx-r2);cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit}
#rx-psc button.rx-psc-go{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}`;

const full = sessionStorage.getItem("rx.psInvite") ?? "";
let url: URL | null = null;
try { url = new URL(full); } catch { /* ignore */ }
const code = url?.searchParams.get("privateServerLinkCode") ?? "";
sessionStorage.removeItem("rx.psInvite");
// only for this very game page (a stale entry from another tab page is dropped)
if (url && code && url.origin === location.origin && url.pathname === location.pathname) {
  injectStyle("rx-psc-css", CSS);
  const title = document.querySelector(".game-title-container h1")?.textContent?.trim() || document.title.replace(/ - Roblox$/, "");
  const close = () => { closeAnimated(bg, { remove: true, backdrop: true }); document.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  const viaPage = () => { sessionStorage.setItem("rx.psAllow", code); location.replace(url!.href); };
  const placeId = Number(/\/games\/(\d+)/.exec(location.pathname)?.[1]) || 0;
  const go = h("button", { type: "button", class: "rx-psc-go", onclick: (e: MouseEvent) => {
    if (!e.isTrusted) return; // only the user's own click joins
    close();
    if (!placeId) return viaPage();
    void joinGame({ kind: "private", placeId, linkCode: code }, viaPage);
    showLaunch({ kind: "server", title, names: [] });
  } }, "Join");
  const bg = h("div", { id: "rx-psc-bg", onmousedown: (e: Event) => { if (e.target === bg) close(); } },
    h("div", { id: "rx-psc", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-psc-t" },
      h("h2", { id: "rx-psc-t" }, "Join this private server?"),
      h("p", null, `You opened a private server invite link${title ? ` for ${title}` : ""}. Roblox starts only if you choose Join.`),
      h("div", { class: "rx-psc-acts" }, h("button", { type: "button", class: "rx-psc-no", onclick: close }, "Cancel"), go)));
  document.addEventListener("keydown", onKey);
  document.body.append(bg);
  go.focus();
}
