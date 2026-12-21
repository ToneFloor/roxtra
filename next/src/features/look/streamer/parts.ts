// Streamer mode: which parts of a page are private, and which are hidden right now. Pure, so the worker can use it too.
import type { SettingId, SettingValue } from "../../../core";

/** Every private thing on a Roblox page or in our own UI is one of these. The ids are setting names (streamer.p.<id>): never rename one. */
export const PARTS = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"] as const;
export type Part = (typeof PARTS)[number];
/** `ctx.get`, `setting`, or `(await readSettings()).get` in the worker. */
export type Get = <K extends SettingId>(id: K) => SettingValue<K>;

const RECORDING: readonly Part[] = ["robux", "ownName", "friends", "chat"];

export function hiddenParts(get: Get): readonly Part[] {
  const preset = get("streamer.preset");
  if (preset === "streaming") return PARTS;
  if (preset === "recording") return RECORDING;
  return preset === "custom" ? PARTS.filter((p) => get(`streamer.p.${p}`)) : [];
}
export const hides = (get: Get, part: Part): boolean => hiddenParts(get).includes(part);

/** What the shortcut, the pill and the popup switch to. `last`: the preset that was on before. */
export function togglePreset(now: unknown, last: unknown): string {
  const real = (v: unknown): v is string => v === "streaming" || v === "recording" || v === "custom";
  return real(now) ? "off" : real(last) ? last : "streaming";
}
