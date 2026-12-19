// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:163028-163060 (navbar balance: setting read, formatted value, masked when hidden)
// Top-bar Robux balance at the precision chosen in ui.robuxPrecision (shared/navbal.ts). Loaded by content/lazyfeatures.ts only
// while the setting is not "default". Changes nothing when Roblox already shows the exact number (under 10,000) or when
// Streamer mode hides the balance. One request at most per minute per tab (sessionStorage), and only when Roblox's own
// rounded text no longer matches the remembered number. Watches only the balance button's own subtree, never the page.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { metaViewerId, viewerId } from "../shared/session";
import { fits, formatBalance, isPrecision, needsExact, type Precision } from "../shared/navbal";

const AMT = "#nav-robux-amount";
const MINE = "rx-navbal";
const TTL = 60_000;
let prec: Precision = "default";
let obs: MutationObserver | null = null;
let last = "";   // Roblox's text and the precision the current value was made for
let token = 0;
let btn: Element | null = null; // the balance button, once found

const streamerHides = () => !!document.getElementById("roxtra-streamer")?.textContent?.includes("nav-robux");
const memKey = (uid: number) => `roxtra.navbal.${uid}`;

function remembered(uid: number, text: string): number | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(memKey(uid)) ?? "null") as { n?: number; t?: number } | null;
    if (v && typeof v.n === "number" && typeof v.t === "number" && Date.now() - v.t < TTL && fits(v.n, text)) return v.n;
  } catch { /* storage blocked or bad JSON */ }
  return null;
}

async function exactBalance(uid: number, text: string): Promise<number | null> {
  const hit = remembered(uid, text);
  if (hit !== null) return hit;
  const r = await rbx<{ robux?: number }>(`https://economy.roblox.com/v1/users/${uid}/currency`, { ttl: TTL, retry429: false, private: true }).catch(() => null);
  if (typeof r?.robux !== "number") return null;
  try { sessionStorage.setItem(memKey(uid), JSON.stringify({ n: r.robux, t: Date.now() })); } catch { /* full or blocked */ }
  return r.robux;
}

function restore(): void {
  document.getElementById(MINE)?.remove();
  document.querySelectorAll(`${AMT}[data-rx-navbal]`).forEach((e) => e.removeAttribute("data-rx-navbal"));
  last = "";
}

async function sync(): Promise<void> {
  const my = ++token;
  const orig = document.querySelector<HTMLElement>(AMT);
  // some pages (live: /my/messages) can lack the user-data meta tag: ask who is signed in instead (cached per tab)
  const uid = metaViewerId() ?? (orig && prec !== "default" ? await viewerId({ trustNoUser: true }) : null);
  if (my !== token) return;
  const text = orig?.textContent?.trim() ?? "";
  if (!orig || !uid || prec === "default" || streamerHides() || !needsExact(text, prec)) return restore();
  if (`${text}|${prec}` === last && document.getElementById(MINE)?.isConnected) return;
  const n = await exactBalance(uid, text);
  if (my !== token) return;
  if (n === null || !orig.isConnected || streamerHides() || (metaViewerId() ?? uid) !== uid) return restore();
  last = `${text}|${prec}`;
  const value = formatBalance(n, prec, navigator.language || undefined);
  let span = document.getElementById(MINE);
  if (!span || span.previousElementSibling !== orig) {
    span?.remove();
    span = h("span", { id: MINE });
    orig.after(span);
  }
  span.className = orig.className; // Roblox's own text style
  span.textContent = value;
  span.setAttribute("aria-label", `${new Intl.NumberFormat().format(n)} Robux`);
  orig.setAttribute("data-rx-navbal", "");
}

function watch(): void {
  obs?.disconnect();
  if (!btn) return;
  // the balance button only: Roblox rewrites its text after a purchase or re-renders it; our own span's change is ignored
  obs = new MutationObserver((recs) => {
    if (recs.every((r) => (r.target as Element).id === MINE || r.target.parentElement?.id === MINE || [...r.addedNodes, ...r.removedNodes].every((n) => (n as Element).id === MINE))) return;
    void sync();
  });
  obs.observe(btn, { childList: true, subtree: true, characterData: true });
}

// Roblox can draw the top bar again after this ran (live: /my/messages re-renders its header), which leaves the observer on a
// detached button: a cheap check every 2 s (one getElementById + one querySelector) moves to the new one. Only while a precision is set.
let poll = 0;
function rewire(): void {
  const orig = document.querySelector<HTMLElement>(AMT);
  if (!orig) return;
  const now = orig.closest("#navbar-robux") ?? orig.parentElement ?? orig;
  if (now === btn && (orig.hasAttribute("data-rx-navbal") ? document.getElementById(MINE)?.previousElementSibling === orig : true)) return;
  btn = now;
  watch();
  void sync();
}

function apply(s: Settings): void {
  const p = s["ui.robuxPrecision"];
  prec = isPrecision(p) ? p : "default";
  if (prec === "default") { obs?.disconnect(); obs = null; clearInterval(poll); poll = 0; restore(); return; }
  if (!obs && btn) watch();
  poll ||= window.setInterval(rewire, 2000);
  setTimeout(() => void sync(), 50); // after Streamer mode updates its style on the same settings change
}

(async () => {
  injectStyle("rx-navbal-css", `${AMT}[data-rx-navbal]{display:none!important}#${MINE}{font-variant-numeric:tabular-nums}`);
  apply(await loadSettings());
  watchSettings(apply);
  const orig = await waitFor(AMT, 15_000);
  if (!orig) return; // a top bar drawn later is picked up by rewire()
  btn = orig.closest("#navbar-robux") ?? orig.parentElement ?? orig;
  if (prec !== "default") watch();
  void sync();
})();
