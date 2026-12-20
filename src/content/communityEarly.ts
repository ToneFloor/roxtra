// Community page layout, apply step: its own tiny document_start script on /communities and /groups pages only (build.mjs), so
// the always-on core bundle does not grow for every other page. It puts the saved order/hiding (shared/communityLayout.ts) in ONE
// style element before Roblox draws anything: no flicker, no observer (pure CSS on Roblox's own tag and class names).
// chrome.storage is async and Roblox can paint first, so the last applied layout is also kept in the page's localStorage
// ("rx.cl": the small normalized layout + the on/off switch, no account data) and applied synchronously at start; chrome.storage
// stays the source of truth and corrects it a moment later.
// It reads chrome.storage directly (no settings runtime): the only setting it needs is groups.layout (default ON, so a missing
// value means on). The "Edit layout" button and the editor are the lazy content/grouplayout-ui.js, loaded by content/groupextras.ts.
import { CL_KEY, clCss, isAboutHash, listFor, normalizeCL, type CLayout } from "../shared/communityLayout";

const SETTINGS = "roxtra.settings"; // shared/settingsCore.ts SETTINGS_KEY
const ID = "rx-cl";
const PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:communities|groups)\/(\d+)/i;
let cfg: CLayout | null = null, on = true;

const isOn = (s: unknown) => (s as Record<string, unknown> | undefined)?.["groups.layout"] !== false;
function apply(): void {
  const gid = PAGE.exec(location.pathname)?.[1] ?? "";
  const root = document.documentElement;
  root.toggleAttribute("data-rx-cab", !!gid && isAboutHash(location.hash));
  const css = cfg && on && gid ? clCss(listFor(cfg, gid)) : "";
  let el = document.getElementById(ID);
  if (!el && css) { el = document.createElement("style"); el.id = ID; (document.head ?? root).append(el); }
  if (el && el.textContent !== css) el.textContent = css;
}

const CACHE = "rx.cl";
try { const c = JSON.parse(localStorage.getItem(CACHE) ?? "null"); if (c) { cfg = normalizeCL(c.cfg); on = c.on !== false; apply(); } } catch { /* no cache */ }
const keep = () => { try { localStorage.setItem(CACHE, JSON.stringify({ on, cfg })); } catch { /* storage full or blocked */ } };
void chrome.storage.local.get([CL_KEY, SETTINGS]).then((g) => { cfg = normalizeCL(g[CL_KEY]); on = isOn(g[SETTINGS]); apply(); keep(); });
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== "local" || !(c[CL_KEY] || c[SETTINGS])) return;
  if (c[CL_KEY]) cfg = normalizeCL(c[CL_KEY].newValue);
  if (c[SETTINGS]) on = isOn(c[SETTINGS].newValue);
  apply(); keep();
});
addEventListener("hashchange", apply);
addEventListener("popstate", apply);
const nav = (window as { navigation?: EventTarget }).navigation;
if (nav) nav.addEventListener("currententrychange", apply);
else {
  // Firefox lacks window.navigation and pushState skips popstate: watch for route changes once the page mounts.
  let href = location.href;
  const watch = () => {
    const host = document.getElementById("content") ?? document.body;
    if (!host) return;
    new MutationObserver(() => { if (location.href !== href) { href = location.href; apply(); } }).observe(host, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", watch, { once: true });
  else watch();
}
