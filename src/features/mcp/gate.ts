// The always loaded part: it knows when the rest is needed. Not connected and nothing asked: nothing else of MCP is loaded.
import { accountsForMcp } from "./areas";
import { MCP_AGAIN, MCP_RPC, MCP_SHARE, type McpStatus } from "./messages";
import { isObj } from "./worker/value";

type Bridge = typeof import("./worker/bridge");
let loaded: Bridge | null = null, loading: Promise<Bridge> | null = null;
/** One start for everybody who asks at once. A load that failed is tried again by the next one. */
const bridge = (): Promise<Bridge> => loading ??= import("./worker/bridge").then(async (b) => { await b.begin(accountsForMcp); return loaded = b; }).catch((e: unknown) => { loading = null; throw e; });
const REFUSED: McpStatus = { ok: false, error: "The MCP helper did not accept the request." };
const DONE: McpStatus = { ok: true, connected: false, hasReport: false, takenAt: null };
type Sender = chrome.runtime.MessageSender;

/** null: not for us. Who may ask is checked here too, not only by core. */
export function mcpMessage(m: unknown, sender: Sender): Promise<McpStatus> | null {
  if (!isObj(m)) return null;
  if (m.type === MCP_SHARE) return shareFrom(m, sender);
  if (m.type !== MCP_RPC || sender.id !== chrome.runtime.id) return null;
  switch (m.op) {
    case "connect": return bridge().then((b) => b.connect());
    case "status": return bridge().then((b) => b.status());
    case "disconnect": return bridge().then((b) => b.disconnect());
    case "share": return shareFrom({ type: MCP_SHARE, snapshot: m.snapshot }, sender);
    case "clearLog": // our own pages only, never a page script
      return sender.url?.startsWith(chrome.runtime.getURL("options/")) ? bridge().then(async (b) => { await b.clearLog(); return DONE; }) : Promise.resolve({ ok: false } as McpStatus);
    default: return Promise.resolve(REFUSED);
  }
}
const shareFrom = async (m: unknown, sender: Sender): Promise<McpStatus> => (await bridge()).shareFrom(m, sender);

/** Browser start, install or update, and after the helper went away by itself: asked again after a minute, then every five, until it answers or the
 *  user disconnects. */
export async function mcpStart(): Promise<void> {
  if ((await chrome.storage.local.get("mcp.connected"))["mcp.connected"] === true && !(await (await bridge()).status()).ok) await chrome.alarms?.create(MCP_AGAIN, { delayInMinutes: 5 });
}
/** 0.6.5 and earlier kept an approval mode. Nothing reads it any more. */
export const mcpInstalled = async (): Promise<void> => { await Promise.allSettled([chrome.storage.local, chrome.storage.session].map(async (a) => a.remove("mcp.approval"))); };
export async function mcpPermission(granted: boolean, p: chrome.permissions.Permissions): Promise<void> {
  if (!p.permissions?.includes("nativeMessaging")) return;
  const b = await bridge();
  if (granted) await b.connect(); else await b.revoked();
}
/** The updater waits while a call runs, and for a minute after it. */
export const mcpBusy = (): boolean => loaded?.mcpBusy() ?? false;
