// roxtra_group_create_role. It costs Robux, so it goes through the payment record: a try without an answer is settled by reading the roles.
import type { Job } from "../../../catalog-buying/public.worker.shared";
import { type Fetch, request } from "../../worker/roblox";
import { priceGuard, priorSpend, type Spend, spend } from "../../worker/spend";
import { bad, isObj, type Obj, ok, type Result } from "../../worker/value";
import { visibility } from "./index";

/** After this long without the role in the list, the first try did not go through. */
const SETTLED_MS = 30_000;
const G = "https://groups.roblox.com/v1/groups";

/** What a new role costs right now, or null when Roblox does not say. */
export async function roleCost(f: Fetch): Promise<number | null> {
  const r = await request(`${G}/configuration/metadata`, {}, f), c = r.ok && isObj(r.data) ? r.data.roleConfiguration : null;
  return isObj(c) && typeof c.cost === "number" ? c.cost : null;
}
export function roleSpend(groupId: number, name: string, rank: number): Spend {
  return { uid: 0, kind: "role_create", target: `${groupId} ${name.trim()} rank ${rank}`, noForce: true,
    check: "The role is not in the community's role list yet. Wait half a minute and call again: the list is read first, and a new role is only created when this one is not there.", ids: { groupId, name: name.trim(), rank } };
}
/** The role itself = it went through. Not in a readable list after half a minute = it did not. Anything else: unknown. */
export const settleRole = (groupId: number, name: string, rank: number, f: Fetch) => async (job: Job): Promise<Obj | null | false> => {
  const r = await request(`${G}/${groupId}/roles`, {}, f);
  if (!r.ok || !isObj(r.data) || !Array.isArray(r.data.roles)) return null;
  const role = (r.data.roles as unknown[]).find((x) => isObj(x) && x.rank === rank && typeof x.name === "string" && x.name.trim() === name.trim());
  return role ? { role } : Date.now() - job.at > SETTLED_MS ? false : null;
};

export async function createRole(groupId: number, p: Obj, f: Fetch): Promise<Result> {
  const name = typeof p.name === "string" ? p.name : "", rank = typeof p.rank === "string" && p.rank.trim() ? Number(p.rank) : p.rank;
  if (!name.trim()) return bad("name is required.");
  if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > 254) return bad("rank must be an integer between 1 and 254.");
  const s = roleSpend(groupId, name, rank), prior = await priorSpend(s, {}, settleRole(groupId, name, rank, f));
  if (prior) return prior;
  if (p.expectedPrice !== undefined) { const g = priceGuard(await roleCost(f), p.expectedPrice, "role price"); if (g) return g; }
  const body = { name, description: typeof p.description === "string" ? p.description : "", rank, usingGroupFunds: p.usingGroupFunds === true, isPrivate: p.hidden };
  const x = await spend({ ...s, quote: p.expectedPrice }, {}, () => request(`${G}/${groupId}/rolesets/create`, { method: "POST", body }, f));
  if (!x.ok) return x;
  return visibility(x.r.data, p.hidden) ?? ok({ role: x.r.data, ...(p.hidden === true ? { hiddenApplied: true, hiddenStatus: x.r.status } : {}) });
}
