// MCP approval window: lists every state-changing call waiting for the user (src/background/mcpApproval.ts) with the
// exact action, target and current -> new values, plus the chat's full parameters (scrollable, never cut). Approve or
// Deny each. A call too large to show in full can only be denied (the worker refuses it too). Closes itself when nothing is waiting.
import { h } from "../shared/dom";
import { MCP_PENDING, mcpApprovals, type McpPending } from "../shared/mcp";

const list = document.getElementById("list")!;
const MODE = { ask: "You are asked every time.", session: "Approving allows this tool on the same target (method and host, community, key or account) until the chat link disconnects.", never: "" };
const show = (v: unknown) => v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v);
let items: McpPending[] = [], seen = false;

function card(p: McpPending) {
  const pv = p.preview;
  const canApprove = pv?.complete === true;
  const buttons = [h("button", { type: "button", class: "danger", onclick: () => void answer(p.id, false) }, "Deny"),
    h("button", { type: "button", class: "pri", disabled: !canApprove, title: canApprove ? "" : "This call cannot be shown in full, so it cannot be approved.", onclick: () => void answer(p.id, true) }, "Approve")];
  return h("section", { class: "card", "data-id": p.id },
    h("h2", null, pv?.title ?? p.op),
    h("p", { class: "meta" }, `Tool `, h("code", null, p.tool), ` · Target: ${pv?.target || p.target || "—"}`),
    pv?.changes.length ? h("table", null, h("thead", null, h("tr", null, h("th", null, "What"), h("th", null, "Now"), h("th", null, "After"))),
      h("tbody", null, pv.changes.map((c) => h("tr", null, h("td", null, c.field), h("td", { class: "from" }, show(c.from)), h("td", { class: "to" }, show(c.to)))))) : null,
    pv?.request ? h("p", { class: "meta" }, "Request: ", h("code", null, pv.request)) : null,
    pv?.notes.length ? h("ul", null, pv.notes.map((n) => h("li", null, n))) : null,
    !pv ? h("p", { class: "meta" }, "Preview unavailable, so this call cannot be approved.") : null,
    pv?.params ? h("details", { class: "raw", open: true }, h("summary", null, "Exact parameters from the chat (names and text in them are not checked)"), h("pre", { tabindex: "0" }, pv.params)) : null,
    h("p", { class: "meta" }, `Undo: ${pv?.undo ?? "check on Roblox"} ${MODE[p.mode] ?? ""}`),
    h("div", { class: "acts" }, ...buttons, h("span", { class: "t", "data-exp": p.expiresAt })));
}

function render() {
  list.replaceChildren(...(items.length ? items.map(card) : [h("p", { class: "empty" }, "Nothing is waiting for approval.")]));
  tick();
}
function tick() {
  for (const el of list.querySelectorAll<HTMLElement>("[data-exp]")) {
    const s = Math.max(0, Math.round((Date.parse(el.dataset.exp!) - Date.now()) / 1000));
    el.textContent = s ? `Denied automatically in ${s} s` : "Timed out";
  }
}
async function refresh() {
  const r = await mcpApprovals({ op: "pending" });
  items = r.pending ?? [];
  if (items.length) seen = true;
  render();
  if (seen && !items.length) setTimeout(() => window.close(), 1200);
}
async function answer(id: string, allow: boolean) {
  for (const b of list.querySelectorAll<HTMLButtonElement>(`[data-id="${id}"] button`)) b.disabled = true;
  const r = await mcpApprovals({ op: "decide", id, allow });
  items = r.pending ?? items.filter((x) => x.id !== id);
  render();
  if (!items.length) setTimeout(() => window.close(), 600);
}
chrome.runtime.onMessage.addListener((m) => { if (m?.type === MCP_PENDING) void refresh(); });
setInterval(tick, 1000);
void refresh();
