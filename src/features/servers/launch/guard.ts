// Which presses may start Roblox. Apart from the launcher and the notice, so it can be tested without a browser.
import type { LaunchOptions, LaunchResult } from "./launcher";
import { validTarget, type JoinTarget } from "./uri";
import type { LaunchNotice } from "./words";

/** duplicate: the same target a moment ago, or a newer press took its place. */
export type JoinResult = LaunchResult | "duplicate";
export interface JoinOptions {
  /** The press that asked for it. "kit": a callback of a kit control, which already checked the press. */
  press: Event | "kit";
  /** What the notice says. null: no notice. */
  notice?: LaunchNotice | ((t: JoinTarget) => LaunchNotice) | null;
  /** When the press happened, if some code had to load since. */
  started?: number;
  /** Instead of the roblox:// link, when Roblox gives no login ticket. */
  fallback?(t: JoinTarget): void;
  /** The link was opened, maybe only after "Join now". */
  opened?(t: JoinTarget): void;
}
type Deps = {
  launch(target: Promise<JoinTarget | null> | JoinTarget, o: LaunchOptions): Promise<LaunchResult>;
  showLaunch(l: LaunchNotice, t: JoinTarget): void;
  /** The click has expired: offer a new one. */
  showLate(again: () => void): void;
  now?(): number;
};
export const AGAIN_MS = 2000;

export function createJoin({ launch, showLaunch, showLate, now = () => performance.now() }: Deps) {
  let newest = { key: "" }, last = { key: "", at: -Infinity }; // the one press that may still open a link, with where it goes once that is known; and what opened last
  return async function join(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: JoinOptions): Promise<JoinResult> {
    if (typeof o.press !== "string" && !o.press.isTrusted) return "none"; // a page script pressed it
    const me = { key: "" }, looksUp = !!target && "then" in target;
    let goes: JoinTarget | null = null, at = 0, out = false;
    if (looksUp) newest = me; // from the press on, not from the answer: a slow lookup never opens over a later press
    const check = (t: JoinTarget | null): JoinTarget | null => {
      if (!validTarget(t)) return null;
      const key = JSON.stringify(t);
      at = now();
      out = (looksUp ? newest !== me : newest.key === key) || (last.key === key && at - last.at < AGAIN_MS);
      if (out) return null;
      newest = me; me.key = key; goes = t;
      if (o.notice) showLaunch(typeof o.notice === "function" ? o.notice(t) : o.notice, t);
      return t;
    };
    const first = target && "then" in target ? Promise.resolve(target).then(check, () => null) : check(target);
    if (!first) return out ? "duplicate" : "none";
    const r = await launch(first, { started: o.started, fallback: o.fallback, may: () => !(out = newest !== me) }).finally(() => { me.key = ""; }), t = goes as JoinTarget | null;
    if (out) return "duplicate";
    if (r === "late" && t) showLate(() => void join(t, { ...o, press: "kit", started: Date.now() }));
    else if (r !== "none" && t) { last = { key: JSON.stringify(t), at }; o.opened?.(t); }
    return r;
  };
}
