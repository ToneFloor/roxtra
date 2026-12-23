// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (claim flow 201437-201516).
// One turn of the rotator. Every open tab wakes, one wears: the claim is taken in one step over all tabs. Whatever goes wrong, the turn is
// over and the next one comes at its time: a change that may have worked is never sent again.
import { isRotationActive, isRotationDue, pickNextOutfitId, ROTATOR_CLAIM_WAIT_MS, rotatorAccountCheck, type RotatorState } from "../look/rotate";

export type TurnTools = {
  read(uid: number): Promise<RotatorState>;
  change(uid: number, change: (now: RotatorState) => Partial<RotatorState> | null): Promise<RotatorState>;
  /** Who Roblox says is signed in right now. null: nobody, or it can't say. */
  who(): Promise<number | null | undefined>;
  /** Reads the outfit and gives back how to wear it. */
  outfit(id: number): Promise<{ name: string; wear(still: () => Promise<boolean>): Promise<boolean | "partly"> }>;
  sleep(ms: number): Promise<void>;
  now(): number;
  claim(): string;
};
export async function takeTurn(uid: number, t: TurnTools): Promise<boolean> {
  const claim = t.claim(), at = t.now();
  let before = 0;
  const got = await t.change(uid, (s) => { before = s.lastRotatedAt; return isRotationDue(s, at) ? { lastRotatedAt: at, claim } : null; });
  if (got.claim !== claim) return false; // not due, or another tab was first
  /** Ends the turn, unless Stop or another tab did. `again`: nothing was tried, so it is due again. */
  const end = (p: Partial<RotatorState>, again = false) => t.change(uid, (s) => (s.claim === claim ? { ...p, claim: null, ...(again ? { lastRotatedAt: before } : {}) } : null));
  await t.sleep(ROTATOR_CLAIM_WAIT_MS);
  const mine = await t.read(uid), next = isRotationActive(mine) ? pickNextOutfitId(mine) : null;
  if (mine.claim !== claim) return false;
  if (next === null) { await end({}, true); return false; }
  const who = rotatorAccountCheck(mine.userId, await t.who().catch(() => null));
  if (who === "stop") { await end({ enabled: false }); return false; }
  if (who === "wait") { await end({}, true); return false; }
  let ok: boolean | "partly" = false, name: string | null = null;
  try {
    const still = async () => { const s = await t.read(uid); return s.claim === claim && isRotationActive(s) && pickNextOutfitId(s) === next; };
    const o = await t.outfit(next);
    if (!await still()) { await end({}, true); return false; } // stopped or changed while we read
    name = o.name;
    ok = await o.wear(still); // asked again there: Stop may come while it waits its turn
  } catch { ok = false; }
  await end({ lastOutfitId: next, lastOutfitName: ok ? name : null, lastResult: ok === true ? "worn" : "failed" }); // failed with a name: some of it is on
  return ok === true;
}
