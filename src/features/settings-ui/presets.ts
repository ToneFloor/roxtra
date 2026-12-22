// Recommended and Minimal. Pure. A preset sets switches only and never turns on what acts on the account, runs in the background or starts
// Roblox. It leaves alone: the account switcher, the safety questions, and switches that hang on a choice (Streamer mode's own parts).
import type { SettingDef } from "../../core/settings/types";
import type { Value, Values } from "./model";

export type PresetName = "recommended" | "minimal";
type P = Pick<SettingDef, "id" | "type" | "default" | "parent" | "parentValue" | "risk" | "safety">;
const EXTRA = ["ui.hideUpsells"];
/** With the switches below them that are on by default. */
const MINIMAL = ["peek.enabled", "search.enabled", "ui.hideAds", "perf.skipOffscreen", "settings.inRoblox"];

export function presetTarget(opts: readonly P[], name: PresetName): Record<string, boolean> {
  const map = new Map(opts.map((o) => [o.id, o])), out: Record<string, boolean> = {};
  const kept = (o: P | undefined, n = 0): boolean => !!o && n < 8 && (MINIMAL.includes(o.id) || (!!o.parent && kept(map.get(o.parent), n + 1)));
  for (const o of opts) {
    if (o.type !== "toggle" || o.parentValue != null || o.safety || o.id === "accounts.enabled") continue;
    out[o.id] = !o.risk && (name === "recommended" ? o.default === true || EXTRA.includes(o.id) : MINIMAL.includes(o.id) || (o.default === true && kept(o)));
  }
  return out;
}
/** Only what differs from now. */
export const presetPatch = (opts: readonly P[], name: PresetName, cur: Values): Record<string, Value> =>
  Object.fromEntries(Object.entries(presetTarget(opts, name)).filter(([id, on]) => cur[id] !== on));
