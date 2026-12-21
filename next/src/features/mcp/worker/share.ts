// Which shared role report is accepted. Loaded with the bridge, not at every worker start.
import { MCP_SHARE, type RoleSnapshot, type SnapshotRole } from "../messages";
import { isObj, posInt } from "./value";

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
