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

/** The six features the welcome card offers. Each button turns the feature on (and the switches above it). */
export const HEADLINES: { id: string; title: string; blurb: string }[] = [
  { id: "peek.enabled", title: "Hover preview", blurb: "Hover a player's name to see what they are wearing, without joining their game." },
  { id: "servers.enabled", title: "Server browser", blurb: "Sort and filter a game's servers by players, ping and lag, then join the one you like." },
  { id: "trades.insights", title: "Trade insights", blurb: "See what each trade is worth and whether it is fair, right on the trades page." },
  { id: "item.insights", title: "Price history", blurb: "A price chart and sales numbers on Limited item pages." },
  { id: "search.enabled", title: "Power Search", blurb: "One search box for players, games, items and communities. The default shortcut is Ctrl+K." },
  { id: "theme.amoled", title: "Black theme", blurb: "Pure black backgrounds in Roblox's dark mode. Easier on the eyes at night." },
];

/** Ids to switch on so that `id` really works: the option itself and every switch above it (parents first). */
export function enableChain(opts: Opt[], id: string): string[] {
  const map = byId(opts);
  const chain: string[] = [];
  for (let cur = map.get(id), n = 0; cur && n < 8; cur = cur.parent ? map.get(cur.parent) : undefined, n++) {
    if (cur.type === "toggle") chain.unshift(cur.id);
  }
  return chain;
}
