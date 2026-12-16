// Exact Robux balance on hover (setting ui.robuxExact; idea from BTRoblox's "higher Robux precision", code is ROXTRA's own).
// The top bar rounds the balance ("12K+"); hovering it shows the exact number as a tooltip. Started from the always-on
// gate (lazyfeatures.ts) with the settings it already read: one passive delegated mouseover listener, and ONE balance
// request per tab, made the first time the balance is hovered. Nothing is shown while streamer mode hides the balance.
import { rbx } from "../shared/api";
import { metaViewerId } from "../shared/session";
import { exactRobux } from "../shared/btrextras";

const TARGET = "#nav-robux-amount, #navbar-robux, #nav-robux-balance";
let on = false, started = false, balance: Promise<number | null> | null = null;

function hidden(): boolean {
  const st = document.getElementById("roxtra-streamer"); // streamer mode (shared/streamer.ts STYLE_ID)
  return !!st?.textContent?.includes("nav-robux");
}

function onOver(e: Event): void {
  if (!on) return;
  const el = (e.target as Element | null)?.closest?.(TARGET) as HTMLElement | null;
  if (!el || hidden()) return;
  const uid = metaViewerId();
  if (!uid) return;
  balance ??= rbx<{ robux?: number }>(`https://economy.roblox.com/v1/users/${uid}/currency`, { ttl: 60_000, retry429: false })
    .then((r) => (typeof r?.robux === "number" ? r.robux : null)).catch(() => { balance = null; return null; });
  void balance.then((n) => {
    if (n === null || !on || hidden()) return;
    // the whole balance button and the number inside it (a title on the inner element would hide the outer one)
    for (const t of new Set([el.closest<HTMLElement>("#navbar-robux"), el.closest<HTMLElement>("#nav-robux-amount"), el])) if (t) t.title = exactRobux(n);
  });
}

export function setRobuxExact(enabled: boolean): void {
  on = enabled;
  if (enabled && !started) { started = true; document.addEventListener("mouseover", onOver, { passive: true }); }
  if (!enabled) document.querySelectorAll<HTMLElement>("#navbar-robux[title^='R$ '], #nav-robux-amount[title^='R$ ']").forEach((e) => e.removeAttribute("title"));
}
