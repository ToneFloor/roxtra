// What a settings file may change. It can come from anyone, so it never switches on something that acts on the account, runs in the background
// or starts Roblox, never weakens a safety prompt, and never changes Custom CSS by itself.
import { RISK, SAFETY, SWITCHES } from "rx:limits";
import { VALUES } from "rx:settings";
import { CSS_ID, foldMerged, validValue } from "./rules";
import { defaultOf, type Stored } from "./store";

export const FRIEND_DATA_KEY = "roxtra.friendData"; // a section of the file, not a setting
export type ImportPlan = {
  /** Save these with saveSettings(apply, expected). */
  readonly apply: Stored; readonly expected: Stored;
  /** Left alone because the settings panel on roblox.com can't change what acts on the account. */
  readonly skippedActions: boolean;
  /** Settings with a risk the file wanted on. */
  readonly blocked: readonly string[];
  /** Safety settings the file wanted weaker. */
  readonly kept: readonly string[];
  /** CSS in the file, to show and apply only on a click. */
  readonly css: string | null;
  /** Accepted values, including those already set. `ignored`: unknown ids and wrong values. */
  readonly imported: number; readonly ignored: number;
};
/** `current`: what is stored. `embedded`: the panel on roblox.com. */
export function planImport(file: unknown, current: Stored, embedded = false): ImportPlan {
  const data = file && typeof file === "object" && !Array.isArray(file) ? file as Stored : {}, folded = foldMerged(data);
  const apply: Stored = {}, expected: Stored = {}, blocked: string[] = [], kept: string[] = [];
  let css: string | null = null, imported = 0, known = 0, skippedActions = false;
  for (const id of [...Object.keys(VALUES), ...SWITCHES]) {
    const v = Object.hasOwn(folded, id) ? folded[id] : undefined, start = defaultOf(id), now = current[id] ?? start, risk = RISK[id], safety = SAFETY[id];
    if (!validValue(id, v)) continue;
    known++;
    if (embedded && risk === "acts-on-account") skippedActions = true;
    else if (id === CSS_ID) { if (typeof v === "string" && v.trim() && v !== now) css = v; }
    else if (safety) {
      if (safety === "keep-on" ? v !== true : !(typeof v === "number" && typeof now === "number" && v <= now)) { if (v !== now) kept.push(id); continue; }
      imported++;
      if (v === now) continue;
      if (safety === "keep-low") expected[id] = now; // the limit this was checked against must still be the limit when it is saved
      apply[id] = v;
    } else if (risk && typeof start !== "boolean") {
      if (v === start) { apply[id] = v; imported++; } else if (v !== now) blocked.push(id);
    } else if (risk) {
      // never writes true, even to keep something on: another tab may just have switched it off
      if (start === true && v === true && current[id] === true) continue;
      apply[id] = false;
      if (v === true) blocked.push(id); else imported++;
    } else { imported++; if (v !== now) apply[id] = v; } // storing what is set already would freeze today's default for this user
  }
  const all = Object.keys(data).filter((k) => k !== FRIEND_DATA_KEY).length;
  return { apply, expected, skippedActions, blocked, kept, css, imported, ignored: Math.max(0, all - known) };
}
