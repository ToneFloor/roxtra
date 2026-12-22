// Streamer mode: which parts of a page are private, and which are hidden right now. Pure, so the worker can use it too.
import { hides, type Part, type SettingId, type SettingValue } from "../../../core";

export type { Part };
/** Every private thing on a Roblox page or in our own UI is one of these. The ids are setting names (streamer.p.<id>): never rename one. */
export const PARTS = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"] as const satisfies readonly Part[];
/** `ctx.get`, `setting`, or `(await readSettings()).get` in the worker. */
export type Get = <K extends SettingId>(id: K) => SettingValue<K>;
export const hiddenParts = (get: Get): readonly Part[] => PARTS.filter((p) => hides(p, get));

/** What the shortcut, the pill and the popup switch to. `last`: the preset that was on before. */
export function togglePreset(now: unknown, last: unknown): string {
  const real = (v: unknown): v is string => v === "streaming" || v === "recording" || v === "custom";
  return real(now) ? "off" : real(last) ? last : "streaming";
}
