import { launch, type LaunchResult } from "./launcher";
import { showLate, showLaunch, type LaunchNotice } from "./notice";
import { validTarget, type JoinTarget } from "./uri";

export type JoinResult = LaunchResult | "duplicate";
export interface JoinOptions {
  /** The press that asked for it. "kit": a callback of a kit control, which already checked the press. "armed": Queue to join only. */
  press: Event | "kit" | "armed";
  /** What the notice says. null: no notice. */
  notice?: LaunchNotice | ((t: JoinTarget) => LaunchNotice) | null;
  /** Instead of the roblox:// link, when Roblox gives no login ticket. */
  fallback?(t: JoinTarget): void;
}
const AGAIN_MS = 2000;
let last = { key: "", at: -AGAIN_MS };

/** Start Roblox. Call it inside the press itself, never after an `await`: a server that still has to be looked up goes in as a promise.
 *  The same target twice within 2 seconds starts once. */
export async function join(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: JoinOptions): Promise<JoinResult> {
  if (o.press instanceof Event && !o.press.isTrusted) return "none"; // a page script pressed it
  let known: JoinTarget | null = null, twice = false;
  const check = (t: JoinTarget | null): JoinTarget | null => {
    if (!validTarget(t)) return null;
    const key = JSON.stringify(t), now = performance.now();
    twice = last.key === key && now - last.at < AGAIN_MS;
    if (twice) return null;
    last = { key, at: now }; known = t;
    if (o.notice) showLaunch(typeof o.notice === "function" ? o.notice(t) : o.notice);
    return t;
  };
  const now = target && "then" in target ? Promise.resolve(target).then(check, () => null) : check(target);
  if (!now) return twice ? "duplicate" : "none";
  const r = await launch(now, { fallback: o.fallback, armed: o.press === "armed" });
  if (twice) return "duplicate";
  if (r === "late" && known) { const t = known; last = { key: "", at: -AGAIN_MS }; showLate(() => void join(t, { ...o, press: "kit" })); }
  return r;
}
