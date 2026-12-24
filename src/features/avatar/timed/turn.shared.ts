// One turn of the outfit rotator. Every open tab wakes, one may wear, and nothing is sent twice. Page, network and storage come in as tools.
import { passes } from "../../../core/again";
import { isRotationActive, isRotationDue, pickNextOutfitId, ROTATOR_CLAIM_WAIT_MS, rotatorAccountCheck, type RotatorState } from "../look/rotate";

export type TurnTools = {
  read(uid: number): Promise<RotatorState>;
  /** One step over all tabs: `fn` gets what is saved now and gives what to change, or null. It may run twice. Gives the state after it. */
  change(uid: number, fn: (now: RotatorState) => Partial<RotatorState> | null): Promise<RotatorState>;
  /** The account Roblox reports now. null or undefined: nobody, or not known. */
  who(): Promise<number | null | undefined>;
  /** `wear` asks `still` right before its first request and sends nothing on a no. */
  outfit(id: number): Promise<{ name: string; wear(still: () => Promise<boolean>): Promise<boolean | "partly"> }>;
  sleep(ms: number): Promise<void>;
  now(): number;
  /** A random name for this turn, without spaces. */
  claim(): string;
};
/** So many turns lost in a row, a good minute, and the outfit is passed over: it must not hold up the others. */
const TRIES = 5;

/** true only when the whole outfit is on. */
export async function takeTurn(uid: number, t: TurnTools): Promise<boolean> {
  const mine = `${t.now()} ${t.claim()}`;
  let lost = 0, id: number | null = null, sent = false, changed = false;
  const got = await t.change(uid, (s) => {
    if (!isRotationDue(s, t.now())) return null;
    lost = /^\d{1,3}$/.test(s.claim ?? "") ? Number(s.claim) : 0;
    return { claim: mine };
  });
  if (got.claim !== mine) return false;

  const over = (lastResult: "worn" | "failed", lastOutfitName: string | null): Partial<RotatorState> => ({ lastRotatedAt: t.now(), lastOutfitId: id, lastOutfitName, lastResult });
  /** Nothing was sent: the same outfit stays due. */
  const again = (): Partial<RotatorState> => (++lost < TRIES ? { claim: String(lost) } : over("failed", null));
  const ours = (s: RotatorState) => s.claim === mine && isRotationActive(s) && pickNextOutfitId(s) === id;
  /** What to save at the end. {}: only the claim goes. */
  const run = async (): Promise<Partial<RotatorState>> => {
    await t.sleep(ROTATOR_CLAIM_WAIT_MS);
    const s = await t.read(uid);
    if (s.claim !== mine) return {};
    const who = rotatorAccountCheck(s.userId, await t.who().catch(() => null));
    if (who !== "go") return who === "stop" ? { enabled: false } : {};
    id = pickNextOutfitId(s);
    if (id === null) return {};
    const { name, wear } = await t.outfit(id);
    if (!ours(await t.read(uid))) return {};
    const on = await wear(async () => {
      let yes = false;
      // the worst that can come of it is saved with the yes: this page may be gone before the answer
      await t.change(uid, (now) => { yes = ours(now); return yes ? over("failed", name) : null; });
      if (yes) sent = true; else changed = true;
      return yes;
    });
    return on ? over(on === true ? "worn" : "failed", name) : sent ? over("failed", null) : changed ? {} : again();
  };
  const end = await run().catch((e: unknown): Partial<RotatorState> => {
    if (sent) return over("failed", null);
    if (id === null || changed || (e as { name?: string } | null)?.name === "AbortError") return {}; // not the outfit's fault, or left on purpose
    return passes(e) ? again() : over("failed", null);
  });
  await t.change(uid, (s) => (s.claim === mine ? { claim: null, ...end } : null)); // a Stop or another tab in between is never written over
  return end.lastResult === "worn";
}
