// The tool groups, each loaded by its first call. When core's loadWorkerPart lands, only this file changes.
import type { Fetch } from "./roblox";
import { fail, type Obj, type Result } from "./value";

export type Run = (op: string, p: Obj, f: Fetch) => Promise<Result>;
type Group = () => Promise<{ run: Run }>;
const later: Group = async () => ({ run: async () => fail("not_built", "This part of ROXTRA's remote control is not built yet.") });
const community: Group = () => import("../groups/community");
/** First part of an op -> its group. */
const GROUPS: Record<string, Group> = { roblox: community, group: community, apikeys: later, universes: later, users: later, dev: later, create: later, exp: later, ops: later, eco: later, social: later };
export const loadGroup = async (op: string): Promise<Run | null> => {
  const area = op.slice(0, op.indexOf("."));
  return Object.hasOwn(GROUPS, area) ? (await GROUPS[area]!()).run : null;
};
export const loadPreview = async () => (await import("../groups/community/preview")).preview;
