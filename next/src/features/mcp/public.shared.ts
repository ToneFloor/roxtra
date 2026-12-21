// What other areas may use of Remote control (MCP). Nothing runs on import. Chromium only: `mcpSupported()` is false in Firefox.
// communities: `shareSnapshot(snapshot)` behind a real press on "Share with MCP".
// settings-ui: the popup row is `mcpRow` (popup.shared.ts); it only needs a place.
import { MCP_RPC, MCP_SHARE, type McpStatus, type RoleSnapshot, toStatus } from "./messages";
export type { McpLogEntry, McpStatus, RoleSnapshot, SnapshotRole } from "./messages";

export const mcpSupported = (): boolean => !!chrome.runtime.getManifest().optional_permissions?.includes("nativeMessaging");

const DOWN = "The MCP helper is not installed or did not answer.";
async function ask(msg: object, refused: string): Promise<McpStatus> {
  if (!mcpSupported()) return { ok: false, error: "MCP is not available yet. Reopen the ROXTRA panel and try again." };
  try { return toStatus(await chrome.runtime.sendMessage(msg), refused); } catch { return { ok: false, error: DOWN }; }
}
/** From ROXTRA's own pages only. */
export const mcpCall = (op: "connect" | "status" | "disconnect"): Promise<McpStatus> => ask({ type: MCP_RPC, op }, "The MCP helper did not accept the request.");
/** Hand the report on two roles to the helper on this computer. Only from the Configure page of that same community, and only on a real press.
 *  Errors come back as fixed text that can be shown as it is. */
export const shareSnapshot = (snapshot: RoleSnapshot): Promise<McpStatus> => ask({ type: MCP_SHARE, snapshot }, "The MCP helper did not accept this report.");
