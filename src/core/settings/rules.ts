// What a stored value may be, whoever sends it: file import, page script, theme pack.
import { CHOICES, COLORS, RANGES, SWITCHES } from "rx:limits";
import { VALUES } from "rx:settings";
import { defaultOf, type Stored } from "./store";

/** CSS can hide or move buttons, so a file never sets it by itself, and on Roblox's page it takes a press in plain sight. */
export const CSS_ID = "adv.customCss";
/** "a:x,y b:z" to ["a.x", "a.y", "b.z"]. */
export const switches = SWITCHES.split(" ").flatMap((g) => { const [p, names = ""] = g.split(":"); return names.split(",").map((n) => `${p}.${n}`); });
export const isSetting = (id: string): boolean => Object.hasOwn(VALUES, id) || switches.includes(id);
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
