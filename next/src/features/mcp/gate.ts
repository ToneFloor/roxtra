// The always loaded part: it knows when the rest is needed. Not connected and nothing asked: nothing of MCP is loaded.
import { MCP_RPC, MCP_SHARE, type McpStatus, shareRequest } from "./messages";
import { isObj } from "./worker/value";

const bridge = () => import("./worker/bridge");
const REFUSED: McpStatus = { ok: false, error: "The MCP helper did not accept the request." };
type Sender = chrome.runtime.MessageSender;

/** null: not for us. */
export function mcpMessage(m: unknown, sender: Sender): Promise<McpStatus | { ok: boolean }> | null {
  if (!isObj(m) || sender.id !== chrome.runtime.id) return isObj(m) && m.type === MCP_SHARE ? shareFrom(m, sender) : null;
  if (m.type === MCP_SHARE) return shareFrom(m, sender);
  if (m.type !== MCP_RPC) return null;
  switch (m.op) {
    case "connect": return bridge().then((b) => b.connect());
    case "status": return bridge().then((b) => b.status());
    case "disconnect": return bridge().then((b) => b.disconnect());
    case "share": return shareFrom({ type: MCP_SHARE, snapshot: m.snapshot }, sender);
    case "clearLog": // our own pages only, never a page script
      return sender.url?.startsWith(chrome.runtime.getURL("options/")) ? import("./worker/log").then(async (l) => { await l.clearLog(); return { ok: true }; }) : Promise.resolve({ ok: false });
    default: return Promise.resolve(REFUSED);
  }
}
const shareFrom = async (m: unknown, sender: Sender): Promise<McpStatus> => (await bridge()).share(shareRequest(m, sender, chrome.runtime.id));

/** Browser start and install or update. */
export async function mcpStart(): Promise<void> {
  if ((await chrome.storage.local.get("mcp.connected"))["mcp.connected"] === true) await (await bridge()).status();
}
/** 0.6.5 and earlier kept an approval mode. Nothing reads it any more. */
export const mcpInstalled = async (): Promise<void> => { await Promise.allSettled([chrome.storage.local, chrome.storage.session].map(async (a) => a.remove("mcp.approval"))); };
export async function mcpPermission(granted: boolean, p: chrome.permissions.Permissions): Promise<void> {
  if (!p.permissions?.includes("nativeMessaging")) return;
  const b = await bridge();
  if (granted) await b.connect(); else await b.revoked();
}
