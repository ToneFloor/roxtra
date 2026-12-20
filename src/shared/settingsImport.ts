// Cleaning a settings file before it is imported. Pure (no DOM, no chrome.*), unit-tested in test/unit/settingsimport.test.mjs.
// A file from someone else must never switch on anything that acts on the account, runs in the background or can start Roblox,
// never weakens a safety prompt (options with `safety`), and never changes Custom CSS by itself (CSS can hide or move buttons,
// including Roxtra's confirm buttons).
import type { Opt, Settings } from "./settings";
import { foldMerged } from "./settingsCore";
import { CHOICES, COLORS, DEFAULTS, RANGES } from "./settingsDefaults";

/** The one option that holds CSS from the file; it is returned separately and applied only after an explicit click. */
export const CSS_ID = "adv.customCss";
/** Mirrors FRIEND_DATA_KEY without pulling friend data code into the worker. */
export const FRIEND_DATA_KEY = "roxtra.friendData";

/** File imports and individual site edits use the same registry limits. */
export function validSettingValue(id: string, value: unknown, fallback = DEFAULTS[id]): value is boolean | string | number {
  if (typeof value !== typeof fallback) return false;
  if (typeof value === "number") {
    const range = RANGES[id];
    return !!range && Number.isFinite(value) && value >= range[0] && value <= range[1];
  }
  if (typeof value === "string") {
    if (CHOICES[id]) return CHOICES[id].includes(value);
    if (COLORS.includes(id)) return /^#[0-9a-f]{6}$/i.test(value);
    return value.length <= 100_000;
  }
  return typeof value === "boolean";
}

/** Keep only known ids whose value has the right type (and, for selects, ranges and colours, a valid value). */
export function sanitizeImport(opts: Opt[], data: unknown): Settings {
  const clean: Settings = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return clean;
  const d = { ...(data as Record<string, unknown>) };
  foldMerged(d as Settings); // a file saved before options were merged (retro.corners, retro.font, perf.lowPowerThumbs) keeps its look
  for (const o of opts) {
    if (!Object.prototype.hasOwnProperty.call(d, o.id)) continue;
    const v = d[o.id];
    if (validSettingValue(o.id, v, o.default)) clean[o.id] = v;
  }
  return clean;
}

export type ImportPlan = {
  /** Values to save now. Risky toggles can only be turned off by an import. */
  apply: Settings;
  /** Recheck the limits used to approve the file once we hold the settings lock. */
  expected: Settings;
  skippedActions: boolean;
  /** Risky options the file tried to turn on (or, for a select, set to anything but its default). */
  blocked: { id: string; label: string; risk: NonNullable<Opt["risk"]> }[];
  /** Safety prompts and limits the file tried to weaken: kept as they are. */
  kept: { id: string; label: string }[];
  /** Custom CSS from the file, to show in a preview. Null when the file has none or it equals what is set now. */
  css: string | null;
  /** How many settings were applied (not counting blocked ones and the CSS). */
  imported: number;
  /** How many keys in the file were unknown or had a wrong type or value. */
  ignored: number;
};

export function planImport(opts: Opt[], data: unknown, current: Settings, embedded = false): ImportPlan {
  const clean = sanitizeImport(opts, data);
  const apply: Settings = {};
  const expected: Settings = {};
  let skippedActions = false;
  const blocked: ImportPlan["blocked"] = [];
  const kept: ImportPlan["kept"] = [];
  let css: string | null = null;
  let imported = 0;
  for (const o of opts) {
    if (!(o.id in clean)) continue;
    if (embedded && o.risk === "acts-on-account") { skippedActions = true; continue; }
    const v = clean[o.id];
    if (o.id === CSS_ID) { if (typeof v === "string" && v.trim() && v !== current[CSS_ID]) css = v; continue; }
    if (o.safety) {
      const now = current[o.id] ?? o.default;
      const weaker = o.safety === "keep-on" ? v !== true : typeof v !== "number" || typeof now !== "number" || v > now;
      if (weaker) { if (v !== now) kept.push({ id: o.id, label: o.label }); continue; }
      if (o.safety === "keep-low") expected[o.id] = now;
      apply[o.id] = v; imported++;
      continue;
    }
    if (o.risk && o.type !== "toggle") {
      // a select (or range) that can start Roblox: a file may only put it back to its default
      if (v === o.default) { apply[o.id] = v; imported++; }
      else if (v !== (current[o.id] ?? o.default)) blocked.push({ id: o.id, label: o.label, risk: o.risk });
      continue;
    }
    if (o.risk) {
      // Never write true, even when preserving an enabled switcher: another tab may have opted out.
      // Same for the other default-ON risky options (catalog.quickBuy, chat.readAll): a file that keeps them on is not an opt-in.
      if (o.default === true && v === true && current[o.id] === true) continue;
      apply[o.id] = false;
      if (v === true) blocked.push({ id: o.id, label: o.label, risk: o.risk });
      else imported++;
      continue;
    }
    apply[o.id] = v; imported++;
  }
  // the friend data section (friendcat.ts FRIEND_DATA_KEY) is not a setting: it is merged separately, so it is not counted as skipped
  const keys = data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data as object).filter((k) => k !== FRIEND_DATA_KEY).length : 0;
  return { apply, expected, skippedActions, blocked, kept, css, imported, ignored: Math.max(0, keys - Object.keys(clean).length) };
}
