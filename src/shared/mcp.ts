// MCP link (scripts/mcp.mjs): ROXTRA's worker holds one persistent native port to a local helper that an AI chat can reach.
// Chromium builds list nativeMessaging as an optional permission (build.mjs); it is asked for on the Connect MCP click.
// Firefox builds do not list it, so every MCP control stays hidden there. Pages never reach the helper: only the popup and the worker call it.
import { configureId, isConfigurePath, type RoleSnapshot } from "./groupadmin";

export const MCP_HOST = "com.roxtra.roles";
export const MCP_SHARE = "rx-mcp-share";
export const MCP_RPC = "rx-mcp";
export const MCP_PERM: chrome.permissions.Permissions = { permissions: ["nativeMessaging"] };
export const mcpSupported = () => !!chrome.runtime.getManifest().optional_permissions?.includes("nativeMessaging");

export type McpStatus = { ok: true; connected: boolean; hasReport: boolean; takenAt: string | null; live?: boolean } | { ok: false; error: string };
type Op = { op: "connect" | "status" | "disconnect" } | { op: "share"; snapshot: RoleSnapshot };

/** One request to the background bridge. Errors come back as fixed text; the helper's own words are never shown. */
export async function mcpCall(msg: Op): Promise<McpStatus> {
  if (!mcpSupported()) return { ok: false, error: "MCP is not available yet. Reopen the ROXTRA panel and try again." };
  try {
    const r = await chrome.runtime.sendMessage({ type: MCP_RPC, ...msg });
    if (r?.ok === true) return { ok: true, connected: r.connected === true, hasReport: r.hasReport === true, takenAt: typeof r.takenAt === "string" ? r.takenAt : null, live: r.live === true };
    if (typeof r?.error === "string" && r.error) return { ok: false, error: r.error };
    return { ok: false, error: msg.op === "share" ? "The MCP helper did not accept this report." : "The MCP helper did not accept the request." };
  } catch {
    return { ok: false, error: "The MCP helper is not installed or did not answer." };
  }
}

// ── Approval + activity log (worker: src/background/mcpApproval.ts; UI: popup + options/mcpApprove.html) ──
export const MCP_APPROVAL_KEY = "mcp.approval";
export const MCP_LOG_KEY = "mcp.log";
export const MCP_PENDING = "rx-mcp-pending"; // worker -> extension pages: the pending list changed
export type McpApproval = "ask" | "session" | "never";
export type McpChange = { field: string; from: unknown; to: unknown };
export type McpPending = {
  id: string; tool: string; op: string; target: string; createdAt: string; expiresAt: string; mode: McpApproval;
  /** params: the chat's exact parameters, in full (vault passphrase hidden). complete false: too large to show, so the
   *  worker refuses Approve. */
  preview: { title: string; target: string; changes: McpChange[]; request?: string; notes: string[]; undo: string; params?: string; complete?: boolean } | null;
};
export type McpLogEntry = { t: string; tool: string; target: string; result: "ok" | "error" | "denied" | "dry-run"; code?: string; approval: string; undo?: string; ms: number };

/** Popup / approval page -> worker: list pending approvals, approve or deny one. */
export async function mcpApprovals(msg: { op: "pending" } | { op: "decide"; id: string; allow: boolean } | { op: "mode"; mode: McpApproval } | { op: "clearLog" }): Promise<{ ok: boolean; pending?: McpPending[]; mode?: McpApproval }> {
  try {
    const r = await chrome.runtime.sendMessage({ type: MCP_RPC, ...msg });
    return { ok: r?.ok === true, ...(Array.isArray(r?.pending) ? { pending: r.pending as McpPending[] } : {}),
      ...(["ask", "session", "never"].includes(r?.mode) ? { mode: r.mode as McpApproval } : {}) };
  } catch { return { ok: false }; }
}

type Sender = { id?: string; frameId?: number; url?: string; tab?: unknown };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const posInt = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/** Worker gate for a share: our own content script, in the top frame of that community's Configure page, sending exactly
 *  { type, snapshot } with a snapshot for that community. Returns a fresh copy with only the known fields, or null.
 *  shortcut: shape check only; the helper re-validates in full (scripts/agent.mjs parseSnapshot). */
export function shareRequest(msg: unknown, sender: Sender, extId: string): RoleSnapshot | null {
  if (!isObj(msg) || msg.type !== MCP_SHARE || Object.keys(msg).length !== 2 || !isObj(msg.snapshot)) return null;
  if (sender.id !== extId || sender.frameId !== 0 || !sender.tab || !sender.url) return null;
  let u: URL; try { u = new URL(sender.url); } catch { return null; }
  const s = msg.snapshot;
  if (u.origin !== "https://www.roblox.com" || !isConfigurePath(u.pathname) || configureId(u.search) !== s.groupId) return null;
  if (s.kind !== "roxtra.roleCompare" || s.version !== 1 || typeof s.takenAt !== "string" || !posInt(s.groupId) || !posInt(s.viewerId) || !posInt(s.from) || !posInt(s.to)) return null;
  if (!Array.isArray(s.roles) || s.roles.length !== 2) return null;
  const roles = s.roles.map((r: unknown) => {
    if (!isObj(r) || !posInt(r.id) || typeof r.name !== "string" || !Number.isInteger(r.rank)) return null;
    const p = r.permissions;
    if (p !== null && (!isObj(p) || Object.keys(p).length > 500 || Object.values(p).some((v) => typeof v !== "boolean"))) return null;
    return { id: r.id, name: r.name, rank: r.rank as number, permissions: p === null ? null : { ...(p as Record<string, boolean>) } };
  });
  if (roles.includes(null)) return null;
  const out = { kind: s.kind, version: 1, takenAt: s.takenAt, groupId: s.groupId, viewerId: s.viewerId, from: s.from, to: s.to, roles } as RoleSnapshot;
  return JSON.stringify(out).length <= 1_000_000 ? out : null;
}
