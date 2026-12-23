// Remote control (MCP) in the popup: connect, disconnect, and what was done. Nothing is asked before this part is opened.
import { h, hides, readKeys, watchKeys, watchSettings } from "../../../core";
import { clock } from "../../../core/format";
import { button } from "../../../ui";
import { confirm } from "../../../ui/window.shared";
import { mcpCall, type McpLogEntry, type McpStatus } from "../../mcp/public";

const PERM: chrome.permissions.Permissions = { permissions: ["nativeMessaging"] }, LOG = "mcp.log";
const OFF = "Nothing is shared until you connect. Connecting restarts ROXTRA once, and that locks your saved accounts.";
const ON = "Connected. Any chat with ROXTRA enabled can use your connected ROXTRA session: saved accounts, communities, roles, API keys and Roblox requests. Every call runs right away and shows in the activity list below.";
const DONE = "Disconnected. Waiting actions were denied, the shared report is deleted and the helper permission is removed.", KEPT = "Disconnected. Waiting actions were denied and the shared report is deleted. Your browser kept the helper permission.";
const ALONE = "Disconnected, and it stays off. The helper did not answer, so your last shared report may still be readable on this computer.";

/** Stored by the worker, but storage is storage: only rows that look like one. */
export function logRows(v: unknown): McpLogEntry[] {
  return (Array.isArray(v) ? v : []).filter((e): e is McpLogEntry => !!e && typeof e === "object" && ["tool", "target", "result"].every((k) => typeof e[k] === "string") && !Number.isNaN(Date.parse(e.t))).slice(-200).reverse();
}

export function remote(): HTMLElement {
  const says = h("p", { id: "mcp-st", class: "muted small", role: "status" }, "Checking…"), rows = h("div", { id: "mcp-log-list" });
  let connected = false, log: unknown = null;
  const act = button({ label: "Connect MCP", size: "s", busy: true, onPress: () => {
    act.set({ busy: true });
    void (connected ? disconnect() : connect()).finally(() => act.set({ busy: false }));
  } });
  act.el.id = "mcp-btn"; act.el.setAttribute("aria-describedby", "mcp-st");
  let last: [McpStatus, string] | null = null;
  const show = (r: McpStatus, done = "") => {
    last = [r, done]; connected = r.ok ? r.connected : !!r.waiting;
    act.set({ label: connected ? "Disconnect + revoke" : "Connect MCP", busy: false });
    tell(r, done);
  };
  const tell = (r: McpStatus, done: string) => {
    const who = r.ok && r.guests ? hides("roxtra") ? "somebody" : r.guests.join(", ") : "";
    says.textContent = !r.ok ? r.error + (r.waiting ? " ROXTRA asks it again by itself until you disconnect." : "") : (done || (connected ? ON : OFF)) + (who ? ` This account is shared with ${who}: they ${connected ? "can use it now" : "can use it again as soon as you connect"}. To end that, run guests.mjs remove on the server.` : "");
  };
  async function connect(): Promise<void> {
    if (!await chrome.permissions.request(PERM).catch(() => false)) return show({ ok: false, error: "Not connected: the browser permission was not given." });
    show(await mcpCall("connect"));
  }
  async function disconnect(): Promise<void> {
    const r = await mcpCall("disconnect");
    // Failed: keep the permission and the button, so it can be tried again. The report may still be readable.
    if (!r.ok) return show({ ok: true, connected: true, hasReport: true, takenAt: null }, "Couldn't disconnect. Your last shared report may still be readable. Try again.");
    const gone = await chrome.permissions.remove(PERM).catch(() => false);
    show(r, r.hasReport ? ALONE : gone ? DONE : KEPT);
  }
  function draw(): void {
    const list = logRows(log), secret = hides("roxtra"); // targets hold user and community ids
    rows.replaceChildren(...(list.length ? list.map((e) => h("div", { class: "lg small" }, h("div", null, h("b", null, e.tool.replace(/^roxtra_/, "")), " ", h("span", { class: `r-${e.result}` }, e.result + (e.code ? ` (${e.code})` : ""))),
      h("div", { class: "muted" }, [clock(e.t), secret ? "••••" : e.target, e.guest ? `by ${secret ? "••••" : e.guest}` : "", `${e.ms} ms`, e.undo && !secret ? `undo: ${e.undo}` : ""].filter(Boolean).join(" · "))))
      : [h("p", { class: "muted small" }, "No MCP calls yet.")]));
  }
  void chrome.permissions.contains(PERM).catch(() => false).then((may) => may ? mcpCall("status") : { ok: true as const, connected: false, hasReport: false, takenAt: null }).then((r) => show(r));
  readKeys([LOG]).then((g) => { log = g[LOG]; draw(); }, () => { rows.replaceChildren(h("p", { class: "small" }, "The activity list couldn't be read.")); });
  watchSettings(() => { draw(); if (last) tell(...last); }); // Streamer mode hides names and targets at once
  watchKeys([LOG], (now) => { log = now[LOG]; draw(); });
  const clear = button({ label: "Clear activity", kind: "quiet", size: "s", onPress: async () => {
    if (!await confirm({ title: "Clear this activity?", body: "The list of the last calls is deleted. This can't be undone.", confirm: "Clear", danger: true })) return;
    clear.set({ busy: true });
    const r = await mcpCall("clearLog");
    clear.set({ busy: false });
    if (!r.ok) says.textContent = r.error;
  } });
  clear.el.id = "mcp-log-clear";
  return h("div", { id: "mcp" }, says, act.el, h("h3", null, "Activity, last 100"), rows, clear.el);
}
