// A settings file before it is saved. Pure. A file from someone else never turns on what acts on the account, runs in the background or can
// start Roblox, never weakens a safety question, and never sets custom CSS by itself: CSS can hide or move buttons, the confirm ones included.
import type { SettingDef } from "../../core/settings/types";
import type { Value, Values } from "./model";

type D = Pick<SettingDef, "id" | "type" | "default" | "choices" | "min" | "max" | "risk" | "safety">;
export const CSS_ID = "adv.customCss";
/** Pins, categories and titles of every saved account ride along under this key. `home-friends` reads and merges them. */
export const FRIEND_KEY = "roxtra.friendData";
/** A real export is under 1 MB. */
export const MAX_FILE = 5_000_000;

/** Settings of older versions that became a value of another one. null: gone. */
const FOLDED: Readonly<Record<string, readonly [string, Value] | null>> = {
  "retro.corners": ["theme.roundness", "square"],
  "retro.font": ["theme.font", "verdana"],
  "store.psRegen": ["servers.psRegen", true],
  "perf.lowPowerThumbs": null,
};

export function validValue(o: D, v: unknown): v is Value {
  if (typeof v !== typeof o.default) return false;
  if (typeof v === "number") return Number.isFinite(v) && o.min !== undefined && o.max !== undefined && v >= o.min && v <= o.max;
  if (typeof v !== "string") return true;
  if (o.choices) return o.choices.some((c) => c.value === v);
  return o.type === "color" ? /^#[0-9a-f]{6}$/i.test(v) : v.length <= 100_000;
}
const asFile = (data: unknown): Record<string, unknown> | null => data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;

/** Only known settings with a value they can have. */
export function sanitizeImport(opts: readonly D[], data: unknown): Record<string, Value> {
  const file = { ...asFile(data) }, clean: Record<string, Value> = {};
  for (const [old, to] of Object.entries(FOLDED)) if (Object.hasOwn(file, old)) { if (to && file[old] === true) file[to[0]] = to[1]; delete file[old]; }
  for (const o of opts) { const v = Object.hasOwn(file, o.id) ? file[o.id] : undefined; if (validValue(o, v)) clean[o.id] = v; }
  return clean;
}

export type ImportPlan = {
  /** To save now. */
  apply: Record<string, Value>;
  /** Limits this plan relied on: checked again when the save has its turn. */
  expected: Record<string, Value>;
  /** The panel in Roblox's page left account actions out. */
  skippedActions: boolean;
  blocked: { id: string; risk: NonNullable<SettingDef["risk"]> }[];
  /** Safety questions and limits the file tried to weaken. */
  kept: { id: string }[];
  /** The file's custom CSS when it differs from what is set: to show first. */
  css: string | null;
  /** Settings now as the file says, those that already were included. */
  imported: number;
  /** Entries that were unknown or not valid. */
  ignored: number;
};

export function planImport(opts: readonly D[], data: unknown, cur: Values, inRoblox = false): ImportPlan {
  const clean = sanitizeImport(opts, data);
  const p: ImportPlan = { apply: {}, expected: {}, skippedActions: false, blocked: [], kept: [], css: null, imported: 0, ignored: 0 };
  for (const o of opts) {
    if (!Object.hasOwn(clean, o.id)) continue;
    const v = clean[o.id]!, now = cur[o.id] ?? o.default, { id, risk } = o;
    if (inRoblox && risk === "acts-on-account") p.skippedActions = true;
    else if (id === CSS_ID) { if (typeof v === "string" && v.trim() && v !== now) p.css = v; }
    else if (o.safety) {
      const weaker = o.safety === "keep-on" ? v !== true : !(typeof v === "number" && typeof now === "number" && v <= now);
      if (weaker) { if (v !== now) p.kept.push({ id }); continue; }
      p.imported++;
      if (v === now) continue;
      if (o.safety === "keep-low") p.expected[id] = now;
      p.apply[id] = v;
    } else if (risk && o.type !== "toggle") {
      if (v === o.default) { p.apply[id] = v; p.imported++; } else if (v !== now) p.blocked.push({ id, risk });
    } else if (risk) {
      if (o.default === true && v === true && now === true) continue; // stays as it is: writing true could undo someone's "off" in another tab
      p.apply[id] = false;
      if (v === true) p.blocked.push({ id, risk }); else p.imported++;
    } else {
      p.imported++;
      if (v !== now) p.apply[id] = v; // storing a value that is already there would freeze today's defaults for good
    }
  }
  p.ignored = Math.max(0, Object.keys(asFile(data) ?? {}).filter((k) => k !== FRIEND_KEY).length - Object.keys(clean).length);
  return p;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The report, as plain sentences and lists. `name` gives a setting's title. */
export function importReport(p: ImportPlan, saved: boolean, friends: string | null, name: (id: string) => string, inRoblox: boolean): { title: string; lines: (string | string[])[] } {
  const lines: (string | string[])[] = [saved
    ? `${count(p.imported, "setting")} imported.${p.ignored ? ` ${count(p.ignored, "entry was", "entries were")} skipped because ${p.ignored === 1 ? "it was" : "they were"} unknown or not valid.` : ""}`
    : "Could not save the imported settings. Try importing the file again."];
  if (p.skippedActions) lines.push("Settings that act on your account stayed the same. You can change them in Full Roxtra settings.");
  if (friends) lines.push(friends);
  if (p.blocked.length) lines.push("An import cannot enable settings that act on your account, run in the background or start Roblox.", p.blocked.map((b) => name(b.id)), "You can enable these settings yourself.");
  if (p.kept.length) lines.push("Your safety settings stayed the same. An import cannot weaken them.", p.kept.map((k) => name(k.id)));
  if (p.css !== null) lines.push(inRoblox ? "This file also contains custom CSS. It has NOT been applied: custom CSS can only be set on the ROXTRA options page."
    : "This file also contains custom CSS. It has NOT been applied. CSS from someone else can hide or move buttons, including the ones that ask you to confirm.");
  return { title: saved ? "Import finished" : "Settings could not be imported", lines };
}
