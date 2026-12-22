// Which presses may start Roblox. Apart from the launcher and the notice, so it can be tested without a browser.
import type { LaunchOptions, LaunchResult } from "./launcher";
import { validTarget, type JoinTarget } from "./uri";
import type { LaunchNotice } from "./words";

/** duplicate: the same target a moment ago. */
export type JoinResult = LaunchResult | "duplicate";
export interface JoinOptions {
  /** The press that asked for it. "kit": a callback of a kit control, which already checked the press. "armed": Queue to join only. */
  press: Event | "kit" | "armed";
  /** What the notice says. null: no notice. */
  notice?: LaunchNotice | ((t: JoinTarget) => LaunchNotice) | null;
  /** When the press happened, if some code had to load since. */
  started?: number;
  /** Instead of the roblox:// link, when Roblox gives no login ticket. */
  fallback?(t: JoinTarget): void;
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
  let last = { key: "", at: -Infinity };
  return async function join(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: JoinOptions): Promise<JoinResult> {
    if (typeof o.press !== "string" && !o.press.isTrusted) return "none"; // a page script pressed it
    let goes: JoinTarget | null = null, twice = false;
    const check = (t: JoinTarget | null): JoinTarget | null => {
      if (!validTarget(t)) return null;
      const key = JSON.stringify(t);
      twice = last.key === key && now() - last.at < AGAIN_MS;
      if (twice) return null;
      last = { key, at: now() }; goes = t;
      if (o.notice) showLaunch(typeof o.notice === "function" ? o.notice(t) : o.notice, t);
      return t;
    };
    const first = target && "then" in target ? Promise.resolve(target).then(check, () => null) : check(target);
    if (!first) return twice ? "duplicate" : "none";
    const r = await launch(first, { started: o.started, fallback: o.fallback, armed: o.press === "armed" }), t = goes as JoinTarget | null;
    if (twice) return "duplicate";
    if (r === "late" && t) { last = { key: "", at: -Infinity }; showLate(() => void join(t, { ...o, press: "kit", started: Date.now() })); }
    return r;
  };
}
