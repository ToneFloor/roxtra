// Names and shapes both sides of the bridge use. The strings are frozen: the installed helper and 0.8.0's stored data know them.
import { message } from "../../core/messages";
import { isObj } from "./worker/value";

export const MCP_HOST = "com.roxtra.roles";
export const MCP_SHARE = "rx-mcp-share";
export const MCP_AGAIN = "mcp.again"; // an alarm
export const MCP_RPC = "rx-mcp";
export const MCP_LOG_KEY = "mcp.log";
export const MCP_PERM: chrome.permissions.Permissions = { permissions: ["nativeMessaging"] };

export type McpStatus = { ok: true; connected: boolean; hasReport: boolean; takenAt: string | null; live?: boolean; /** Who the owner shares the account with, when there is anybody. */ guests?: string[] } | { ok: false; error: string; /** The helper is away, and is asked again by itself until the user disconnects. */ waiting?: true };
export type McpLogEntry = { t: string; tool: string; target: string; result: "ok" | "error" | "dry-run"; code?: string; undo?: string; ms: number; /** Who, when it was not the owner. */ guest?: string };
export type SnapshotRole = { id: number; name: string; rank: number; permissions: Record<string, boolean> | null };
/** Two roles of one community as one person sees them. null permissions: Roblox did not show them. */
export type RoleSnapshot = { kind: "roxtra.roleCompare"; version: 1; takenAt: string; groupId: number; viewerId: number; from: number; to: number; roles: [SnapshotRole, SnapshotRole] };

export const guestsOf = (r: Record<string, unknown>): { guests?: string[] } => Array.isArray(r.guests) && r.guests.length ? { guests: r.guests.filter((g): g is string => typeof g === "string").map((g) => g.slice(0, 32)) } : {};
/** Only known fields of an answer; `refused` when it has no words of its own. */
export function toStatus(r: unknown, refused: string): McpStatus {
  if (!isObj(r) || r.ok !== true) return { ok: false, error: isObj(r) && typeof r.error === "string" && r.error ? r.error : refused, ...(isObj(r) && r.waiting === true ? { waiting: true } : {}) };
  return { ok: true, connected: r.connected === true, hasReport: r.hasReport === true, takenAt: typeof r.takenAt === "string" ? r.takenAt : null, live: r.live === true, ...guestsOf(r) };
}

/** From our own pages. clearLog empties the activity list. */
export const mcpAsk = /* @__PURE__ */ message<{ op: "connect" | "status" | "disconnect" | "clearLog" }, McpStatus>(MCP_RPC, { from: "extension", input: (v) => isObj(v) && typeof v.op === "string" ? v as never : null });
/** From our script on a community's Configure page. worker/share.ts checks the page and the report. */
export const mcpShare = /* @__PURE__ */ message<{ snapshot: RoleSnapshot }, McpStatus>(MCP_SHARE, { from: "roblox", input: (v) => isObj(v) ? v as never : null, limit: [5, 2_000] });
