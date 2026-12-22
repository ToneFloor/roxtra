// The toolbar popup: Streamer mode, and the switches for the Roblox page in the current tab. Everything else is one press away.
import { h, readStored, setting, settingsReady, watchSettings, type SettingId } from "../../../core";
import { saveSettings } from "../../../core/settings/save";
import { button, enter, mount } from "../../../ui";
import { disclosure, emptyState } from "../../../ui/flow.shared";
import { toggle } from "../../../ui/forms.shared";
import { ownPage } from "../../../ui/own-page";
import { togglePreset } from "../../look/public";
import { mcpSupported } from "../../mcp/public";
import { logo } from "../logo";
import { switchesFor, type PageSwitch } from "../popup/match";
import { remote } from "../popup/remote";

const CSS = `header,footer,.pr{display:flex;align-items:center;gap:12px}
header{padding:14px 16px 6px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
.pr{justify-content:space-between;padding:8px 16px}.pr>div{min-width:0}.pr .k-ck{flex:none}
h2{padding:14px 16px 4px;font-size:14px;line-height:20px}h3{margin:14px 0 4px;font-size:13px;line-height:18px}
#here{max-height:264px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding-bottom:6px}#here .pr{padding:4px 16px}
#here .k-em{padding:12px 24px 20px}
#keys{display:flex;gap:4px}kbd{padding:2px 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px/18px var(--rx-font)}
#save-error{padding:4px 16px;color:var(--rx-neg)}
#more{padding:0 16px;border-top:1px solid var(--rx-line)}#mcp{padding-bottom:12px}#mcp-st{margin-bottom:8px}
#mcp-log-list{max-height:180px;overflow-y:auto;scrollbar-width:thin}.lg{padding:6px 0;border-top:1px solid var(--rx-line);overflow-wrap:anywhere}.r-error{color:var(--rx-neg)}
footer{padding:12px 16px;border-top:1px solid var(--rx-line)}footer>:first-child{flex:1}`;
ownPage();
const host = h("div");
document.body.append(host);
const { box } = mount(host, { css: CSS });

async function main(): Promise<void> {
  const [, list, [tab]] = await Promise.all([settingsReady(), fetch("popup.json").then((r) => r.json() as Promise<PageSwitch[]>), chrome.tabs.query({ active: true, currentWindow: true })]);
  const error = h("p", { id: "save-error", role: "alert", hidden: true }), reload = button({ label: "Reload page", onPress: () => { if (tab?.id !== undefined) void chrome.tabs.reload(tab.id); close(); } });
  reload.el.id = "reload"; reload.el.hidden = true;
  /** Rejects after saying so: the switch goes back by itself. */
  const keep = async (save: Promise<void>) => {
    error.hidden = true;
    try { await save; } catch (e) { error.textContent = "Could not save. Try again."; void enter(error, { from: "up" }); throw e; }
  };
  const draws: (() => void)[] = [];
  const row = (title: string, sub: string | null, right: Node) => h("div", { class: "pr" }, h("div", null, sub ? h("b", null, title) : title, sub && h("p", { class: "muted small" }, sub)), right);

  const streamer = toggle({ label: "Streamer mode", hideLabel: true, checked: setting("streamer.preset") !== "off", onChange: () => keep((async () => {
    const now = setting("streamer.preset"), next = togglePreset(now, (await readStored())["streamer.last"]);
    await saveSettings({ "streamer.preset": next, ...(now === "off" ? {} : { "streamer.last": now }) });
  })()) });
  streamer.el.id = "streamer";
  draws.push(() => streamer.set({ checked: setting("streamer.preset") !== "off" }));

  const keys = { "ctrl+k": "Ctrl K", "alt+k": "Alt K", "ctrl+/": "Ctrl /" }[setting("search.shortcut") as string]?.split(" ");
  const mine = tab?.url ? switchesFor(tab.url, list) : [], here = h("div", { id: "here", role: "group", "aria-labelledby": "here-h" });
  for (const { id, title } of mine) {
    const t = toggle({ label: title, hideLabel: true, checked: setting(id as SettingId) === true, onChange: (on) => keep(saveSettings({ [id]: on })).then(() => { if (reload.el.hidden) void enter(reload.el, { from: "fade" }); }) });
    t.el.dataset["id"] = id;
    draws.push(() => t.set({ checked: setting(id as SettingId) === true }));
    here.append(row(title, null, t.el));
  }
  if (!mine.length) here.append(emptyState(tab?.url?.startsWith("https://www.roblox.com/") ? { title: "No page features here", text: "All settings has the rest." } : { title: "No Roblox page open", text: "Open one to see its features here." }));
  watchSettings(() => { for (const draw of draws) draw(); });

  const all = button({ label: "All settings", kind: "primary", onPress: () => { void chrome.runtime.openOptionsPage(); close(); } });
  all.el.id = "all";
  const more = mcpSupported() ? disclosure({ label: "Remote control (MCP)", body: remote }).el : null;
  box.append(h("header", null, logo(24), "ROXTRA"), row("Streamer mode", "Hides your balance, names and chat", streamer.el),
    ...(setting("search.enabled") && keys ? [row("Power Search", "Players, games, items and your games", h("span", { id: "keys" }, keys.map((k) => h("kbd", null, k))))] : []),
    h("h2", { id: "here-h" }, "On this page"), here, error, ...(more ? [h("div", { id: "more" }, more)] : []), h("footer", null, all.el, reload.el));
}
main().catch(() => {
  box.append(emptyState({ title: "The popup could not be loaded", text: "The settings page may still open.", action: button({ label: "All settings", kind: "primary", onPress: () => void chrome.runtime.openOptionsPage() }).el }));
});
