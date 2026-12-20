// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-2.js:21530-21600 (private server link code taken out of the address; only the block marked games.psConfirm below)
// The manifest runs this first in the extension's isolated world.
import { shared } from "../shared/shared";
import { loadSettings, saveSiteSettings, watchSettings } from "../shared/settingsCore";
import "./global";
import "./streamer";
import "./layout"; // page layout apply step + the "Layout" button (the editor panel is content/layout-ui.js, imported on click)

// "Confirm before joining private server links" (games.psConfirm, from RoGold v2.1.2 main-2.js:21530-21600 / main-1.js:294737): Roblox
// launches a ?privateServerLinkCode= game link by itself, so the code is taken out of the address before Roblox's scripts run and kept
// for the confirm (content/psconfirm-ui.js, imported by pages/game.ts). Joining puts it back once (rx.psAllow) for Roblox's own launch.
// With the setting off the address is restored straight away.
{
  const u = new URL(location.href), code = u.searchParams.get("privateServerLinkCode");
  if (code && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/\d+/i.test(u.pathname)) {
    if (sessionStorage.getItem("rx.psAllow") === code) sessionStorage.removeItem("rx.psAllow");
    else {
      const full = u.href;
      u.searchParams.delete("privateServerLinkCode");
      history.replaceState(history.state, "", u.href);
      sessionStorage.setItem("rx.psInvite", full);
      void loadSettings().then((s) => { if (s["games.psConfirm"] === false && sessionStorage.getItem("rx.psInvite") === full) { sessionStorage.removeItem("rx.psInvite"); history.replaceState(history.state, "", full); } });
    }
  }
}

// build.mjs links the idle scripts to this copy of the settings runtime and defaults.
Object.assign(globalThis, { __rxCore: { shared, loadSettings, saveSettings: saveSiteSettings, watchSettings } });
