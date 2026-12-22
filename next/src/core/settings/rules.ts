// What a stored value may be, whoever sends it: file import, page script, theme pack.
import { CHOICES, COLORS, OFF, RANGES } from "rx:limits";
import { ON, VALUES } from "rx:settings";
import { defaultOf, type Stored, unpack } from "./store";

/** CSS can hide or move buttons, our own confirms too, so it only ever changes on our settings page. */
export const CSS_ID = "adv.customCss";
/** Every on/off setting. Packed, because the worker carries them: 300 plain ids cost it 4 KB more. */
export const SWITCHES: readonly string[] = /* @__PURE__ */ [ON, OFF].flatMap(unpack);
export const isSetting = (id: string): boolean => Object.hasOwn(VALUES, id) || SWITCHES.includes(id);
export function validValue(id: string, v: unknown): v is boolean | string | number {
  if (!isSetting(id) || typeof v !== typeof defaultOf(id)) return false;
  if (typeof v === "number") { const r = RANGES[id]; return !!r && Number.isFinite(v) && v >= r[0] && v <= r[1]; }
  if (typeof v !== "string") return true;
  return CHOICES[id] ? CHOICES[id].includes(v) : COLORS.includes(id) ? /^#[0-9a-f]{6}$/i.test(v) : v.length <= 100_000;
}

/** Switches folded into another setting: a stored `true` becomes that value, then the old id goes. Safe to run again. */
const MERGED: Readonly<Record<string, readonly [string, boolean | string] | null>> = {
  "retro.corners": ["theme.roundness", "square"], "retro.font": ["theme.font", "verdana"], "store.psRegen": ["servers.psRegen", true], "perf.lowPowerThumbs": null,
};
export function foldMerged(stored: Stored): Stored {
  const out = { ...stored };
  for (const [old, to] of Object.entries(MERGED)) if (Object.hasOwn(out, old)) { if (to && out[old] === true) out[to[0]] = to[1]; delete out[old]; }
  return out;
}
