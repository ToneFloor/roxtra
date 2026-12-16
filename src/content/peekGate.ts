// Always-on half of the player peek card (coreidle): one passive mouseover listener while `peek.enabled` is on. The card
// itself (peek.ts, built as content/peek-ui.js) is imported on the first hover over a player link; once its own listeners
// are live the gate replays that hover, so the first card still opens (after the usual delay). Then the gate steps aside.
import { loadSettings, watchSettings } from "../shared/settingsCore";

const USER_HREF = /\/users\/(\d+)(?:\/profile)?(?:[/?#]|$)/;
let on = false;
let loading: Promise<unknown> | null = null;

function onOver(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.("a[href*='/users/']");
  if (!a || a.closest("#rx-peek") || !USER_HREF.test(a.getAttribute("href") ?? "")) return;
  document.removeEventListener("mouseover", onOver);
  loading ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/peek-ui.js")) as Promise<{ ready: Promise<unknown> }>)
    .then((m) => m.ready)
    .then(() => { if (a.matches(":hover")) a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); })
    .catch((err) => { console.warn("[Roxtra] peek card failed to load", err); loading = null; set({ "peek.enabled": on }); });
}

function set(s: Record<string, unknown>) {
  on = !!s["peek.enabled"];
  if (on && !loading) document.addEventListener("mouseover", onOver, { passive: true });
  else document.removeEventListener("mouseover", onOver);
}
void loadSettings().then(set);
watchSettings(set);
