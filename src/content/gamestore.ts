// Store tools on /games/*: loader only (in the game page bundle). The tools themselves are the lazy module content/gamestore-ui.js
// (content/gamestoreUi.ts), imported the first time a store view opens, so nothing is requested before that.
// Roblox has its own Store tab (#tab-store / #store, live 2026-12-19: "About | Store | Servers"): the tools go INTO it as a toolbar at the
// top of the pane. Only when that tab is missing does ROXTRA add its old separate "Store tools" tab (#tab-rx-store, #!/store-tools).
// No observers here; the one in the module watches #store only.
import { loadSettings } from "../shared/settingsCore";
import { waitFor } from "../shared/dom";
import { metaViewerId } from "../shared/session";
import { gameContext, gameTab, placeId } from "./gameTab";

const ui = () => import(/* @vite-ignore */ chrome.runtime.getURL("content/gamestore-ui.js")) as Promise<typeof import("./gamestoreUi")>;

(async () => {
  if (!placeId) return;
  const s = await loadSettings();
  if (s["store.passes"] === false && (s["store.spent"] === false || !metaViewerId())) return;
  const ctx = await gameContext();
  const tabs = ctx && await waitFor<HTMLElement>("#horizontal-tabs", 20000);
  if (!ctx || !tabs) return;
  const store = document.getElementById("store"), tab = document.getElementById("tab-store");
  if (!store || !tab) {
    let once = false;
    await gameTab("rx-store", "Store tools", "#!/store-tools", async (pane) => { if (!once) { once = true; await (await ui()).mountPane(s, ctx, pane); } });
    return;
  }
  let once = false;
  const open = () => { if (!once) { once = true; void ui().then((m) => m.mountNative(s, ctx, store)).catch(() => { once = false; }); } };
  const isStore = () => /^#(!\/)?store$/.test(location.hash);
  tab.addEventListener("click", open);
  window.addEventListener("hashchange", () => { if (isStore()) open(); });
  // an old bookmark to ROXTRA's separate tab opens Roblox's Store tab instead
  if (location.hash === "#!/store-tools") tab.querySelector("a")?.click();
  if (store.classList.contains("active") || isStore()) open();
})();
