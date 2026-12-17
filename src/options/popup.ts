// Toolbar quick panel: Streamer mode, the Power Search shortcut, and on/off switches for the features of the Roblox page in
// the current tab (the settings whose `page` matches its path). Writes go through saveSettings, like the options page.
import { OPTIONS } from "../shared/settings";
import { loadSettings, saveSettings } from "../shared/settingsCore";
import { togglePreset } from "../shared/streamer";
import { shortcutLabel } from "../shared/powersearchCfg";
import { h } from "../shared/dom";

/** Settings `page` values ("/games", "/profile", "/my/avatar") are path segments; a locale prefix (/de/) does not matter. */
export function pageOptions(url: string) {
  let path: string;
  try {
    const u = new URL(url);
    if (u.origin !== "https://www.roblox.com") return [];
    path = u.pathname.toLowerCase().replace(/^\/(?!my\/)[a-z]{2}(?:-[a-z]+)?\//, "/");
  } catch { return []; }
  // Only the route selects switches. A game or group slug can itself be "home".
  path = path.replace(/^\/users\/(?:\d+\/)?/, "/").replace(/^\/groups\b/, "/communities").replace(/^\/discover\b/, "/charts");
  return OPTIONS.filter((o) => o.type === "toggle" && !o.parent && o.page && (path === o.page || path.startsWith(o.page + "/")));
}

async function main() {
  const [s, [tab]] = await Promise.all([loadSettings(), chrome.tabs.query({ active: true, currentWindow: true })]);
  const shortcut = shortcutLabel(String(s["search.shortcut"]));
  document.getElementById("search")!.hidden = !s["search.enabled"] || !shortcut;
  if (shortcut) document.getElementById("keys")!.append(...shortcut.split("+").map((k) => h("kbd", null, k)));

  const error = document.getElementById("save-error")!;
  function onToggle(i: HTMLInputElement, save: () => Promise<void>) {
    i.addEventListener("change", async () => {
      error.textContent = "";
      i.disabled = true;
      try { await save(); }
      catch { i.checked = !i.checked; error.textContent = "Could not save. Try again."; }
      finally { i.disabled = false; }
    });
  }
  const st = document.getElementById("streamer") as HTMLInputElement;
  st.checked = s["streamer.preset"] !== "off";
  onToggle(st, async () => {
    const cur = await loadSettings();
    const next = togglePreset(cur["streamer.preset"], cur["streamer.last"]);
    await saveSettings({ "streamer.preset": next, ...(cur["streamer.preset"] !== "off" ? { "streamer.last": cur["streamer.preset"] } : {}) });
    st.checked = next !== "off";
  });

  const here = document.getElementById("here")!;
  const reload = document.getElementById("reload") as HTMLButtonElement;
  const opts = tab?.url ? pageOptions(tab.url) : [];
  if (!opts.length) here.append(h("p", { class: "sub" }, tab?.url?.startsWith("https://www.roblox.com/") ? "No page features here. All settings has the rest." : "Open a Roblox page to see its features here."));
  for (const o of opts) {
    const id = "o-" + o.id.replace(/\W/g, "-");
    const i = h("input", { type: "checkbox", role: "switch", "aria-labelledby": id }) as HTMLInputElement;
    i.checked = s[o.id] === true;
    onToggle(i, async () => { await saveSettings({ [o.id]: i.checked }); reload.hidden = false; });
    here.append(h("div", { class: "pr" }, h("span", { id }, o.label), h("label", { class: "sw" }, i, h("i"))));
  }
  reload.addEventListener("click", () => { if (tab?.id != null) void chrome.tabs.reload(tab.id); window.close(); });
  document.getElementById("all")!.addEventListener("click", () => { void chrome.runtime.openOptionsPage(); window.close(); });
}
void main();
