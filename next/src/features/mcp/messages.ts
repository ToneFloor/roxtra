// Names and shapes both sides of the bridge use. The strings are frozen: the installed helper and 0.8.0's stored data know them.
import { message } from "../../core/messages";
import { isObj, posInt } from "./worker/value";

export const MCP_HOST = "com.roxtra.roles";
export const MCP_SHARE = "rx-mcp-share";
export const MCP_RPC = "rx-mcp";
export const MCP_LOG_KEY = "mcp.log";
export const MCP_PERM: chrome.permissions.Permissions = { permissions: ["nativeMessaging"] };

export type McpStatus = { ok: true; connected: boolean; hasReport: boolean; takenAt: string | null; live?: boolean } | { ok: false; error: string };
export type McpLogEntry = { t: string; tool: string; target: string; result: "ok" | "error" | "dry-run"; code?: string; undo?: string; ms: number };
export type SnapshotRole = { id: number; name: string; rank: number; permissions: Record<string, boolean> | null };
/** Two roles of one community as one person sees them. null permissions: Roblox did not show them. */
export type RoleSnapshot = { kind: "roxtra.roleCompare"; version: 1; takenAt: string; groupId: number; viewerId: number; from: number; to: number; roles: [SnapshotRole, SnapshotRole] };

/** Only known fields of an answer; `refused` when it has no words of its own. */
export function toStatus(r: unknown, refused: string): McpStatus {
  if (!isObj(r) || r.ok !== true) return { ok: false, error: isObj(r) && typeof r.error === "string" && r.error ? r.error : refused };
  return { ok: true, connected: r.connected === true, hasReport: r.hasReport === true, takenAt: typeof r.takenAt === "string" ? r.takenAt : null, live: r.live === true };
}

/** From our own pages. clearLog empties the activity list. */
export const mcpAsk = /* @__PURE__ */ message<{ op: "connect" | "status" | "disconnect" | "clearLog" }, McpStatus>(MCP_RPC, { from: "extension", input: (v) => isObj(v) && typeof v.op === "string" ? v as never : null });
/** From our script on a community's Configure page. shareRequest() below checks the page and the report. */
export const mcpShare = /* @__PURE__ */ message<{ snapshot: RoleSnapshot }, McpStatus>(MCP_SHARE, { from: "roblox", input: (v) => isObj(v) ? v as never : null, limit: [5, 2_000] });

type Sender = { id?: string; frameId?: number; url?: string; tab?: unknown };
const CONFIGURE = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:groups|communities)\/configure\/?$/i;
const id = (v: unknown): v is number => typeof v === "number" && posInt(v) !== null;

function role(r: unknown): SnapshotRole | null {
  if (!isObj(r) || !id(r.id) || typeof r.name !== "string" || !Number.isInteger(r.rank)) return null;
  const p = r.permissions;
  if (p !== null && (!isObj(p) || Object.keys(p).length > 500 || Object.values(p).some((v) => typeof v !== "boolean"))) return null;
  return { id: r.id, name: r.name, rank: r.rank as number, permissions: p === null ? null : { ...p as Record<string, boolean> } };
}
/** A share is taken only from our own script, in the top frame of that community's Configure page, as exactly { type, snapshot }.
 *  The result is a fresh copy with known fields only. The helper checks it again in full (agent.mjs). */
export function shareRequest(msg: unknown, sender: Sender, extId: string): RoleSnapshot | null {
  if (!isObj(msg) || msg.type !== MCP_SHARE || Object.keys(msg).length !== 2 || !isObj(msg.snapshot)) return null;
  if (sender.id !== extId || sender.frameId !== 0 || !sender.tab || !sender.url || !URL.canParse(sender.url)) return null;
  const at = new URL(sender.url), s = msg.snapshot;
  if (at.origin !== "https://www.roblox.com" || !CONFIGURE.test(at.pathname) || !id(s.groupId) || posInt(at.searchParams.get("id")) !== s.groupId) return null;
  if (s.kind !== "roxtra.roleCompare" || s.version !== 1 || typeof s.takenAt !== "string" || !id(s.viewerId) || !id(s.from) || !id(s.to)) return null;
  if (!Array.isArray(s.roles) || s.roles.length !== 2) return null;
  const a = role(s.roles[0]), b = role(s.roles[1]);
  if (!a || !b) return null;
  const out: RoleSnapshot = { kind: s.kind, version: 1, takenAt: s.takenAt, groupId: s.groupId, viewerId: s.viewerId, from: s.from, to: s.to, roles: [a, b] };
  return JSON.stringify(out).length <= 1_000_000 ? out : null;
}
