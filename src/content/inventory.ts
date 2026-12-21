// Roxtra inventory / favorites panel on /users/{id}/inventory and /users/{id}/favorites: this bundle only adds the button.
// Roblox's own page is left alone: one button is added under its page title (#content h1, verified on the live logged-out
// page). The panel itself (content/inventoryPanel.ts, "content/inventory-ui") is an ES module loaded on the first click, or on
// load in page mode (inventory.redesign, off by default), where it takes the place of Roblox's page content.
// Lazy and polite: nothing is requested until the panel opens. See inventoryPanel.ts for what it reads.
import { loadSettings } from "../shared/settingsCore";
import "./cardHover";
import { h, injectStyle, waitFor } from "../shared/dom";
import { dockLater } from "../shared/inpage";
import { parsePath } from "../shared/inventory";

let mod: Promise<typeof import("./inventoryPanel")> | null = null;
const panel = () => (mod ??= import(chrome.runtime.getURL("content/inventory-ui.js")) as Promise<typeof import("./inventoryPanel")>);

async function main() {
  const where = parsePath(location.pathname);
  if (!where) return;
  const s = await loadSettings();
  if (s["inventory.bulkBadges"] || s["servers.privateBulk"]) import(chrome.runtime.getURL("content/invbulk-ui.js")).catch(String);
  if (!s["inventory.panel"]) return;
  injectStyle("rx-inv-btn", ".rx-inv-open{margin:6px 0 10px;cursor:pointer;font:600 14px var(--rx-font);padding:7px 16px;border-radius:var(--rx-r2);border:0;background:var(--rx-primary);color:var(--rx-on-primary)}.rx-inv-open.rx-docked{border-radius:99px;box-shadow:var(--rx-shadow-2)}");
  const h1 = await waitFor<HTMLElement>("#content h1", 8000);
  const env = {
    ...where, archiveOn: !!s["inventory.archive"], unfavOn: !!s["inventory.unfavorite"], valuesOn: !!s["inventory.values"],
    title: h1?.textContent?.trim().replace(/\s+/g, " ") || (where.mode === "favorites" ? "Favorites" : "Inventory"),
  };
  const btn = h("button", { class: "rx-inv-open", type: "button", onclick: () => void panel().then((m) => m.openPanel(env, btn), () => { mod = null; }) }, where.mode === "favorites" ? "Roxtra favorites" : "Roxtra inventory");
  if (h1) h1.insertAdjacentElement("afterend", btn);
  else dockLater(btn, "right"); // no page title: float clear of Roblox's chat (shared/dock.ts)
  if (h1 && s["inventory.redesign"]) void panel().then((m) => m.openPanel(env, btn, true)); // page mode
}
main();
