// Toolbar quick panel: Streamer mode, the Power Search shortcut, and on/off switches for the features of the Roblox page in
// the current tab (the settings whose `page` matches its path). Writes go through saveSettings, like the options page.
import { OPTIONS } from "../shared/settings";
import { loadSettings, saveSettings } from "../shared/settingsCore";
import { togglePreset } from "../shared/streamer";
import { shortcutLabel } from "../shared/powersearchCfg";
import { h } from "../shared/dom";
import { MCP_LOG_KEY, MCP_PERM, MCP_RPC, mcpCall, mcpSupported, type McpLogEntry, type McpStatus } from "../shared/mcp";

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

  if (mcpSupported()) void mcpRow(); // Chromium builds only: Firefox has no optional nativeMessaging, so the row stays hidden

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

// MCP chat link: the user connects and disconnects here; nothing is shared until Share with MCP on a community's Roles tab.
async function mcpRow() {
  const row = document.getElementById("mcp")!, st = document.getElementById("mcp-st")!, b = document.getElementById("mcp-btn") as HTMLButtonElement;
  const OFF = "Nothing is shared until you connect.";
  const ON = "Connected. Any chat with ROXTRA enabled can use your connected ROXTRA session: saved accounts, communities, roles, API keys and Roblox requests. Every call runs right away and shows in the activity list below.";
  let connected = false;
  const show = (r: McpStatus, done = "") => {
    connected = r.ok && r.connected;
    b.textContent = connected ? "Disconnect + revoke" : "Connect MCP";
    b.title = connected ? "Stop the chat link, deny anything waiting, delete the shared report and remove the helper permission" : "";
    st.textContent = !r.ok ? r.error : done || (connected ? ON : OFF);
  };
  const idle: McpStatus = { ok: true, connected: false, hasReport: false, takenAt: null };
  show(await chrome.permissions.contains(MCP_PERM).catch(() => false) ? await mcpCall({ op: "status" }) : idle);
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      if (!connected) {
        if (!await chrome.permissions.request(MCP_PERM).catch(() => false)) return show({ ok: false, error: "Not connected: the browser permission was not given." });
        show(await mcpCall({ op: "connect" }));
      } else {
        const r = await mcpCall({ op: "disconnect" });
        // Failed: keep the permission and the Disconnect button so the user can retry; the report may still be readable.
        if (!r.ok) return show({ ok: true, connected: true, hasReport: true, takenAt: null }, "Could not disconnect. Your last shared report may still be readable. Try again.");
        await chrome.permissions.remove(MCP_PERM).catch(() => false);
        show(r, "Disconnected. Waiting actions were denied, the shared report is deleted and the helper permission is removed.");
      }
    } finally { b.disabled = false; }
  });
  row.hidden = false; // only clickable once the listener exists and the first status has rendered
  void mcpExtras();
}

// The activity log. The worker writes it (src/background/mcpLog.ts).
async function mcpExtras() {
  const more = document.getElementById("mcp-more")!, logList = document.getElementById("mcp-log-list")!;
  const got = await chrome.storage.local.get([MCP_LOG_KEY]).catch(() => ({} as Record<string, unknown>));
  const renderLog = (entries: unknown) => {
    const rows = (Array.isArray(entries) ? entries as McpLogEntry[] : []).slice().reverse();
    logList.replaceChildren(...(rows.length ? rows.map((e) => h("div", { class: "lg", title: e.undo ? "Undo: " + e.undo : "" },
      h("b", null, new Date(e.t).toLocaleTimeString()), " ", e.tool.replace(/^roxtra_/, ""), " ",
      h("span", { class: "r-" + e.result }, e.result + (e.code ? ` (${e.code})` : "")),
      h("span", { class: "sub" }, [e.target, `${e.ms} ms`, e.undo ? "undo: " + e.undo : ""].filter(Boolean).join(" · "))))
      : [h("p", { class: "sub" }, "No MCP calls yet.")]));
  };
  renderLog(got[MCP_LOG_KEY]);
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch[MCP_LOG_KEY]) renderLog(ch[MCP_LOG_KEY].newValue); });
  document.getElementById("mcp-log-clear")!.addEventListener("click", () => void chrome.runtime.sendMessage({ type: MCP_RPC, op: "clearLog" }).catch(() => undefined));
  more.hidden = false;
}
void main();
