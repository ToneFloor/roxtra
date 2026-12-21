// The tool groups, each a file of its own, loaded by its first call.
import { host, use } from "./host";
import type { Fetch } from "./roblox";
import { fail, type Obj, type Result } from "./value";

export type Run = (op: string, p: Obj, f: Fetch) => Promise<Result>;
type Group = () => Promise<{ run: Run; use: typeof use }>;
const later: Group = async () => ({ use, run: async () => fail("not_built", "This part of ROXTRA's remote control is not built yet.") });
const community: Group = () => import("../groups/community/community");
const economy: Group = () => import("../groups/economy/economy");
const create: Group = () => import("../groups/create/create");
const exp: Group = () => import("../groups/exp/exp");
const social: Group = () => import("../groups/social/social");
/** First part of an op -> its group. */
const GROUPS: Record<string, Group> = { roblox: community, group: community, apikeys: later, universes: later, users: later, dev: later, create, exp, ops: later, eco: economy, social };
export async function loadGroup(op: string): Promise<Run | null> {
  const area = op.slice(0, op.indexOf("."));
  if (!Object.hasOwn(GROUPS, area)) return null;
  const g = await GROUPS[area]!(); g.use(host());
  return g.run;
}
export async function loadPreview() { const g = await import("../groups/community/preview"); g.use(host()); return g.preview; }
