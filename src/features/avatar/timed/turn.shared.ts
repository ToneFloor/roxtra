// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (claim flow 201437-201516).
// One turn of the rotator. Every open tab wakes, one wears: the claim is taken in one step over all tabs. Once something is sent the turn is over,
// whatever comes back and also when the page goes away: a change that may have worked is never sent again. Until then it stays due.
import { passes } from "../../../core/again";
import { isRotationActive, isRotationDue, pickNextOutfitId, ROTATOR_CLAIM_WAIT_MS, rotatorAccountCheck, type RotatorState } from "../look/rotate";

export type TurnTools = {
  read(uid: number): Promise<RotatorState>;
  change(uid: number, change: (now: RotatorState) => Partial<RotatorState> | null): Promise<RotatorState>;
  /** Who Roblox says is signed in right now. null: nobody, or it can't say. */
  who(): Promise<number | null | undefined>;
  /** Reads the outfit and gives back how to wear it. `still` is asked right before the first request: until then nothing was sent. */
  outfit(id: number): Promise<{ name: string; wear(still: () => Promise<boolean>): Promise<boolean | "partly"> }>;
  sleep(ms: number): Promise<void>;
  now(): number;
  claim(): string;
};
/** An outfit without an answer this often in a row is passed over: it must not hold up the others. */
const TRIES = 5;
export async function takeTurn(uid: number, t: TurnTools): Promise<boolean> {
  const at = t.now(), claim = `${at} ${t.claim()}`;
  let lost = 0;
  const got = await t.change(uid, (s) => { lost = Number(s.claim) || 0; return isRotationDue(s, at) ? { claim } : null; });
  if (got.claim !== claim) return false; // not due, or another tab was first
  /** Ends the turn, unless Stop or another tab did. Without a `tried` it stays due. */
  const end = (p: Partial<RotatorState> = {}) => t.change(uid, (s) => (s.claim === claim ? { claim: null, ...p } : null));
  await t.sleep(ROTATOR_CLAIM_WAIT_MS);
  const mine = await t.read(uid), next = isRotationActive(mine) ? pickNextOutfitId(mine) : null;
  if (mine.claim !== claim) return false;
  if (next === null) { await end(); return false; }
  const who = rotatorAccountCheck(mine.userId, await t.who().catch(() => null));
  if (who === "stop") { await end({ enabled: false }); return false; }
  if (who === "wait") { await end(); return false; }
  let ok: boolean | "partly" = false, name: string | null = null, sent = false, no = false;
  const still = (s: RotatorState) => s.claim === claim && isRotationActive(s) && pickNextOutfitId(s) === next;
  /** "failed" with a name: some of it is on. */
  const tried = (lastResult: "worn" | "failed", lastOutfitName: string | null) => ({ lastRotatedAt: t.now(), lastOutfitId: next, lastOutfitName, lastResult });
  try {
    const o = await t.outfit(next);
    if (!still(await t.read(uid))) { await end(); return false; } // stopped or changed while we read
    name = o.name;
    // asked again there: Stop may come while it waits its turn. With the yes the worst is saved, because the page can go away from here on; `end` makes it better
    ok = await o.wear(async () => { const now = await t.change(uid, (s) => (still(s) ? tried("failed", name) : null)); return (sent = now.claim === claim && now.lastOutfitId === next); });
  } catch (e) {
    if ((e as Error).name === "AbortError") { await end(); return false; } // switched off while it read
    no = !passes(e);
  }
  if (!ok && !sent && !no && ++lost < TRIES) { await end({ claim: String(lost) }); return false; } // the count waits where the claim was: as a time it is long ago, so it stops nobody
  await end(tried(ok === true ? "worn" : "failed", ok ? name : null));
  return ok === true;
}
