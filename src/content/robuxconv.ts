// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:148294-148332 (RobuxConversion: amount selectors, DevEx rate read, per-currency rate)
// "Robux worth in real money" on hover. Rates, parsing and wording: shared/robuxconv.ts.
// This is also the ONE tip on the top-bar Robux balance (setting ui.robuxExact, idea from BTRoblox's "higher Robux precision"): the exact
// number first, then the money line when money.mode is on. The top bar rounds the balance ("12K+"); the exact number is one request per
// minute at most, made on hover. Nothing shows while streamer mode hides the balance. content/lazyfeatures.ts loads this file when either
// setting is on (for the exact balance alone, on the first hover of the balance), so a page with both off carries none of it.
// RoGold rewrites every Robux amount on the page (a page-wide observer). Roxtra changes nothing on the page: one delegated
// mouseover listener finds the Robux amount under the pointer and shows a small floating tip. No observer, no scan, no polling.
// The only request is the Developer Exchange rate, once per tab, and only when the DevEx mode is on and you hover a price.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import { convert, currencyOk, describe, isMode, parseDevexInfo, parseRobuxAmount, type Mode } from "../shared/robuxconv";
import { exactRobux } from "../shared/btrextras";
import { metaViewerId } from "../shared/session";

// Item and bundle pages (-lg), catalog and charts tiles (-tile), game passes and store cards (plain), and the navbar balance.
// Selectors from RoGold's robuxAmounts list and the live logged-out item/catalog pages (verified 2026-12-15).
const AMOUNT_SEL = ".text-robux-lg, .text-robux-tile, .text-robux, #nav-robux-amount, #rx-navbal, #nav-robux-balance, #nav-funds-balance";
// The balance button and the number inside it: with ui.robuxExact on, hovering either shows the exact number.
const BALANCE_SEL = "#nav-robux-amount, #rx-navbal, #navbar-robux, #nav-robux-balance"; // #rx-navbal: the precise top-bar balance (navbal.ts) that stands in for Roblox's hidden one
const ICON_SEL = ".icon-robux-16x16, .icon-robux-gray-16x16";
const TIP_ID = "rx-robuxconv-tip";

const CSS = `
#${TIP_ID}{position:fixed;z-index:2147483000;left:0;top:0;max-width:300px;box-sizing:border-box;padding:var(--rx-s2) var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px/1.4 var(--rx-font);pointer-events:none;opacity:0;transform:translateY(4px);transition:opacity var(--rx-dur-1) var(--rx-ease),transform var(--rx-dur-1) var(--rx-ease)}
#${TIP_ID}.rx-on{opacity:1;transform:none}
#${TIP_ID} .rx-rc-main{font-size:16px;font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
#${TIP_ID} .rx-rc-sub{margin-top:2px;font-size:12px;color:var(--rx-text)}
#${TIP_ID} .rx-rc-money{font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
#${TIP_ID} .rx-rc-note{margin-top:4px;font-size:12px;color:var(--rx-text-muted)}
#${TIP_ID}.rx-rc-plain :is(.rx-rc-main,.rx-rc-money){font-weight:400}
#${TIP_ID}.rx-rc-italic :is(.rx-rc-main,.rx-rc-money){font-style:italic}
`;

let style = "default";               // money.style
let mode: Mode = "off";
let exact = false;                  // ui.robuxExact
let code = "USD";
let attached = false;
let tip: HTMLElement | null = null;
let current: Element | null = null; // the amount element the tip belongs to
let token = 0;                      // bumps on every hover change: a slow DevEx answer must not show a tip for a price already left

// DevEx rate: one try per tab. A failure (logged out answers 401) is kept so hovering never re-asks.
let devex: { state: "idle" | "loading" | "done"; rate: number | null; p?: Promise<void> } = { state: "idle", rate: null };
function loadDevex(): Promise<void> {
  if (devex.state === "done") return Promise.resolve();
  if (devex.p) return devex.p;
  devex.state = "loading";
  devex.p = rbx<unknown>("https://economy.roblox.com/v1/developer-exchange/info", { ttl: 600_000, retry429: false })
    .then((r) => { devex.rate = parseDevexInfo(r); })
    .catch(() => { devex.rate = null; })
    .finally(() => { devex.state = "done"; });
  return devex.p;
}

// The API already shares requests by viewer and expires the balance after one minute.
function loadBalance(uid: number | null): Promise<number | null> {
  if (!uid) return Promise.resolve(null);
  return rbx<{ robux?: number }>(`https://economy.roblox.com/v1/users/${uid}/currency`, { ttl: 60_000, retry429: false, private: true })
    .then((r) => (typeof r?.robux === "number" ? r.robux : null)).catch(() => null);
}

// streamer mode (shared/streamer.ts STYLE_ID) hides the balance with a style rule: show no number of it then
const streamerHides = () => !!document.getElementById("roxtra-streamer")?.textContent?.includes("nav-robux");

function amountElOf(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  if (exact) { const b = target.closest(BALANCE_SEL); if (b) return b; }
  const direct = target.closest(AMOUNT_SEL);
  if (direct) return direct;
  const icon = target.closest(ICON_SEL); // the Robux icon next to the number counts as the price too
  const next = icon?.nextElementSibling;
  return next?.matches(AMOUNT_SEL) ? next : null;
}

function hide(): void {
  token++;
  current = null;
  tip?.classList.remove("rx-on");
}

function place(host: Element): void {
  if (!tip) return;
  const r = host.getBoundingClientRect();
  const w = tip.offsetWidth, hgt = tip.offsetHeight;
  let top = r.bottom + 8;
  if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 8);
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), Math.max(8, innerWidth - w - 8));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

async function show(host: Element): Promise<void> {
  const isBalance = exact && host.matches(BALANCE_SEL);
  if (mode === "off" && !isBalance) return;
  if (isBalance && streamerHides()) return;
  const viewer = isBalance ? metaViewerId() : null;
  const my = ++token;
  current = host;
  const locale = navigator.language || "en-US";
  let amount = parseRobuxAmount(host.textContent);
  let exactN: number | null = null;
  if (isBalance) {
    exactN = await loadBalance(viewer);
    if (my !== token) return;
    if (exactN !== null) amount = { value: exactN, approx: false };
  }
  if (!amount || amount.value <= 0) { current = null; return; } // Free, Offsale, empty: nothing to show or convert
  if (mode === "devex" && devex.state !== "done") { await loadDevex(); if (my !== token) return; }
  if (!host.isConnected || (isBalance && (viewer !== metaViewerId() || streamerHides()))) { hide(); return; }
  const c = mode === "off" ? null : convert(amount.value, mode, code, devex.rate);
  if (!c && exactN === null) { current = null; return; }
  const t = c ? describe(c, amount.approx, locale) : null;
  injectStyle("rx-robuxconv-css", CSS);
  if (!tip) { tip = h("div", { id: TIP_ID, role: "tooltip" }); document.body.append(tip); }
  if (exactN !== null) {
    // balance: the exact number, then the money line (what it is worth, the rate) when the money mode is on
    tip.replaceChildren(h("div", { class: "rx-rc-main" }, exactRobux(exactN, locale)));
    if (t) {
      tip.append(h("div", { class: "rx-rc-sub rx-rc-money" }, t.main), h("div", { class: "rx-rc-note" }, [t.sub, t.note].filter(Boolean).join(". ")));
    }
  } else if (t) {
    tip.replaceChildren(h("div", { class: "rx-rc-main" }, t.main), h("div", { class: "rx-rc-sub" }, t.sub));
    if (t.note) tip.append(h("div", { class: "rx-rc-note" }, t.note));
  }
  tip.className = `rx-rc-${style}`;
  place(host);
  tip.classList.add("rx-on");
}

function onOver(e: MouseEvent): void {
  const host = amountElOf(e.target);
  if (!host) return;
  if (host === current) return;
  void show(host);
}
function onOut(e: MouseEvent): void {
  if (!current) return;
  const to = e.relatedTarget;
  if (to instanceof Node && (current.contains(to) || amountElOf(to) === current)) return;
  hide();
}

function apply(s: Settings): void {
  const m = s["money.mode"];
  mode = isMode(m) ? m : "off";
  exact = s["ui.robuxExact"] === true;
  style = String(s["money.style"]);
  const c = s["money.currency"];
  code = currencyOk(c) ? c : "USD";
  hide();
  tip?.remove(); tip = null; // a setting change drops the tip element too (it is rebuilt on the next hover); prices show nothing once money mode is off
  if ((mode !== "off" || exact) && !attached) {
    attached = true;
    document.addEventListener("mouseover", onOver, true);
    document.addEventListener("mouseout", onOut, true);
    document.addEventListener("scroll", hide, { capture: true, passive: true });
    // this file is loaded by the first hover on the balance (lazyfeatures.ts): that hover is already past, so pick it up here
    const under = [...document.querySelectorAll(":hover")].pop();
    const host = amountElOf(under ?? null);
    if (host) void show(host);
  } else if (mode === "off" && !exact && attached) {
    attached = false;
    document.removeEventListener("mouseover", onOver, true);
    document.removeEventListener("mouseout", onOut, true);
    document.removeEventListener("scroll", hide, true);
  }
}

(async () => {
  apply(await loadSettings());
  watchSettings(apply);
})();
