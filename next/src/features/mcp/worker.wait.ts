// Remote control's place in the background worker. Everything real loads on demand (gate.ts). Waits under this name until accounts and
// catalog-buying have a public.ts (areas.ts); then it becomes worker.ts.
import { answer, type WorkerModule } from "../../core/worker";
import { mcpBusy, mcpInstalled, mcpMessage, mcpPermission, mcpStart } from "./gate";
import { MCP_RPC, MCP_SHARE, mcpAsk, type McpStatus, mcpShare } from "./messages";

const NO: McpStatus = { ok: false, error: "The MCP helper did not accept the request." };
export const worker: WorkerModule = {
  /** The browser asks for the permission in the panel, which it may close: the answer is an event here. */
  top() {
    chrome.permissions?.onAdded?.addListener((p) => void mcpPermission(true, p).catch(() => undefined));
    chrome.permissions?.onRemoved?.addListener((p) => void mcpPermission(false, p).catch(() => undefined));
  },
  on: [
    answer(mcpAsk, async ({ op }, sender) => await mcpMessage({ type: MCP_RPC, op }, sender) ?? NO),
    answer(mcpShare, async (m, sender) => await mcpMessage({ ...m, type: MCP_SHARE }, sender) ?? NO),
  ],
  async started(reason) { if (reason) await mcpInstalled(); await mcpStart(); },
  busy: mcpBusy,
};
