// Load the header only with the integration enabled and the native menu present.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { waitFor } from "../shared/dom";
import { isRoxtraHash, setOpenHook, wantsRoxtraTab, withoutRoxtraParam } from "../shared/accountTab";
import type { mount } from "./accountHeader";

const LIST = "#settings-container ul.menu-vertical[role=tablist]";
let enabled = false, opening = false, waiting = false;
let panel: ReturnType<typeof mount> | undefined;
async function ensure() {
  if (!enabled || waiting || panel?.layout.isConnected) return;
  waiting = true;
  try {
    const list = await waitFor<HTMLElement>(LIST, 10000);
    if (!list || !enabled) return;
    if (panel) {
      // React replaced the wrapper. Keep the current view, search and unfinished theme.
      panel.reattach(list);
      if (opening) panel.choose(true);
      opening = false;
      return;
    }
    const mod = await import(chrome.runtime.getURL("content/settings-header.js")) as typeof import("./accountHeader");
    if (!enabled) return;
    const current = document.querySelector<HTMLElement>(LIST);
    if (!current) return;
    panel = mod.mount(current, opening, ensure);
    opening = false;
  } catch (error) {
    console.warn("Roxtra settings unavailable", error);
  } finally {
    waiting = false;
    if (panel && !panel.layout.isConnected) {
      panel.destroy();
      panel = undefined;
    }
  }
}

function open() {
  if (panel?.layout.isConnected) panel.choose(true);
  else { opening = true; void ensure(); }
}

function configure(on: boolean) {
  if (enabled === on) return;
  enabled = on;
  if (!enabled) {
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
window.addEventListener("hashchange", () => {
  if (!enabled) return;
  if (isRoxtraHash(location.hash)) open();
  else void ensure();
});
setOpenHook(e => { if (!enabled || !e.isTrusted) return false; open(); return true; });
void loadSettings().then(s => {
  configure(s["settings.inRoblox"] === true);
  watchSettings(n => configure(n["settings.inRoblox"] === true));
});
