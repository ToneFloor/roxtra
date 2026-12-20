// Settings presets for the options page. Pure functions (no DOM, no chrome.*), unit-tested in test/unit/presets.test.mjs.
// Hard rule: a preset never turns ON an option flagged `risk` (acts on the account, or runs in the background).
// Presets only touch on/off switches; sliders, selects, colours and custom CSS are never changed by a preset.
import type { Opt, Settings } from "./settings";

export type PresetName = "recommended" | "minimal";

export const PRESET_INFO: Record<PresetName, { title: string; blurb: string }> = {
  recommended: {
    title: "Recommended setup",
    blurb: "Everyday features on. Your account switcher setting stays the same.",
  },
  minimal: {
    title: "Minimal",
    blurb: "Keep hover previews, Power Search, ad hiding and faster pages. Your account switcher setting stays the same.",
  },
};

/** Switches that the Recommended preset turns on in addition to every switch's normal default. */
const RECOMMENDED_EXTRA_ON = ["ui.hideUpsells"];
/** Switches Minimal keeps on (their sub-options keep their normal default). */
const MINIMAL_ON = ["peek.enabled", "search.enabled", "ui.hideAds", "perf.skipOffscreen", "settings.inRoblox"];

const byId = (opts: Opt[]) => new Map(opts.map((o) => [o.id, o]));

/** True when `o` is, or sits under, one of `roots` (following `parent` links). */
function underAny(o: Opt, roots: Set<string>, map: Map<string, Opt>): boolean {
  for (let cur: Opt | undefined = o, n = 0; cur && n < 8; cur = cur.parent ? map.get(cur.parent) : undefined, n++) {
    if (roots.has(cur.id)) return true;
  }
  return false;
}

/** Options a preset may set: plain switches that do not hang off a select's value (Streamer "Custom" parts). */
const presetable = (o: Opt) => o.type === "toggle" && o.parentValue == null;

/** Presets leave the account switcher alone and turn off all other risky switches. */
export function presetTarget(opts: Opt[], name: PresetName): Record<string, boolean> {
  const map = byId(opts);
  const minimalRoots = new Set(MINIMAL_ON);
  const out: Record<string, boolean> = {};
  for (const o of opts) {
    if (!presetable(o) || o.id === "accounts.enabled" || o.safety) continue; // safety prompts: only the user changes them
    let on: boolean;
    if (name === "recommended") on = o.default === true || RECOMMENDED_EXTRA_ON.includes(o.id);
    else on = minimalRoots.has(o.id) || (o.default === true && o.parent != null && underAny(o, minimalRoots, map));
    out[o.id] = o.risk ? false : on;
  }
  return out;
}

/** What has to change to reach the preset from the `current` settings. Only differing switches are listed. */
export function presetPatch(opts: Opt[], name: PresetName, current: Settings): Settings {
  const patch: Settings = {};
  for (const [id, on] of Object.entries(presetTarget(opts, name))) if (current[id] !== on) patch[id] = on;
  return patch;
}
