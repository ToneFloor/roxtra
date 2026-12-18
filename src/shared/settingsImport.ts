// Cleaning a settings file before it is imported. Pure (no DOM, no chrome.*), unit-tested in test/unit/settingsimport.test.mjs.
// A file from someone else must never switch on anything that acts on the account or runs in the background,
// and never changes Custom CSS by itself (CSS can hide or move buttons, including Roxtra's confirm buttons).
import type { Opt, Settings } from "./settings";
import { foldMerged } from "./settingsCore";

/** The one option that holds CSS from the file; it is returned separately and applied only after an explicit click. */
export const CSS_ID = "adv.customCss";
/** Mirrors friendcat.ts FRIEND_DATA_KEY (kept literal so this file stays import-free; test/unit/friendcat.test.mjs checks they match). */
export const FRIEND_DATA_KEY = "roxtra.friendData";

/** Keep only known ids whose value has the right type (and, for selects, ranges and colours, a valid value). */
export function sanitizeImport(opts: Opt[], data: unknown): Settings {
  const clean: Settings = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return clean;
  const d = { ...(data as Record<string, unknown>) };
  foldMerged(d as Settings); // a file saved before options were merged (retro.corners, retro.font, perf.lowPowerThumbs) keeps its look
  for (const o of opts) {
    if (!Object.prototype.hasOwnProperty.call(d, o.id)) continue;
    const v = d[o.id];
    if (typeof v !== typeof o.default) continue;
    if (o.type === "select" && o.choices && !o.choices.some((c) => c.value === v)) continue;
    if (o.type === "range" && (!Number.isFinite(v as number) || (o.min != null && (v as number) < o.min) || (o.max != null && (v as number) > o.max))) continue;
    if (o.type === "color" && !/^#[0-9a-f]{6}$/i.test(String(v))) continue;
    if (o.type === "textarea" && String(v).length > 100_000) continue;
    clean[o.id] = v as boolean | string | number;
  }
  return clean;
}

export type ImportPlan = {
  /** Values to save now. Risky toggles can only be turned off by an import. */
  apply: Settings;
  /** Risky options the file tried to turn on. */
  blocked: { id: string; label: string; risk: "acts-on-account" | "background" }[];
  /** Custom CSS from the file, to show in a preview. Null when the file has none or it equals what is set now. */
  css: string | null;
  /** How many settings were applied (not counting blocked ones and the CSS). */
  imported: number;
  /** How many keys in the file were unknown or had a wrong type or value. */
  ignored: number;
};

export function planImport(opts: Opt[], data: unknown, current: Settings): ImportPlan {
  const clean = sanitizeImport(opts, data);
  const apply: Settings = {};
  const blocked: ImportPlan["blocked"] = [];
  let css: string | null = null;
  let imported = 0;
  for (const o of opts) {
    if (!(o.id in clean)) continue;
    const v = clean[o.id];
    if (o.id === CSS_ID) { if (typeof v === "string" && v.trim() && v !== current[CSS_ID]) css = v; continue; }
    if (o.risk) {
      // Never write true, even when preserving an enabled switcher: another tab may have opted out.
      // Same for the other default-ON risky options (catalog.quickBuy, chat.readAll): a file that keeps them on is not an opt-in.
      if (o.default === true && v === true && current[o.id] === true) continue;
      apply[o.id] = false;
      if (v === true) blocked.push({ id: o.id, label: o.label, risk: o.risk });
      continue;
    }
    apply[o.id] = v; imported++;
  }
  // the friend data section (friendcat.ts FRIEND_DATA_KEY) is not a setting: it is merged separately, so it is not counted as skipped
  const keys = data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data as object).filter((k) => k !== FRIEND_DATA_KEY).length : 0;
  return { apply, blocked, css, imported, ignored: Math.max(0, keys - Object.keys(clean).length) };
}
