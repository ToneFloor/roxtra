// Streamer mode: CSS only, runs at document_start on every www.roblox.com page.
// Zero observers, timers or network. One <style> built from the enabled parts (src/shared/streamer.ts), removed
// entirely when off. A localStorage mirror of the last CSS is applied synchronously, so the page never paints
// unprotected on a reload; chrome.storage then confirms (or clears) it a few milliseconds later.
import { loadSettings, saveSiteSettings, siteSaveError, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { CACHE_KEY, PILL_ID, STYLE_ID, streamerCss, togglePreset } from "../shared/streamer";

let settings: Settings | null = null;

function onBody(fn: () => void): void {
  if (document.body) fn();
  else document.addEventListener("DOMContentLoaded", fn, { once: true });
}

async function toggle(): Promise<void> {
  const s = await loadSettings();
  const cur = s["streamer.preset"];
  const next = togglePreset(cur, s["streamer.last"]);
  await saveSiteSettings({ "streamer.preset": next, ...(cur !== "off" ? { "streamer.last": cur } : {}) });
}

function ensurePill(): void {
  if (document.getElementById(PILL_ID)) return;
  document.body.append(h("button", {
    id: PILL_ID, type: "button", "aria-label": "Streamer mode is on. Press to turn it off.", title: "Streamer mode is on. Click to turn it off.",
    onclick: (e: Event) => { if (e.isTrusted) void toggle().catch(siteSaveError); },
  }, "Streamer mode"));
}

function apply(css: string): void {
  if (!css) {
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(PILL_ID)?.remove();
    return;
  }
  injectStyle(STYLE_ID, css);
  onBody(ensurePill);
}

function mirror(css: string): void {
  try { if (css) localStorage.setItem(CACHE_KEY, css); else localStorage.removeItem(CACHE_KEY); } catch { /* storage blocked */ }
}

// 1. Synchronous: last known CSS, before anything is parsed.
try { const cached = localStorage.getItem(CACHE_KEY); if (cached) apply(cached); } catch { /* storage blocked */ }

// 2. Authoritative: settings from the extension store, then live updates.
function refresh(s: Settings): void {
  settings = s;
  const css = streamerCss(s);
  mirror(css);
  apply(css);
}
loadSettings().then(refresh);
watchSettings(refresh);

// Optional shortcut (Alt+Shift+S): the only listener, and only a cheap key check.
document.addEventListener("keydown", (e) => {
  if (!settings?.["streamer.hotkey"] || !e.isTrusted || e.repeat || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyS") return;
  e.preventDefault();
  void toggle().catch(siteSaveError);
}, true);
