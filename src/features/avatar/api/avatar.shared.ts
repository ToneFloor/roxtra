// The viewer's own avatar for every feature of this area: one writer, one queue, one copy of the rules.
import type { Ctx } from "../../../core";
import { readOutfit, readOutfitPage, readRules, type Outfit, type OutfitRef } from "../look/read";
import { outfitDetailsUrl, outfitsUrl, RULES_URL, typeStep } from "../look/steps";
import type { AvatarType, Look, Rules } from "../look/types";
import { freshViewer, read, viewer, write, type Life } from "../net";
import { makeChanger } from "./change";
import { turn } from "./turn";

const seenBy = new Set<(look: Look) => void>();
/** `run` with what is worn after each change made here. Ends with `ctx`. */
export function onWorn(ctx: Ctx, run: (look: Look) => void): void { seenBy.add(run); ctx.undo(() => seenBy.delete(run)); }

const tell = (look: Look) => { for (const run of [...seenBy]) run(look); };
const changer = makeChanger({ read, write, viewer: freshViewer }, turn, tell);
export const { wornNow, readBack, preview, change } = changer;
let sentAt = 0;
/** What was kept of the outfits before our own last request is old. */
export const sinceSent = (ms: number) => Math.min(ms, Date.now() - sentAt);
/** Never rejects: when another change still runs or the worker is silent, nothing was sent. */
export const send: typeof changer.send = async (...a) => { const r = await changer.send(...a).catch((e: unknown) => ({ state: "refused" as const, why: e instanceof Error ? e.message : "Nothing was sent. Try again." })); if (r.state !== "refused") sentAt = Date.now(); return r; };
/** Only R6 or R15, nothing else. */
export async function setType(ctx: Life, as: number, t: AvatarType): ReturnType<typeof send> {
  const r = await send(ctx, as, () => Promise.resolve(typeStep(t)));
  if (r.state !== "refused") void readBack(ctx, (l) => l.type === t);
  return r;
}
export { viewer };

let latest: Rules | null = null;
/** avatar-rules. A failure is not kept: the next one asks again. */
export const getRules = async (ctx: Life): Promise<Rules> => latest ??= await read(ctx, RULES_URL, { parse: readRules, maxAge: 3_600_000, retry: false });
export const rulesNow = (): Rules | null => latest;

export const getOutfit = (ctx: Life, id: number, fresh = false): Promise<Outfit> => read(ctx, outfitDetailsUrl(id), { parse: (raw) => readOutfit(raw, id), maxAge: sinceSent(600_000), fresh, hidden: fresh, retry: false });
export const outfitPage = (ctx: Life, uid: number, token = ""): Promise<{ data: OutfitRef[]; next: string }> => read(ctx, outfitsUrl(uid, token), { parse: readOutfitPage, maxAge: sinceSent(300_000), retry: false });

// The rules come along, so a feature that shows or changes a look loads them once: import everything from this file.
export * from "../look/diff";
export * from "../look/plan";
export { COLOR_LABEL, colorList, groupAssets, lookToV2 } from "../look/groups";
export { normHex, readOutfitLook, UnreadableError, type Outfit, type OutfitRef } from "../look/read";
export { createOutfitStep, checkOutfitName, errorText, MAX_OUTFIT_NAME, overwriteOutfitStep, wearStep, type Step } from "../look/steps";
export * from "../look/types";
export { ALWAYS, SWITCHED, UNCHECKED, type Edit, type Outcome, type Preview } from "./change";
