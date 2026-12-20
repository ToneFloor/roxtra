// Load the header only with the integration enabled and the native menu present.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, waitFor } from "../shared/dom";
import { isRoxtraHash, setOpenHook, wantsRoxtraTab, withoutRoxtraParam } from "../shared/accountTab";
import type { mount } from "./accountHeader";

const LIST = "#settings-container ul.menu-vertical[role=tablist]";
let enabled = false, opening = false, waiting = false;
let panel: ReturnType<typeof mount> | undefined;
let notice: HTMLElement | undefined;

function showRetry(container: Element | null, retry: () => Promise<void>) {
  if (!container || notice?.isConnected) return;
  notice = h("p", { role: "alert" }, "Could not load Roxtra settings. ",
    h("button", { type: "button", onclick: (e: Event) => {
      if (e.isTrusted) { notice?.remove(); void retry(); }
    } }, "Try again"));
  container.before(notice);
}

async function ensure() {
  if (!enabled || waiting || panel) return;
  waiting = true;
  try {
    const list = await waitFor<HTMLElement>(LIST, 10000);
    if (!enabled) return;
    if (!list) return showRetry(document.querySelector("#settings-container"), ensure);
    const mod = await import(chrome.runtime.getURL("content/settings-header.js")) as typeof import("./accountHeader");
    if (!enabled) return;
    // Roblox may remove the original menu while the header downloads.
    const current = await waitFor<HTMLElement>(LIST, 10000);
    if (!enabled) return;
    if (!current) return showRetry(document.querySelector("#settings-container"), ensure);
    panel = mod.mount(current, opening);
    notice?.remove();
    opening = false;
  } catch (error) {
    console.warn("Roxtra settings unavailable", error);
    if (enabled) showRetry(document.querySelector("#settings-container"), ensure);
  } finally { waiting = false; }
}

function open() {
  if (panel) panel.choose(true);
  else { opening = true; void ensure(); }
}

function configure(on: boolean) {
  if (enabled === on) return;
  enabled = on;
  if (!enabled) {
    notice?.remove();
    panel?.destroy();
    panel = undefined;
    opening = false;
    return;
  }
  opening = wantsRoxtraTab(location.search) || isRoxtraHash(location.hash);
  if (wantsRoxtraTab(location.search)) {
    history.replaceState(history.state, "", location.pathname + withoutRoxtraParam(location.search) + location.hash);
  }
  void ensure();
}

window.addEventListener("pageshow", ensure);
// Follow Back and Forward without closing Roxtra when Roblox rewrites an unfamiliar hash.
window.navigation?.addEventListener("currententrychange", e => {
  if (!enabled || e.navigationType !== "traverse" || isRoxtraHash(location.hash)) return;
  opening = false;
  if (panel?.visible) panel.choose(false);
});
window.addEventListener("hashchange", () => {
  if (!enabled) return;
  if (isRoxtraHash(location.hash)) open();
  else void ensure();
});
setOpenHook(e => { if (!enabled || !e.isTrusted) return false; open(); return true; });
async function start() {
  try {
    configure((await loadSettings())["settings.inRoblox"] === true);
    watchSettings(n => configure(n["settings.inRoblox"] === true));
  } catch {
    showRetry(await waitFor("#settings-container"), start);
  }
}
void start();
